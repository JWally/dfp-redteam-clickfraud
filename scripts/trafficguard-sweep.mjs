import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
const target = process.argv[2] || 'https://www.thedividendmachine.com/digital-newsletters';
const tag = process.argv[3] || 'tdm';
const INIT = `(() => {
  window.__tg = window.__tg || { xhr: [], fetch: [], json: [] };
  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) { this._url = u; return origOpen.call(this, m, u); };
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (body) {
    try { if (this._url && /trafficguard|tgtag/.test(this._url)) window.__tg.xhr.push({ ts: Date.now(), url: this._url, body: typeof body === 'string' ? body : String(body) }); } catch (e) {}
    return origSend.call(this, body);
  };
  const rf = window.fetch;
  window.fetch = function (input, init) {
    try {
      const u = typeof input === 'string' ? input : input && input.url;
      if (u && /trafficguard|tgtag/.test(u)) window.__tg.fetch.push({ ts: Date.now(), url: u, m: init?.method, body: init && typeof init.body === 'string' ? init.body : null });
    } catch (e) {}
    return rf.call(this, input, init);
  };
  const RS = JSON.stringify;
  JSON.stringify = function (v, r, sp) {
    try { if (v && typeof v === 'object') { const k = Object.keys(v); if (k.length > 6) window.__tg.json.push({ ts: Date.now(), keys: k.slice(0, 50), full: RS(v, r, sp).slice(0, 80000) }); } } catch (e) {}
    return RS.call(this, v, r, sp);
  };
})();`;
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', locale: 'en-US', viewport: { width: 1440, height: 900 } });
await ctx.addInitScript({ content: INIT });
const page = await ctx.newPage();
const resp = [];
page.on('response', async r => { if (/trafficguard|tgtag/.test(r.url())) { let b=''; try{b=await r.text();}catch(e){} resp.push({ s: r.status(), u: r.url().slice(0,200), body: b.slice(0,4000) }); console.log('RESP', r.status(), r.url().slice(0,140), '|', b.slice(0,300).replace(/\s+/g,' ')); } });
try { await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 60000 }); } catch(e) {}
await page.waitForTimeout(14000);
const cap = await page.evaluate(() => window.__tg).catch(()=>null);
mkdirSync('/tmp/opencode/trafficguard', { recursive: true });
const out = `/tmp/opencode/trafficguard/${tag}-sweep-${Date.now()}.json`;
writeFileSync(out, JSON.stringify({ target, cap, resp }, null, 2));
console.log('xhr', cap?.xhr?.length, 'fetch', cap?.fetch?.length, 'json', cap?.json?.length);
for (const x of [...(cap?.xhr||[]), ...(cap?.fetch||[])]) { console.log('--', (x.m||'XHR'), x.url.slice(0,150)); console.log('   body:', String(x.body||'').slice(0,1200)); }
console.log('--- json.stringify (trafficguard-ish) ---');
for (const j of (cap?.json||[])) if (/visitor|browser|device|finger|event|propert/i.test((j.keys||[]).join(','))) console.log('  keys:', (j.keys||[]).join(', ').slice(0,200));
console.log('wrote', out);
await browser.close();
