#!/usr/bin/env node
/**
 * anura-live.mjs <url> <tag> — capture the FULL Anura Script flow on a live
 * deployment: request.js response, response-id, result.json query, and the
 * client verdict object. Hooks XHR/fetch, polls window.Anura, saves everything.
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const target = process.argv[2] || 'https://homebuilderworld.com/';
const tag = process.argv[3] || 'hbw';
const sink = { reqs: [], resp: [] };

const INIT = `(() => {
  window.__a = window.__a || { xhr: [], fetch: [], verdicts: [], scripts: [] };
  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) { this._url = u; return origOpen.call(this, m, u); };
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (body) {
    try {
      if (this._url && /anura\.io/.test(this._url)) window.__a.xhr.push({ ts: Date.now(), url: this._url, body: typeof body === 'string' ? body.slice(0, 50000) : String(body) });
    } catch (e) {}
    return origSend.call(this, body);
  };
  const rf = window.fetch;
  window.fetch = function (input, init) {
    try {
      const u = typeof input === 'string' ? input : input && input.url;
      if (u && /anura\.io/.test(u)) window.__a.fetch.push({ ts: Date.now(), url: u, m: init?.method, body: init && typeof init.body === 'string' ? init.body.slice(0, 50000) : null });
    } catch (e) {}
    return rf.call(this, input, init);
  };
  const poll = () => {
    try {
      if (window.Anura && window.Anura.getAnura) {
        const a = window.Anura.getAnura();
        window.__a.verdicts.push({
          id: a.getId ? a.getId() : null, exId: a.getExId ? a.getExId() : null,
          hasResult: a.hasResult ? a.hasResult() : null,
          result: a.getResult ? a.getResult() : null,
          good: a.isGood ? a.isGood() : null, warn: a.isWarning ? a.isWarning() : null,
          bad: a.isBad ? a.isBad() : null,
          mobile: a.getMobile ? a.getMobile() : null, adblocker: a.getAdBlocker ? a.getAdBlocker() : null,
          ruleSets: a.getRuleSets ? a.getRuleSets() : null,
          invType: a.getInvalidTrafficType ? a.getInvalidTrafficType() : null,
        });
      }
    } catch (e) {}
  };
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
  if (/anura\.io/.test(u)) {
    let b = ''; try { b = await r.text(); } catch (e) {}
    sink.resp.push({ s: r.status(), u: u.slice(0, 220), body: b.slice(0, 4000) });
    console.log('ANURA RESP', r.status(), u.slice(0, 150), '|', b.slice(0, 220).replace(/\s+/g, ' '));
  }
});
try { await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 60000 }); } catch (e) { console.log('goto:', e.message.slice(0, 150)); }
await page.waitForTimeout(18000);
const cap = await page.evaluate(() => window.__a).catch(() => null);
mkdirSync('/tmp/opencode/anura', { recursive: true });
const out = `/tmp/opencode/anura/${tag}-live-${Date.now()}.json`;
writeFileSync(out, JSON.stringify({ target, sink, cap }, null, 2));
console.log('xhr', cap?.xhr?.length, 'fetch', cap?.fetch?.length, 'verdicts', cap?.verdicts?.length);
console.log('--- anura requests ---');
for (const r of [...(cap?.xhr || []), ...(cap?.fetch || [])]) console.log(' ', (r.m || 'XHR'), r.url.slice(0, 180), r.body ? '| ' + String(r.body).slice(0, 200) : '');
console.log('--- verdict poll samples ---');
for (const v of (cap?.verdicts || []).slice(-6)) console.log('  ', JSON.stringify(v).slice(0, 400));
console.log('wrote', out);
await browser.close();
