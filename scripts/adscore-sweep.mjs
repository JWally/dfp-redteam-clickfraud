#!/usr/bin/env node
/**
 * adscore-sweep.mjs <url> <tag> — capture Adscore on a live deployment:
 * score.min.js load, timing probes to 4/6.adsco.re, favicon.ico?cid&type=debug
 * beacons (the fingerprint `d=` string), cookies/localStorage. Hooks
 * XHR/fetch/sendBeacon image loads.
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const target = process.argv[2];
const tag = process.argv[3] || 'adscore';
const sink = { reqs: [], resp: [] };

const INIT = `(() => {
  window.__ads = window.__ads || { xhr: [], fetch: [], beacon: [], img: [], ls: null };
  const origNV = window.navigator.sendBeacon.bind(window.navigator);
  if (window.navigator.sendBeacon) window.navigator.sendBeacon = function (u, data) {
    try { if (/adsco\\.re|ad-score/.test(u)) window.__ads.beacon.push({ ts: Date.now(), url: u, data: typeof data === 'string' ? data.slice(0, 100000) : String(data) }); } catch (e) {}
    return origNV(u, data);
  };
  // hook Image src for favicon.ico beacons + probe imgs
  const oI = window.Image;
  window.Image = function () { const img = new oI(); const oS = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src'); const set = oS.set; set.call(img, ''); const proto = HTMLImageElement.prototype; let once = false; Object.defineProperty(img, 'src', { get(){ return this.getAttribute('src'); }, set(v){ try { if (!once && /adsco\\.re/.test(String(v))) { once = true; window.__ads.img.push({ ts: Date.now(), src: String(v).slice(0, 100000) }); } } catch(e){} return set.call(this, v); } }); return img; };
})();`;

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({
  userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  locale: 'en-US', viewport: { width: 1440, height: 900 },
});
await ctx.addInitScript({ content: INIT });
const page = await ctx.newPage();
page.on('request', r => { const u = r.url(); if (/adsco\.re|ad-score/.test(u)) sink.reqs.push({ m: r.method(), u: u.slice(0, 200) }); });
page.on('response', async r => {
  const u = r.url();
  if (/adsco\.re/.test(u) && !/\.js/.test(u)) {
    let b = ''; try { b = await r.text(); } catch (e) {}
    sink.resp.push({ s: r.status(), u: u.slice(0, 200), body: b.slice(0, 2000) });
    console.log('ADS RESP', r.status(), u.slice(0, 170));
  }
});
try { await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 60000 }); } catch (e) { console.log('goto:', e.message.slice(0, 150)); }
await page.waitForTimeout(15000);
const cap = await page.evaluate(() => window.__ads).catch(() => null);
mkdirSync('/tmp/opencode/adscore', { recursive: true });
const out = `/tmp/opencode/adscore/${tag}-sweep-${Date.now()}.json`;
writeFileSync(out, JSON.stringify({ target, sink, cap }, null, 2));
console.log('beacon', cap?.beacon?.length, 'img', cap?.img?.length, 'xhr', cap?.xhr?.length);
console.log('--- adsco requests ---');
for (const r of [...(cap?.img || []), ...(cap?.beacon || []), ...(sink.reqs || [])]) {
  console.log(' ', r.src || ('[' + (r.m || 'GET') + '] ' + r.u));
  if (r.data) console.log('    data:', String(r.data).slice(0, 800));
}
console.log('--- responses (cid/score) ---');
for (const r of sink.resp) if (/favicon|score|verify|report/.test(r.u)) console.log(' ', r.s, r.u.slice(0, 150), '|', r.body.slice(0, 300).replace(/\s+/g, ' '));
console.log('wrote', out);
await browser.close();