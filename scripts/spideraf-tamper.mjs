#!/usr/bin/env node
/**
 * spideraf-tamper.mjs <url> <tag> — in-browser Spider AF tamper: rewrite the
 * sensor's /i/<tracker> GET signals (headless->clean, screen, BP, hl/if/lg)
 * before it ships, confirm the server returns 200 + fresh r + px instructions.
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const target = process.argv[2] || 'https://www.e-sales.jp/eigyo-labo/excel-study-15115';
const tag = process.argv[3] || 'esales';

const INIT = `(() => {
  window.__safT = window.__safT || { events: [], responses: [] };
  // patch HTMLElement/script src injection of the /i/ beacon by hooking resource loads is messy;
  // hook the image/script src getters for sp-trk and rewrite query params at creation.
  const origCreate = document.createElement.bind(document);
  document.createElement = function (name) {
    const el = origCreate(name);
    try {
      if (name.toLowerCase() === 'script' || name.toLowerCase() === 'img') {
        const desc = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, 'src') ||
                     Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
        const origSet = desc && desc.set;
        if (origSet) {
          desc.set = function (v) {
            try {
              if (typeof v === 'string' && v.includes('sp-trk.com/i/')) {
                const u = new URL(v);
                const before = { u: v.slice(0, 220) };
                u.searchParams.set('hl', '0');       // headless -> 0
                u.searchParams.set('if', '0');       // iframe -> 0
                u.searchParams.set('bp', 'Windows NT 10.0');
                u.searchParams.set('lg', 'ja-JP');
                u.searchParams.set('sw', '1920');
                u.searchParams.set('sh', '1080');
                window.__safT.events.push({ ts: Date.now(), before, after: u.toString().slice(0, 220) });
                return origSet.call(this, u.toString());
              }
            } catch (e) { window.__safT.events.push({ err: String(e).slice(0, 200) }); }
            return origSet.call(this, v);
          };
          try { Object.defineProperty(el, 'src', desc); } catch (e) {}
        }
      }
    } catch (e) {}
    return el;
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
  if (/sp-trk\.com\/(i|t|u)/.test(r.url())) {
    let b = ''; try { b = await r.text(); } catch (e) {}
    resp.push({ s: r.status(), u: r.url().slice(0, 200), body: b.slice(0, 600) });
    console.log('RESP', r.status(), r.url().slice(0, 130), '|', b.slice(0, 120).replace(/\s+/g, ' '));
  }
});
try { await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 60000 }); } catch (e) { console.log('goto:', e.message.slice(0, 150)); }
await page.waitForTimeout(15000);
const events = await page.evaluate(() => window.__safT?.events || []).catch(() => []);
mkdirSync('/tmp/opencode/spideraf', { recursive: true });
const out = `/tmp/opencode/spideraf/${tag}-tamper-${Date.now()}.json`;
writeFileSync(out, JSON.stringify({ target, events, resp }, null, 2));
console.log('tamper events:', events.length);
for (const e of events) console.log(JSON.stringify(e, null, 1).slice(0, 800));
const iResp = resp.filter(r => /\/i\//.test(r.u));
console.log('/i/ responses:', iResp.map(r => r.s).join(','), '| accepted(200)?', iResp.length > 0 && iResp.every(r => r.s === 200));
console.log('wrote', out);
await browser.close();