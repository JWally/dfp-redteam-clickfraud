#!/usr/bin/env node
/**
 * cg-token.mjs — ClickGUARD v1/challenge token deep-dive.
 *
 * Mints a token against POST /v1/challenge with a forged (unvalidated)
 * sitekey, decodes the signed payload, and tries to forge/reproduce the
 * HMAC signature with known-data candidates.
 *
 * Findings (2026-12-02):
 *  - sitekey is NOT validated on /v1/challenge (any string -> 200 + token)
 *  - payload = {t, r (random), s (session echo), score, verdict}; verdict is
 *    server-side (0.86 confirmed_bot regardless of UA/signals/action field)
 *  - 32-byte sig; no known-data candidate reproduces it (server secret)
 *  - POST /v1/session-init DOES validate the sitekey (404 Unknown sitekey)
 *
 * Usage: node cg-token.mjs [sitekey]
 */
import { createHmac, createHash } from 'node:crypto';

const SITEKEY = process.argv[2] || 'cg_demo_fake_key_0001';

async function mint() {
  // The server 500s on skeleton signal bodies — load a real captured body if present.
  const { readFileSync, existsSync } = await import('node:fs');
  const CAP = '/tmp/opencode/smb-trio/cg-full-body.json';
  const signals = existsSync(CAP)
    ? JSON.parse(readFileSync(CAP, 'utf8')).signals
    : { patterns: { canvas: { winding: true } }, widget_render_ts: Date.now() };
  const body = JSON.stringify({
    sitekey: SITEKEY,
    session_id: 'token-dive-' + Math.random().toString(16).slice(2),
    signals,
    ts: Date.now(),
  });
  const r = await fetch('https://api.clickguard.ai/v1/challenge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' },
    body,
  });
  const j = await r.json();
  const tok = j.data?.token;
  if (!tok) { console.log('no token:', r.status, JSON.stringify(j).slice(0, 200)); return; }
  const [p, sig] = tok.split('.');
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
  console.log('minted token for sitekey', JSON.stringify(SITEKEY));
  console.log('payload:', payload);
  console.log('sig length:', Buffer.from(sig, 'base64url').length, 'bytes');

  // forgery attempt: reproduce sig with known-data candidates
  const secrets = [
    '', SITEKEY, 'clickguard', 'ClickGuard', 'clickguard.ai', 'api.clickguard.ai',
    'clickguard-secret', 'cg-secret', 'secret', 'hmac', 'pow', payload.r, payload.s,
    payload.r + payload.s, payload.s + payload.r, 'change-me', 'ClickGuardSecret',
  ];
  let tried = 0, match = null;
  for (const sec of secrets) {
    for (const data of [Buffer.from(p), Buffer.from(JSON.stringify(payload)), Buffer.from(p + '.')]) {
      tried++;
      for (const [name, fn] of [
        ['hmac-sha256', () => createHmac('sha256', String(sec)).update(data).digest('base64url')],
        ['hmac-sha512', () => createHmac('sha512', String(sec)).update(data).digest('base64url').slice(0, 43)],
        ['sha256', () => createHash('sha256').update(data).digest('base64url')],
      ]) {
        if (fn() === sig) { match = { sec, data: data.length, name }; }
      }
    }
  }
  console.log('forgery: tried', tried, 'known-data combos ->', match ? 'MATCH ' + JSON.stringify(match) : 'no match (server-keyed HMAC)');
}

mint().catch(e => { console.error(e.message); process.exit(1); });
