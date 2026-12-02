#!/usr/bin/env node
/**
 * doubleverify-sweep.mjs <url> <tag> — capture the live DoubleVerify tag on a
 * page: pub.js loader, signals/bsc/pub.json + signals/ids/pub.json POSTs
 * (viewability/IVT/IDs payloads, token), any dv-measurements fingerprint
 * calls, cookies. Hooks XHR/fetch/beacon.
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const target = process.argv[2];
const tag = process.argv[3] || 'dv';
const sink = { reqs: [], resp: [] };

const INIT = `(() => {
  window.__dv = window.__dv || { xhr: [], fetch: [], beacon: [], json: [] };
  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) { this._url = u; return origOpen.call(this, m, u); };
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (body) {
    try {
      if (this._url && /doubleverify/.test(this._url)) window.__dv.xhr.push({ ts: Date.now(), url: this._url, body: typeof body === 'string' ? body.slice(0, 100000) : String(body) });
    } catch (e) {}
    return origSend.call(this, body);
  };
  const rf = window.fetch;
  window.fetch = function (input, init) {
    try {
      const u = typeof input === 'string' ? input : input && input.url;
      if (u && /doubleverify/.test(u)) window.__dv.fetch.push({ ts: Date.now(), url: u, m: init?.method, body: init && typeof init.body === 'string' ? init.body.slice(0, 100000) : null });
    } catch (e) {}
    return rf.call(this, input, init);
  };
  const SB = navigator.sendBeacon && navigator.sendBeacon.bind(navigator);
  if (SB) navigator.sendBeacon = function (u, data) {
    try { if (/doubleverify/.test(u)) window.__dv.beacon.push({ ts: Date.now(), url: u, data: typeof data === 'string' ? data.slice(0, 100000) : String(data) }); } catch (e) {}
    return SB(u, data);
  };
  const RS = JSON.stringify;
  JSON.stringify = function (v, r, sp) {
    try { if (v && typeof v === 'object') { const k = Object.keys(v); if (k.length > 3 && /viewab|ivt|invalid|token|finger|ids|ctx|cmp/i.test(JSON.stringify(k))) window.__dv.json.push({ ts: Date.now(), keys: k.slice(0, 50), full: RS(v, r, sp).slice(0, 60000) }); } } catch (e) {}
    return RS.call(this, v, r, sp);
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
  if (/doubleverify/.test(u)) {
    let b = ''; try { b = await r.text(); } catch (e) {}
    sink.resp.push({ s: r.status(), u: u.slice(0, 240), body: b.slice(0, 8000) });
    console.log('DV RESP', r.status(), u.slice(0, 170), '|', b.slice(0, 220).replace(/\s+/g, ' '));
  }
});
try { await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 60000 }); } catch (e) { console.log('goto:', e.message.slice(0, 150)); }
await page.waitForTimeout(18000);
const cap = await page.evaluate(() => window.__dv).catch(() => null);
mkdirSync('/tmp/opencode/doubleverify', { recursive: true });
const out = `/tmp/opencode/doubleverify/${tag}-sweep-${Date.now()}.json`;
writeFileSync(out, JSON.stringify({ target, sink, cap }, null, 2));
console.log('xhr', cap?.xhr?.length, 'fetch', cap?.fetch?.length, 'beacon', cap?.beacon?.length, 'json', cap?.json?.length);
console.log('--- dv requests ---');
for (const r of [...(cap?.xhr || []), ...(cap?.fetch || []), ...(cap?.beacon || [])]) {
  console.log(' ', r.url.slice(0, 200));
  const b = r.body ?? r.data;
  if (b) console.log('    body:', typeof b === 'string' ? b.slice(0, 1000) : JSON.stringify(b).slice(0, 1000));
}
console.log('--- pub.json / signals responses ---');
for (const r of sink.resp) if (/signals|pub\.json|token|ids|bsc/.test(r.u)) console.log(' ', r.s, r.u.slice(0, 120), '|', r.body.slice(0, 400).replace(/\s+/g, ' '));
console.log('--- interesting JSON.stringify ---');
for (const j of (cap?.json || []).slice(0, 8)) console.log('  keys:', (j.keys || []).join(', ').slice(0, 200));
console.log('wrote', out);
await browser.close();