#!/usr/bin/env node
/**
 * cg-pow-solve.mjs — standalone ClickGUARD PoW solver + verifier.
 *
 * Recovered algorithm (2026-12-02, from /v1/pow.wasm disassembly + live test):
 *
 *   solve(seed, difficulty) -> smallest nonce d >= 0 such that
 *     SHA256("seed:d") has [difficulty >> 1] leading zero bytes,
 *     and if difficulty is odd, the next nibble (4 bits) is also zero.
 *
 *   i.e. the digest must have `difficulty` half-bytes... more precisely:
 *     n = difficulty >> 1;  digest[0..n-1] == 0 && (odd ? (digest[n] & 0xF0) == 0 : true)
 *
 *   The JS wrapper (api.js) hex-encodes "seed:nonce" (the string the wasm
 *   writes into memory at offset 0) as the `hash` field submitted to
 *   POST /v1/challenge. The server re-verifies by re-hashing — a forged
 *   nonce/hash gets action:"block". Verification is ~1 SHA256; solving is
 *   2^(4*difficulty) hashes.
 *
 * Usage:
 *   node cg-pow-solve.mjs solve "seed" 4
 *   node cg-pow-solve.mjs verify "seed" 4 <nonce>
 *   node cg-pow-solve.mjs hash "seed" <nonce>
 */
import { createHash } from 'node:crypto';

const H = (s) => createHash('sha256').update(s).digest();

export function powOk(seed, nonce, difficulty) {
  const d = H(seed + ':' + nonce);
  const n = difficulty >> 1;
  for (let i = 0; i < n; i++) if (d[i] !== 0) return false;
  if (difficulty & 1) return (d[n] & 0xf0) === 0;
  return true;
}

export function powSolve(seed, difficulty, max = 5e7) {
  for (let nonce = 0; nonce < max; nonce++) {
    if (powOk(seed, nonce, difficulty)) return nonce;
  }
  return -1;
}

// the `hash` the sensor submits = hex("seed:nonce")
export function sensorHash(seed, nonce) {
  return Buffer.from(seed + ':' + nonce, 'latin1').toString('hex');
}

const [, , cmd, seed, difficulty, nonce] = process.argv;
if (cmd === 'solve') {
  const d = parseInt(difficulty, 10);
  const t0 = Date.now();
  const n = powSolve(seed, d);
  console.log(JSON.stringify({ seed, difficulty: d, nonce: n, hash: sensorHash(seed, n), ms: Date.now() - t0 }));
} else if (cmd === 'verify') {
  const ok = powOk(seed, parseInt(nonce, 10), parseInt(difficulty, 10));
  console.log(JSON.stringify({ seed, difficulty, nonce, valid: ok, hash: sensorHash(seed, nonce) }));
} else if (cmd === 'hash') {
  console.log(sensorHash(seed, parseInt(nonce, 10)));
} else {
  console.log('usage: solve <seed> <difficulty> | verify <seed> <difficulty> <nonce> | hash <seed> <nonce>');
}
