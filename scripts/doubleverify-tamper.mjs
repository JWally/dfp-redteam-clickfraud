#!/usr/bin/env node
/**
 * doubleverify-tamper.mjs <url> <tag> — in-browser DV tamper: rewrite the
 * signals/visit.js requests (strip token, swap url), confirm the endpoints
 * still return 200 + data. Proves the token is not validated.
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const target = process.argv[2] || 'https://www.healthline.com/health/mens-health/how-to-masturbate-for-men';
const tag = process.argv[3] || 'healthline';

const INIT = `(() => {
  window.__dvT = window.__dvT || { events: [] };
  const rf = window.fetch;
  window.fetch = function (input, init) {
    try {
      const u = typeof input === 'string' ? input : input && input.url;
      if (u && /doubleverify\.com\/dvtag\/signals/.test(u)) {
        const before = u.slice(0, 220);
        const nu = new URL(u);
        const hadToken = nu.searchParams.has('token');
        nu.searchParams.delete('token');          // strip token entirely
        const nurl = nu.searchParams.get('url');
        nu.searchParams.set('url', 'https://example.com/tampered');
        window.__dvT.events.push({ ts: Date.now(), before, after: nu.toString().slice(0, 220), hadToken });
        init = init || {};
        init.method = 'GET';
        return rf.call(this, nu.toString(), init);
      }
    } catch (e) { window.__dvT.events.push({ err: String(e).slice(0, 200) }); }
    return rf.call(this, input, init);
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
  const u = r.url();
  if (/doubleverify\.com\/dvtag\/signals/.test(u)) {
    let b = ''; try { b = await r.text(); } catch (e) {}
    resp.push({ s: r.status(), u: u.slice(0, 180), body: b.slice(0, 400) });
    console.log('SIG RESP', r.status(), u.slice(0, 120), '|', b.slice(0, 150).replace(/\s+/g, ' '));
  }
});
try { await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 60000 }); } catch (e) { console.log('goto:', e.message.slice(0, 150)); }
await page.waitForTimeout(15000);
const events = await page.evaluate(() => window.__dvT?.events || []).catch(() => []);
mkdirSync('/tmp/opencode/doubleverify', { recursive: true });
const out = `/tmp/opencode/doubleverify/${tag}-tamper-${Date.now()}.json`;
writeFileSync(out, JSON.stringify({ target, events, resp }, null, 2));
console.log('tamper events:', events.length);
for (const e of events) console.log(JSON.stringify(e, null, 1).slice(0, 700));
const ok = resp.filter(r => r.s === 200);
console.log('signals responses:', resp.map(r => r.s).join(','), '| all 200?', resp.length > 0 && resp.every(r => r.s === 200));
console.log('wrote', out);
await browser.close();