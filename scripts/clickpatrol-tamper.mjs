#!/usr/bin/env node
/**
 * clickpatrol-tamper.mjs <url> <tag> — tamper ClickPatrol's live tracker
 * beacon: hook the trck-002.clckptrl.com request, strip/forge uid +
 * visitor_id + session_id + u (landing URL), reship, confirm 200.
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const target = process.argv[2] || 'https://www.bueroservice24.de/';
const tag = process.argv[3] || 'bueroservice24';

const INIT = `(() => {
  window.__cpT = window.__cpT || { events: [] };
  const origNV = window.navigator.sendBeacon.bind(window.navigator);
  // also hook script src setter (the beacon loads as a script/img)
  const origCreate = document.createElement.bind(document);
  document.createElement = function (name) {
    const el = origCreate(name);
    try {
      if (name.toLowerCase() === 'script' || name.toLowerCase() === 'img') {
        const proto = name.toLowerCase() === 'script' ? HTMLScriptElement : HTMLImageElement;
        const desc = Object.getOwnPropertyDescriptor(proto.prototype, 'src');
        if (desc && desc.set) {
          const origSet = desc.set;
          desc.set = function (v) {
            try {
              if (typeof v === 'string' && v.includes('trck-002.clckptrl.com')) {
                const u = new URL(v);
                const before = u.toString().slice(0, 240);
                u.searchParams.set('uid', 'TAMPERED-UID-0000');
                u.searchParams.set('visitor_id', 'cp_tampered_' + Date.now());
                u.searchParams.set('session_id', 'cp_tampered_session');
                u.searchParams.set('u', 'https://example.com/forged-landing');
                window.__cpT.events.push({ ts: Date.now(), before, after: u.toString().slice(0, 240) });
                return origSet.call(this, u.toString());
              }
            } catch (e) { window.__cpT.events.push({ err: String(e).slice(0, 200) }); }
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
  if (/trck-002\.clckptrl\.com/.test(r.url())) {
    let b = ''; try { b = await r.text(); } catch (e) {}
    resp.push({ s: r.status(), u: r.url().slice(0, 260), body: b.slice(0, 300) });
    console.log('BEACON RESP', r.status(), r.url().slice(0, 180));
  }
});
try { await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 60000 }); } catch (e) { console.log('goto:', e.message.slice(0, 150)); }
await page.waitForTimeout(15000);
const events = await page.evaluate(() => window.__cpT?.events || []).catch(() => []);
mkdirSync('/tmp/opencode/clickpatrol', { recursive: true });
const out = `/tmp/opencode/clickpatrol/${tag}-tamper-${Date.now()}.json`;
writeFileSync(out, JSON.stringify({ target, events, resp }, null, 2));
console.log('tamper events:', events.length);
for (const e of events) console.log(JSON.stringify(e, null, 1).slice(0, 700));
console.log('server responses:', JSON.stringify(resp.map(r => r.s)));
console.log('accepted (200)?', resp.length > 0 && resp.every(r => r.s === 200));
console.log('wrote', out);
await browser.close();