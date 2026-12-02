#!/usr/bin/env node
/**
 * clickpatrol-sweep.mjs <url> <tag> — capture ClickPatrol's live tracker:
 * trck-002.clckptrl.com beacon + conv_trck.php + dataLayer hooks + cookies.
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const target = process.argv[2];
const tag = process.argv[3] || 'cp';
const sink = { reqs: [], resp: [] };

const INIT = `(() => {
  window.__cp = window.__cp || { xhr: [], fetch: [], beacon: [], json: [] };
  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) { this._url = u; return origOpen.call(this, m, u); };
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (body) {
    try {
      if (this._url && /clckptrl/.test(this._url)) window.__cp.xhr.push({ ts: Date.now(), url: this._url, body: typeof body === 'string' ? body.slice(0, 100000) : String(body) });
    } catch (e) {}
    return origSend.call(this, body);
  };
  const rf = window.fetch;
  window.fetch = function (input, init) {
    try {
      const u = typeof input === 'string' ? input : input && input.url;
      if (u && /clckptrl/.test(u)) window.__cp.fetch.push({ ts: Date.now(), url: u, m: init?.method, body: init && typeof init.body === 'string' ? init.body.slice(0, 100000) : null });
    } catch (e) {}
    return rf.call(this, input, init);
  };
  const SB = navigator.sendBeacon && navigator.sendBeacon.bind(navigator);
  if (SB) navigator.sendBeacon = function (u, data) {
    try { if (/clckptrl/.test(u)) window.__cp.beacon.push({ ts: Date.now(), url: u, data: typeof data === 'string' ? data.slice(0, 100000) : String(data) }); } catch (e) {}
    return SB(u, data);
  };
})();`;

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({
  userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  locale: 'en-US', viewport: { width: 1440, height: 900 },
});
await ctx.addInitScript({ content: INIT });
const page = await ctx.newPage();
page.on('response', async r => {
  const u = r.url();
  if (/clckptrl/.test(u)) {
    let b = ''; try { b = await r.text(); } catch (e) {}
    sink.resp.push({ s: r.status(), u: u.slice(0, 220), body: b.slice(0, 4000) });
    console.log('CP RESP', r.status(), u.slice(0, 160), '|', b.slice(0, 160).replace(/\s+/g, ' '));
  }
});
try { await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 60000 }); } catch (e) { console.log('goto:', e.message.slice(0, 150)); }
await page.waitForTimeout(15000);
const cap = await page.evaluate(() => window.__cp).catch(() => null);
mkdirSync('/tmp/opencode/clickpatrol', { recursive: true });
const out = `/tmp/opencode/clickpatrol/${tag}-sweep-${Date.now()}.json`;
writeFileSync(out, JSON.stringify({ target, sink, cap }, null, 2));
console.log('xhr', cap?.xhr?.length, 'fetch', cap?.fetch?.length, 'beacon', cap?.beacon?.length);
for (const r of [...(cap?.xhr || []), ...(cap?.fetch || []), ...(cap?.beacon || [])]) {
  console.log(' ', r.url.slice(0, 180));
  const b = r.body ?? r.data;
  if (b) console.log('    body:', typeof b === 'string' ? b.slice(0, 800) : JSON.stringify(b).slice(0, 800));
}
console.log('wrote', out);
await browser.close();