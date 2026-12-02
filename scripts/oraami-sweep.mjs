#!/usr/bin/env node
/**
 * oraami-sweep.mjs — load ClickGUARD's Oraami tracker exactly as app.clickguard.com
 * does (collect.oraami.com/oraami-tracker.js with the real sitekey), capture every
 * request to collect.oraami.com + the challenge/score payloads.
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const COLLECTOR = 'https://collect.oraami.com';
const SITEKEY = 'oraami_61222492b6cae89d1cff83197a8e56f6fd361fbaf9f5e353';

const INIT = `(() => {
  window.__ora = { reqs: [], postBodies: [] };
  const rf = window.fetch;
  window.fetch = function (input, init) {
    try {
      const u = typeof input === 'string' ? input : input && input.url;
      if (u && /oraami\\.com/.test(u)) {
        window.__ora.reqs.push({ ts: Date.now(), m: (init && init.method) || 'GET', u: String(u).slice(0, 300), body: init && typeof init.body === 'string' ? init.body.slice(0, 6000) : null });
      }
    } catch (e) {}
    return rf.apply(this, arguments);
  };
  const oX = XMLHttpRequest.prototype.open, oS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this._u = u; return oX.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function (b) {
    try { if (this._u && /oraami\\.com/.test(this._u)) window.__ora.reqs.push({ ts: Date.now(), m: 'XHR', u: String(this._u).slice(0, 300), body: typeof b === 'string' ? b.slice(0, 6000) : null }); } catch (e) {}
    return oS.apply(this, arguments);
  };
})();`;

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({
  userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  viewport: { width: 1440, height: 900 },
});
await ctx.addInitScript({ content: INIT });
const page = await ctx.newPage();
page.on('response', async r => {
  if (/oraami\\.com/.test(r.url())) {
    let b = ''; try { b = await r.text(); } catch (e) {}
    console.log('RESP', r.status(), r.url().slice(0, 160), '|', b.slice(0, 200).replace(/\s+/g, ' '));
  }
});
// serve a control page that loads the tracker the app's way
await page.goto('about:blank');
await page.setContent(`<html><head><title>oraami-ctl</title></head><body>
  <div class="clickguard-captcha" data-action="signup"></div>
  <script src="${COLLECTOR}/oraami-tracker.js" async
    data-collector="${COLLECTOR}" data-platform-origin="https://app.clickguard.com"
    data-sitekey="${SITEKEY}" data-protection="true"></script>
</body></html>`);
await page.waitForTimeout(20000);
const cap = await page.evaluate(() => window.__ora).catch(() => null);
mkdirSync('/tmp/opencode/smb-trio/oraami', { recursive: true });
const out = `/tmp/opencode/smb-trio/oraami/sweep.json`;
writeFileSync(out, JSON.stringify({ reqs: cap?.reqs || [] }, null, 2));
console.log('=== oraami requests:', cap?.reqs?.length || 0);
for (const r of (cap?.reqs || []).slice(0, 20)) {
  console.log(' ', r.m, r.u);
  if (r.body) console.log('    body:', r.body.slice(0, 500).replace(/\s+/g, ' '));
}
console.log('wrote', out);
await browser.close();
