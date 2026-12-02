# Anti-click-fraud crew — extension round 2 (DoubleVerify · ClickPatrol · Adscore · ClickGUARD · Lunio)

Authorized **public-asset analysis** (2026-12-02). Continuation of the
click-fraud red-team series. Primary mission: red-team. Secondary mission:
extract what to keep/chuck/harden (see `CLICKFRAUD_LEARNINGS_2026_12_01.md`).

## Verdict summary (proven results only)

| Vendor | Read payload | Tamper | Mint | Evidence |
|---|---:|---:|---:|---|
| **DoubleVerify** | 🟢 **live** — `signals/{bsc,ids,vlp}/pub.json` readable JSON (ABS/BSC blocklists, DVR visitor id); `tps.doubleverify.com/visit.js` server-rendered config (fd/ee blocks); `event.jpg` measurement; `dv-measurements11498.js` (canvas/webgl fingerprint) | 🟢 **live, accepted** — `signals` endpoints ignore the `token` entirely: replay / tampered-URL / **bogus token all 200 + fresh data** | 🔴 visitor id `DVR` is line-item-scoped (server-assigned), not a trust identity | `results/dv/` |
| **ClickPatrol** | 🟢 **live** — `trck-002.clckptrl.com/?uid=<GUID>&u=<url>&visitor_id=cp_<ts><rand>&session_id=…` beacon; `cp-core.js` (dataLayer hook, CLICK_KEYS, extended cookies `_ga/_fbc/_gcl_*`) | 🟢 **live, accepted** — forged `uid`/`visitor_id`/`session_id`/`u` → **200** (client-mintable identity; garbage values accepted) | 🟢 `visitor_id=cp_…` is **client-minted** per run | `results/clickpatrol/` |
| **Adscore** | 🟢 **live (platform bundle)** — `c.adsco.re` bundle (canvas/webgl/UA/timing probes); `4/6.adsco.re` **return IPv4/IPv6 + hash** (server-issued echo); `:2087` port probes; **minted per-visitor probe subdomains** (`<id>.n4/l4/s4.adsco.re`); `cid` visitor id | 🟡 client signals readable/editable pre-beacon; **verdict path key-gated** (`adsco.re/p` → 402 Invalid API key; 421 on short body) — minted domains accept hits but are probes, not a verdict | 🔴 key-gated gate | `results/adscore/` |
| ClickGUARD | 🟢 sensor bundle (120 KB obfuscated, `api.clickguard.ai`); **`/v1/pow.wasm` (1.7 KB real WASM PoW!)** + `/v1/widget`; full fingerprint set | 🟡 not live-captured (no merchant deployment found; sensor is Cloudflare-fronted + per-account) | — | `c-adsco` n/a |
| **Lunio** | 🔴 **account-gated** — script URL per-account minted; `api.lunio.ai/v1/score` → **403**; all `cdn.lunio.ai/*.js` paths 404; "cookieless encrypted click data" claim = payload sealed, no account to observe | 🔴 | 🔴 | — |

## 5-vendor highlights (what makes each one tick)

### DoubleVerify — the verification giant, weak API auth
- Publisher tag: `pub.doubleverify.com/dvtag/<ctx>/<cmp>/pub.js` →
  `signals/{bsc,ids,vlp}/pub.json?ctx&cmp&url&token`
- `bsc` returns `ABS` (absolute blocklist line-ids), `BSC` (brand-safety
  category ids), `DVR:["srtb_<uuid>"]` (session visitor id)
- `ids` returns `DVR:["srti_<uuid>"]`, `vlp` returns viewability slot lists
  (`VLP`/`TVP` with ad-unit sizes) — all **client-readable JSON**
- `tps.doubleverify.com/visit.js` returns a **server-rendered script**
  (config + `fd` blocks for IPv6-from-CDN research, `isBsAllow` flag) with an
  `impid` per impression; final measurement `event.jpg?impid=…` (204)
- `dv-measurements11498.js` (425 KB) = the fingerprint/measurement engine
  (canvas `toDataURL`, webgl, sendBeacon)
- **Finding:** the `token` query param is decoration — bogus/stripped tokens
  still return full blocklist + fresh `DVR`. Least-symmetric auth we've seen.
  Trade-off: entry-level blocklists/visitor ids are client-shared (they're
  *publisher* data, not fraud secrets); the real decision stays server-side.

### ClickPatrol — SMB tracker, fully forgeable
- `cp-core.js` (54 KB, readable): `TRACKER_BASE='https://trck-002.clckptrl.com/'`,
  `CLICK_KEYS=[source,gclid,gbraid,wbraid,fbclid,msclkid,ttclid,li_fat_id,vd]`,
  `EXTENDED_COOKIES=[_ga,_gcl_au,_gcl_aw,_gcl_gb,_gcl_ag,_gcl_gs,_fbp,_fbc,li_fat_id]`
  — hooks `window.dataLayer`, mirrors GTM behaviour, replays queued trackers
- Beacon: `trck-002.clckptrl.com/?uid=<GUID>&u=<landing>&visitor_id=cp_<ts><rand>&session_id=cp_…` → `window.dataLayer.push([])`
- **Finding:** `visitor_id` is **client-minted** (`cp_<timestamp><hex>`), `uid`
  is a fixed GUID; forged `uid`/garbage ids accepted (200). Conversion ping
  goes to `conversion-001.clckptrl.com/conv_trck.php`.
- Live deployments: bueroservice24.de, yourhosting.nl (NL/EU SMB tier).

### Adscore — the clever one (IP echo + minted probe hosts + key gate)
- Platform bundle `c.adsco.re` (98 KB) runs **timing probes** against
  `4.adsco.re` / `6.adsco.re` (and `:2087`) — these **return the external
  IPv4/IPv6 AND a hash** to the client, which then ships it back (proxy/DC
  cross-check that can't be spoofed by UA/payload alone)
- Per-visitor **minted probe subdomains** (`<randid>.n4/l4/s4.adsco.re`) receive
  beacons; browser feature/DOM probes with `ai 13/14/15`, `s 36/37` counters
- `adsco.re/p` = scoring gate: **402 `{"code":"request","Invalid API key"}`**
  (key-gated) and **421** on undersized bodies
- **Finding:** the client fingerprint is readable/editable, but the *verdict
  path* requires a key and the IP-echo hash is server-issued — the best
  anti-tamper of the round.

### ClickGUARD — the sleeper (WASM proof-of-work)
- `api.clickguard.ai/v1/api.js` (120 KB, obfuscator.io) → **`/v1/pow.wasm`**
  (1.7 KB REEL WASM PoW module, fetchable) + `/v1/widget` renderer
  (banner UI), full fingerprint set (canvas/webgl/hwConc/deviceMemory/webdriver/
  touch/screen/lang/platform/tz)
- No public merchant deployment found on urlscan (Cloudflare-fronted,
  per-account); sensor behavior not live-captured this round.

### Lunio — sealed by design (account-gated)
- "Cookieless + encrypted click data" → script URL minted per account, data
  POST sealed, score API `403` without credentials. Honest boundary: no live
  payload obtainable without a customer account.

## Learnings delta (keep/chuck/harden — new for this round)

**KEEP**
- **IP-echo + server hash** (Adscore `4./6.adsco.re`): have your own server
  tell the client the IP+digest it sees, then have the client re-report it —
  kills payload-only spoofing. Simple, cheap, strong.
- **Per-visitor minted probe hosts** (Adscore `<id>.n4.adsco.re`): makes
  replay distinguishable (each id is unique per session).
- **Server-rendered config script** (DV `visit.js`): the client executes what
  the server says — the "tag decision" lives server-side.
- **WASM PoW** (ClickGUARD `/v1/pow.wasm`): cost-gated verification client-side.
- **Line-item scoping** (DV `signals/*`): return publisher-scoped blocklists
  to the client (not fraud secrets) — even a leaked token leaks little.

**CHUCK / AVOID**
- **Client-minted identity** accepted without validation (ClickPatrol
  `visitor_id=cp_…`, ClickCease `Fp:''`) — forgeable in one request. Stop.
- **Decorative auth tokens** (DV `signals?token=…`) — if the token isn't
  checked, any "security" from it is theater.
- **Plaintext landing+click beacons** (ClickPatrol `?uid=&u=&visitor_id=` GCD)
  — readable and forgeable end to end.

**HARDEN (for our own stack)**
- Combine the three patterns that held: **server-issued identity + per-session
  nonce + key-gate the *decision*** (Adscore/DV/Lunio all do parts).
- If you must mint an id client-side, **sign it** (HMAC with server key) and
  **verify on every decision**, never accept an unsigned client id.
- Return **scoped, non-secret data** to the client (DV line-item blocklists:
  fine) and keep **real verdicts** server-side (nobody here exposes a usable
  verdict — and the ones that did, like TrafficGuard, we forged).

## Scripts/artifacts

- `scripts/doubleverify-sweep.mjs`, `doubleverify-tamper.mjs`
- `scripts/clickpatrol-sweep.mjs`, `clickpatrol-tamper.mjs`
- `scripts/adscore-sweep.mjs`
- `results/dv/` (sweep + tamper + 425KB measurements bundle)
- `results/clickpatrol/` (sweep)
- `results/adscore/` (98KB c.adsco bundle + control-page sweep)
- ClickGUARD / Lunio: recon-only this round (account/deployment-gated).