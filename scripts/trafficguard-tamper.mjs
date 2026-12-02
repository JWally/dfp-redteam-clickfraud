#!/usr/bin/env node
/**
 * trafficguard-tamper.mjs <url> <tag> — LIVE tamper proof on TrafficGuard.
 * Hooks XHR.send, decodes the URL-encoded validate/event body, rewrites the
 * headless tells (bih/bipe, UA-CH HeadlessChrome brands, bf fingerprint hash),
 * re-encodes, and lets the sensor ship it. Server 200 = tamper accepted.
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const target = process.argv[2] || 'https://www.thedividendmachine.com/digital-newsletters';
const tag = process.argv[3] || 'tdm';

const INIT = `(() => {
  window.__tgT = window.__tgT || { events: [] };
  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) { this._url = u; return origOpen.call(this, m, u); };
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (body) {
    try {
      if (this._url && /api\\.trafficguard\\.ai\\/.*\\/validate\\/event/.test(this._url) && typeof body === 'string') {
        const params = new URLSearchParams(body);
        const before = {};
        for (const k of ['bih', 'bipe', 'bua', 'buad', 'bf', 'bdnt', 'bsr', 'bhc', 'bts']) before[k] = params.get(k);
        // 1) flip headless + privacy flags
        params.set('bih', 'false');
        params.set('bipe', 'false');
        // 2) launder the UA-CH brands (HeadlessChrome -> Chrome)
        try {
          const buad = JSON.parse(params.get('buad') || '{}');
          if (Array.isArray(buad.brands)) for (const b of buad.brands) if (b.brand === 'HeadlessChrome') b.brand = 'Chrome';
          if (Array.isArray(buad.fullVersionList)) for (const b of buad.fullVersionList) if (b.brand === 'HeadlessChrome') b.brand = 'Chrome';
          params.set('buad', JSON.stringify(buad));
        } catch (e) {}
        // 3) blank the fingerprint hash (claim a fresh "clean" device)
        params.set('bf', 'a'.repeat(params.get('bf') ? params.get('bf').length : 32));
        // 4) UA clean
        const ua = params.get('bua') || '';
        params.set('bua', ua.replace(/HeadlessChrome/g, 'Chrome'));
        window.__tgT.events.push({ ts: Date.now(), before, after: {
          bih: params.get('bih'), bipe: params.get('bipe'), bf: params.get('bf'),
          buadBrands: params.get('buad').slice(0, 200), bua: params.get('bua').slice(0, 80),
        }});
        return origSend.call(this, params.toString());
      }
    } catch (e) { window.__tgT.events.push({ err: String(e).slice(0, 200) }); }
    return origSend.call(this, body);
  };
})();`;

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({
  userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  locale: 'en-US', viewport: { width: 1440, height: 900 },
});
await ctx.addInitScript({ content: INIT });
const page = await ctx.newPage();
const resp = [];
page.on('response', async r => {
  if (/api\.trafficguard\.ai\/.*\/validate\/event/.test(r.url())) {
    let b = ''; try { b = await r.text(); } catch (e) {}
    resp.push({ s: r.status(), body: b.slice(0, 500) });
    console.log('VALIDATE RESP', r.status(), '|', b.slice(0, 200).replace(/\s+/g, ' '));
  }
});
try { await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 60000 }); } catch (e) { console.log('goto:', e.message.slice(0, 150)); }
await page.waitForTimeout(15000);
const events = await page.evaluate(() => window.__tgT?.events || []).catch(() => []);
mkdirSync('/tmp/opencode/trafficguard', { recursive: true });
const out = `/tmp/opencode/trafficguard/${tag}-tamper-${Date.now()}.json`;
writeFileSync(out, JSON.stringify({ target, events, resp }, null, 2));
console.log('tamper events:', events.length);
for (const e of events) console.log(JSON.stringify(e, null, 1).slice(0, 1500));
console.log('server responses:', JSON.stringify(resp.map(r => r.s)));
console.log('ACCEPTED (all 200)?', resp.length > 0 && resp.every(r => r.s === 200));
console.log('wrote', out);
await browser.close();
