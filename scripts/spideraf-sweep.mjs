#!/usr/bin/env node
/**
 * spideraf-sweep.mjs <url> <tag> — capture the Spider AF tracker on a live
 * deployment: sp-trk.com/u bootstrap, sp-trk.com/t/<tracker> sensor, and any
 * saf_score/saf_request form fields. Hooks XHR/fetch/sendBeacon.
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const target = process.argv[2];
const tag = process.argv[3] || 'saf';
const sink = { reqs: [], resp: [] };

const INIT = `(() => {
  window.__saf = window.__saf || { xhr: [], fetch: [], beacon: [], json: [], spd: null };
  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) { this._url = u; return origOpen.call(this, m, u); };
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (body) {
    try {
      if (this._url && /sp-trk\.com|spideraf|spider-af/.test(this._url)) window.__saf.xhr.push({ ts: Date.now(), url: this._url, body: typeof body === 'string' ? body.slice(0, 100000) : String(body) });
    } catch (e) {}
    return origSend.call(this, body);
  };
  const rf = window.fetch;
  window.fetch = function (input, init) {
    try {
      const u = typeof input === 'string' ? input : input && input.url;
      if (u && /sp-trk\.com|spideraf|spider-af/.test(u)) window.__saf.fetch.push({ ts: Date.now(), url: u, m: init?.method, body: init && typeof init.body === 'string' ? init.body.slice(0, 100000) : null });
    } catch (e) {}
    return rf.call(this, input, init);
  };
  const SB = navigator.sendBeacon && navigator.sendBeacon.bind(navigator);
  if (SB) navigator.sendBeacon = function (u, data) {
    try { if (/sp-trk\.com|spideraf/.test(u)) window.__saf.beacon.push({ ts: Date.now(), url: u, data: typeof data === 'string' ? data.slice(0, 100000) : String(data) }); } catch (e) {}
    return SB(u, data);
  };
  const RS = JSON.stringify;
  JSON.stringify = function (v, r, sp) {
    try { if (v && typeof v === 'object') { const k = Object.keys(v); if (k.length > 5 && /saf|score|request|finger|device|visitor|trk/i.test(JSON.stringify(k))) window.__saf.json.push({ ts: Date.now(), keys: k.slice(0, 50), full: RS(v, r, sp).slice(0, 60000) }); } } catch (e) {}
    return RS.call(this, v, r, sp);
  };
  const poll = () => { try { if (window.__spd) window.__saf.spd = { u: window.__spd.u, init: window.__spd.init, d: (window.__spd.d || []).slice(0, 20) }; } catch (e) {} };
  setInterval(poll, 800);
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
  if (/sp-trk\.com/.test(u)) {
    let b = ''; try { b = await r.text(); } catch (e) {}
    sink.resp.push({ s: r.status(), u: u.slice(0, 200), body: b.slice(0, 4000) });
    console.log('SAF RESP', r.status(), u.slice(0, 140), '|', b.slice(0, 200).replace(/\s+/g, ' '));
  }
});
try { await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 60000 }); } catch (e) { console.log('goto:', e.message.slice(0, 150)); }
await page.waitForTimeout(15000);
const cap = await page.evaluate(() => window.__saf).catch(() => null);
mkdirSync('/tmp/opencode/spideraf', { recursive: true });
const out = `/tmp/opencode/spideraf/${tag}-sweep-${Date.now()}.json`;
writeFileSync(out, JSON.stringify({ target, sink, cap }, null, 2));
console.log('xhr', cap?.xhr?.length, 'fetch', cap?.fetch?.length, 'beacon', cap?.beacon?.length, 'json', cap?.json?.length);
console.log('__spd:', JSON.stringify(cap?.spd));
console.log('--- sp-trk requests ---');
for (const r of [...(cap?.xhr || []), ...(cap?.fetch || []), ...(cap?.beacon || [])]) {
  console.log(' ', r.url.slice(0, 160));
  const b = r.body ?? r.data;
  if (b) console.log('    body:', typeof b === 'string' ? b.slice(0, 600) : JSON.stringify(b).slice(0, 600));
}
console.log('wrote', out);
await browser.close();
