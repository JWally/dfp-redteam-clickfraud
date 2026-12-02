#!/usr/bin/env node
/**
 * cg-challenge.mjs — drive the ClickGUARD challenge flow end-to-end with a
 * forged (unvalidated) sitekey, mirroring api.js's _0x4281bb loop:
 *
 *   POST /v1/challenge {sitekey, session_id, signals}            -> {action, seed?, difficulty?, token}
 *   if action === "pow": solve locally, re-POST with {pow:{nonce,hash}}
 *   observe final action (allow / block / pow).
 *
 * Finding: the sitekey is NOT validated (any fake key works), the decision
 * token is HMAC-signed server-side (not forgeable), and the server re-verifies
 * the PoW (a submitted pow that fails -> action:"block"). The PoW itself is
 * standard SHA-256 hashcash and trivially cheap to solve in Node.
 *
 * Usage: node cg-challenge.mjs [sitekey]
 */
import { powSolve, sensorHash } from './cg-pow-solve.mjs';

const SITEKEY = process.argv[2] || 'cg_demo_fake_key_0001';
const API = 'https://api.clickguard.ai/v1/challenge';

function post(body) {
  return fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' },
    body: JSON.stringify(body),
  }).then(async r => ({ status: r.status, json: await r.json().catch(() => null) }));
}

// The server 500s on skeleton signal bodies — it wants the full fingerprint.
// Load a real captured body if present, else build a minimal-but-valid one.
import { readFileSync, existsSync } from 'node:fs';

const CAPTURED = '/tmp/opencode/smb-trio/cg-full-body.json';
const signals = existsSync(CAPTURED)
  ? JSON.parse(readFileSync(CAPTURED, 'utf8')).signals
  : {
      mouse_history: [], key_timings: [], click_history: [], scroll_history: [],
      focus_history: [], pointer_history: [], wheel_history: [], touch_history: [],
      clipboard_history: [], input_history: [], pointer_action_history: [],
      selection_history: [], mutation_history: [], error_history: [], motion_history: [],
      gesture_history: [], widget_render_ts: Date.now(),
      patterns: { canvas: { winding: true, geometry: 'data:image/png;base64,iVBORw0KGgo=' } },
    };

async function main() {
  const session_id = (globalThis.crypto?.randomUUID?.() || 'x').replace(/-/g, '').slice(0, 32);
  let body = { sitekey: SITEKEY, session_id, signals, ts: Date.now() };

  let r = await post(body);
  let data = r.json?.data ?? r.json;
  console.log('1st POST:', r.status, 'action=', data?.action, data?.seed ? `seed=${data.seed} diff=${data.difficulty}` : '');

  let attempts = 0;
  while (data?.action === 'pow' && attempts < 3) {
    const { seed, difficulty } = data;
    console.log(`  -> pow challenge: seed=${seed} difficulty=${difficulty}`);
    const t0 = Date.now();
    const nonce = powSolve(seed, difficulty);
    const hash = sensorHash(seed, nonce);
    console.log(`  -> solved nonce=${nonce} (${Date.now() - t0}ms) hash=${hash.slice(0, 24)}…`);
    body = { ...body, pow: { nonce, hash } };
    r = await post(body);
    data = r.json?.data ?? r.json;
    console.log(`${attempts + 2}nd POST:`, r.status, 'action=', data?.action);
    attempts++;
  }

  console.log('final action:', data?.action, '| token payload:', data?.token ? JSON.parse(Buffer.from(data.token.split('.')[0], 'base64url').toString()) : null);
}

main().catch(e => { console.error(e.message); process.exit(1); });
