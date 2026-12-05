// Verify the live GitHub Pages build in a real headless Chromium at phone size.
// The VM's egress proxy needs preemptive Proxy-Authorization on CONNECT, which
// Chromium will not send (it waits for a 407 and the tunnel then fails). So this
// script runs a tiny in-memory localhost CONNECT forwarder that adds the auth
// header (credentials taken from this shell's own HTTPS_PROXY env, never logged)
// and points Chromium at it. No secrets are written anywhere.
const { chromium } = require('playwright');
const net = require('node:net');
const fs = require('node:fs');
const url = 'https://renaldirenaldi.github.io/lanternfall/';

const raw = process.env.HTTPS_PROXY || process.env.https_proxy || '';
const u = new URL(raw);
const UPSTREAM_HOST = u.hostname;
const UPSTREAM_PORT = Number(u.port || 3128);
const AUTH = 'Basic ' + Buffer.from(decodeURIComponent(u.username) + ':' + decodeURIComponent(u.password)).toString('base64');
const LOCAL_PORT = 18080;

function startForwarder() {
  return new Promise((resolve) => {
    const server = net.createServer((client) => {
      let buf = Buffer.alloc(0);
      let target = null;
      const onData = (chunk) => {
        if (target) return;
        buf = Buffer.concat([buf, chunk]);
        const end = buf.indexOf('\r\n\r\n');
        if (end === -1) return;
        const head = buf.slice(0, end).toString();
        const firstLine = head.split('\r\n')[0];
        const m = firstLine.match(/^CONNECT\s+(\S+)\s+HTTP\/1\.1/i);
        if (!m) { client.end('HTTP/1.1 400 Bad Request\r\n\r\n'); return; }
        const [host, port] = m[1].split(':');
        target = net.connect(UPSTREAM_PORT, UPSTREAM_HOST, () => {
          target.write(`CONNECT ${host}:${port || 443} HTTP/1.1\r\nHost: ${host}:${port || 443}\r\nProxy-Authorization: ${AUTH}\r\nProxy-Connection: keep-alive\r\n\r\n`);
        });
        let tbuf = Buffer.alloc(0);
        target.on('data', (c) => {
          if (!client.destroyed && !client._forwarderReady) {
            tbuf = Buffer.concat([tbuf, c]);
            if (tbuf.indexOf('\r\n\r\n') !== -1) {
              if (/^HTTP\/1\.1 200/.test(tbuf.toString())) {
                client._forwarderReady = true;
                client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
                client.pipe(target); target.pipe(client);
                client.removeListener('data', onData);
                const rest = tbuf.slice(tbuf.indexOf('\r\n\r\n') + 4);
                if (rest.length) target.write(rest);
              } else {
                client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
                target.destroy();
              }
            }
          }
        });
        target.on('error', () => { if (!client.destroyed) client.destroy(); });
        client.on('error', () => target.destroy());
      };
      client.on('data', onData);
    });
    server.listen(LOCAL_PORT, '127.0.0.1', () => resolve(server));
  });
}

(async () => {
  const server = await startForwarder();
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', `--proxy-server=http://127.0.0.1:${LOCAL_PORT}`,
      // The egress proxy MITMs TLS with its own CA (curl trusts it via the
      // system bundle; headless Chromium does not). The site itself serves a
      // valid GitHub cert — this flag only bypasses the VM proxy artifact.
      '--ignore-certificate-errors'],
  });
  try {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
    });
    const page = await ctx.newPage();
    const errors = [], failed = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('requestfailed', r => failed.push(r.url() + ' :: ' + (r.failure()?.errorText || '')));
    const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    console.log('HTTP', resp && resp.status());
    await page.waitForFunction(() => window.Lanternfall, { timeout: 30000 });
    console.log('Lanternfall booted');
    console.log('touch class:', await page.locator('body').evaluate(el => el.classList.contains('touch')));
    console.log('title visible:', await page.locator('#screen-title').isVisible());
    await page.screenshot({ path: 'artifacts/pages-live-390-title.png' });
    await page.click('#primary');
    await page.waitForFunction(() => window.Lanternfall.snapshot().state === 'playing', { timeout: 15000 });
    console.log('state:', await page.evaluate(() => Lanternfall.snapshot().state));
    console.log('touch controls visible:', await page.locator('#touch-controls').isVisible());
    console.log('canvas size:', await page.evaluate(() => { const c = document.querySelector('#game canvas'); return c ? [c.width, c.height] : null; }));
    await new Promise(r => setTimeout(r, 1500));
    await page.screenshot({ path: 'artifacts/pages-live-390-play.png' });
    console.log('page errors:', JSON.stringify(errors));
    console.log('failed requests:', JSON.stringify(failed));
  } finally {
    await browser.close();
    server.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
