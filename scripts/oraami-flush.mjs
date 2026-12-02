#!/usr/bin/env node
/**
 * oraami-flush.mjs — load the Oraami tracker with the real sitekey in a DOM-parsed
 * script tag (so document.currentScript + data-* attrs work), then drive the
 * public window.Oraami API (track + flush) and capture the collect POST.
 */
import { chromium } from 'playwright';

const COLLECTOR = 'https://collect.oraami.com';
const SITEKEY = 'oraami_61222492b6cae89d1cff83197a8e56f6fd361fbaf9f5e353';

const HTML = `<!DOCTYPE html><html><head><title>app</title></head><body>
<div class="clickguard-captcha" data-action="signup"></div>
<script src="${COLLECTOR}/oraami-tracker.js" async
  data-collector="${COLLECTOR}" data-platform-origin="https://app.clickguard.com"
  data-sitekey="${SITEKEY}" data-protection="true"></script>
</body></html>`;

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({
  userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  viewport: { width: 1440, height: 900 },
});
const page = await ctx.newPage();
await page.addInitScript(() => {
  window.__cap = [];
  const rf = window.fetch;
  window.fetch = function (...a) {
    try { window.__cap.push({ u: String(a[0]).slice(0, 300), body: a[1] && a[1].body ? String(a[1].body).slice(0, 8000) : null }); } catch (e) {}
    return rf.apply(this, a);
  };
});
await ctx.route('https://app.clickguard.com/**', async route => {
  const u = route.request().url();
  if (u.includes('/.well-known/oraami/session')) {
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sessionId: 'sess-live-789', token: 'tok-xyz', sequence: 1, intervalMs: 10000 }) });
  }
  return route.fulfill({ status: 200, contentType: 'text/html', body: '<html><head><title>app</title></head><body></body></html>' });
});
await page.goto('https://app.clickguard.com/', { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
await page.setContent(HTML);
await page.waitForTimeout(15000);
const api = await page.evaluate(async () => {
  const O = window.Oraami;
  if (!O) return { err: 'no Oraami' };
  const out = { sessionId: O.sessionId, status: O.status };
  try { if (typeof O.track === 'function') O.track('page_view', { url: location.href }); } catch (e) { out.trackErr = String(e).slice(0, 80); }
  try { if (typeof O.flush === 'function') await O.flush(); } catch (e) { out.flushErr = String(e).slice(0, 120); }
  return out;
}).catch(e => ({ evalErr: String(e).slice(0, 120) }));
console.log('API:', JSON.stringify(api));
await page.waitForTimeout(10000);
const cap = await page.evaluate(() => window.__cap).catch(() => []);
console.log('=== transports:', cap.length);
cap.forEach(c => { console.log(' ', c.u); if (c.body) console.log('    body:', c.body.slice(0, 1500)); });
await browser.close();
