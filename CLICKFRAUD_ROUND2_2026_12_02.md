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
| ClickGUARD | 🟢 **live** — `api.clickguard.ai/v1/api.js` (120 KB obfuscated) fully deobfuscated; **`/v1/pow.wasm` (1.7 KB) reverse-engineered: standard SHA-256 hashcash** (`SHA256("seed:nonce")` must have `difficulty>>1` leading zero bytes + nibble if odd); `v1/challenge` flow mapped (signals → `{action,seed,difficulty,token}` → if `pow` solve+re-POST) | 🟢 **live, accepted** — `v1/challenge` **does not validate the sitekey** (fake `cg_demo_fake_key_0001` → 200 + signed token); full 31 KB signal body forgeable/replayable | 🟡 **PoW not forgeable** (server re-verifies: garbage `pow` → `action:block`) but **token freely mintable for any sitekey** (HMAC-signed, score 0.86 `confirmed_bot` served even to a forged key) | `results/clickguard/` |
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

### ClickGUARD — the sleeper (WASM proof-of-work, fully cracked)

- `api.clickguard.ai/v1/api.js` (120 KB, obfuscator.io) → **`/v1/pow.wasm`**
  (1.7 KB real WASM PoW module, fetchable) + `/v1/widget` renderer
  (banner UI), full fingerprint set (canvas/webgl/hwConc/deviceMemory/webdriver/
  touch/screen/lang/platform/tz). String table (693 entries) + decoder extracted
  and the whole bundle deobfuscated (`results/clickguard/cg-api-deobfuscated.js`).
- **PoW algorithm (recovered from `wasm2wat` disassembly + live verification):**
  `solve(seedLen, difficulty) -> nonce` where `difficulty` is in **bytes-ish
  units** — `n = difficulty >> 1` digest bytes must be zero, plus if odd, the
  next nibble (`digest[n] & 0xF0`) must be zero. It hashes `"seed:nonce"` with
  **standard SHA-256** (K-table at offset 1024, digest written at 640). The JS
  wrapper then hex-encodes the `"seed:nonce"` string from memory as the `hash`.
  Verified: wasm `solve` == Node `crypto.sha256` model on 4 cases
  (`ab`/2→19, `xyz`/4→1491, `hello`/4→39366, `a`/1→0). Cost ≈ 2^(4·difficulty)
  hashes; difficulty 4 ≈ 2^16 hashes ≈ 17 ms in Node.
  (Early "nonce 80 / 55688" numbers were artifacts — `mem.fill(0)` had wiped the
  SHA-256 K-constants; a fresh instance gives the clean numbers above.)
- **Challenge flow** (`_0x4281bb`): `POST /v1/challenge` with the fingerprint
  body → response `{action, seed?, difficulty?, token}`; if `action==="pow"`
  solve locally and re-POST `{pow:{nonce,hash}}` (≤3 retries); `block` = blocked.
- **Mint verdict (proven live):**
  - **The sitekey is NOT validated** — a fake `cg_demo_fake_key_0001` on a
    control page got `200` + a **signed HMAC token**
    `{"t":…,"r":…,"s":<session>,"score":0.86,"verdict":"confirmed_bot"}` with
    `action:"allow"`. Tokens are freely mintable for any sitekey string.
  - **The PoW itself is not forgeable** — the server re-verifies: submitting any
    parseable `pow:{nonce,hash}` with a non-empty hash that fails → `action:"block"`;
    empty/malformed `pow` → same as no pow (allowed). A bot can't skip the work —
    but the work is trivial (our Node solver does it in ms), so the PoW raises
    attacker cost ~2^(4·difficulty) hashes, nothing more.
  - The verdict token is **HMAC-signed server-side** — payload can't be forged,
    but any unauthenticated client can obtain one for a fake sitekey.

#### Deep-dive 2: the token / HMAC / verdict surface (2026-12-02, addendum)

**Signed token anatomy** — every `v1/challenge` response returns
`base64url(payload).base64url(sig32)`:
```json
{"t":<ms>,"r":"<11-char random>","s":"<session_id echo>","score":0.86,"verdict":"confirmed_bot"}
```
- 32-byte signature; **126 known-data HMAC/sha combos (sitekey, session, r, s,
  b64, json bytes, common secrets) all fail** — it's keyed by an unknown
  server secret. Token forgery with public data: **not possible**.
- TTL constants from the bundle: `tokenTtlMs=5min`, `sessionTtlMs=30min`,
  `challengeTtlSeconds=10min` — tokens are meant to be short-lived.

**Verdict is server-side, not client-forgeable (proven live):**
- Score/verdict `0.86 confirmed_bot` returned identically across: 4 UA strings
  (iPhone / Googlebot / curl / Chrome), 4 signal sets (human-like mouse+keys,
  bot-frenzy, minimal, base 31KB), same-session repeats, and `action` field
  values (`classify/pow/verify/challenge/resolve/monitor/protect/block/allow`).
- The entire client fingerprint is **decorative for the decision** — the score
  is IP/network/server-derived. You can't flip the verdict by editing signals.

**Sitekey validation asymmetry (the real hole):**
- `POST /v1/challenge` + full body → **200 + signed token for ANY sitekey**
  (`cg_demo_fake_key_0001`, `zzq<ts>`, …). Sitekey never checked on this path.
- `POST /v1/session-init` → **404 `Unknown sitekey`** for the same keys
  (and 10 brute-forced plausible shapes). This endpoint DOES validate.
- Net: any unauthenticated client can mint **valid signed ClickGUARD tokens**
  (with real verdicts) for any sitekey string. The merchant-side verify
  (server-to-server, no public endpoint found on `app./pulse./api.`) is the
  only remaining gate, and it's unreachable without an account.

**PoW is genuinely not forgeable (proven live):**
- Submit any parseable `pow:{nonce,hash}` with non-empty hash → `action:block`
  (server re-verifies by re-hashing). Empty/malformed `pow` → treated as "no
  pow claimed" (allowed on allow-actions). No skip, no forgery.
- But it's a cost gate, not a detector: our Node solver reproduces the wasm
  in ms, and the sitekey is unvalidated, so a bot just mints fresh tokens.

**Other endpoints:**
- `GET /v1/forms?sitekey=<any>` → `{"urls":[]}` (no cookie, no validation).
- `GET /v1/widget` → static verification shell (postMessage-driven, passive).
- `pulse.clickguard.com/sc` → conversion pixel that calls `window.CG.conversion()`.
- No cookies set anywhere; `cg_data_*` cookie reader exists in the bundle but
  the server never set one on any tested path.

**Honest grade:** Read 🟢 / Tamper 🟢 (sitekey + full body forgeable; verdict
and signature NOT) / Mint 🟡 (PoW un-forgeable — the strongest piece in the
whole crew — but tokens freely mintable for arbitrary sitekeys, and the
client-facing decision can't be influenced).

#### Deep-dive 3: proxy-IP score experiment — the verdict is a constant (2026-12-02)

**Question:** does the exit IP change the score/verdict? (We were on an AWS
datacenter IP — the hypothesis was that a residential/mobile exit might score
more human.)

**Setup:** full 31 KB captured signal body POSTed to `v1/challenge` through 5
real proxy exits (Soax residential/mobile), plus direct AWS. Every request got
a fresh session_id; UAs and signal bodies varied across runs.

| Exit (verified via ipinfo) | ASN / ISP | Score | Verdict |
|---|---:|---|---|
| AWS datacenter (direct) | 14618 Amazon | 0.86 | confirmed_bot |
| Soax residential — FI | 16086 DNA Oyj | 0.86 | confirmed_bot |
| Soax residential — US Comcast (FL) | 7922 Comcast | 0.86 | confirmed_bot |
| Soax residential — Dallas TX | 14593 Starlink (SpaceX) | 0.86 | confirmed_bot |
| Soax mobile — US T-Mobile (VA) | 21928 T-Mobile | 0.86 | confirmed_bot |

Also invariant under: iPhone UA + touch-history signals (via T-Mobile exit),
mobile UA via Starlink exit, 11 sitekey shapes (`zzq<ts>`, `150999znvIfP`,
`cg_12345`, `clickguard_sitekey_test`, …), and 4 signal sets.

**Conclusion:** with an **unvalidated sitekey**, the score/verdict is a **fixed
constant** — `0.86 confirmed_bot` — and *nothing* the client sends (IP, UA,
signals, sitekey string) moves it. The real scoring model only engages for a
*valid* sitekey (`session-init` is the validator: every fake key → 404
`Unknown sitekey`). So the proxy experiment refines the earlier finding: the
verdict isn't cleverly IP-anchored — it's simply a static default for unknown
sitekeys. Consequences:
- Token minting is real but always yields `confirmed_bot` — useless for
  faking a human at a real merchant (their server-side verify would also see
  the sitekey mismatch).
- Client-side cost-gating (fingerprint + PoW + tokens) is bypassable end-to-end
  for unknown sitekeys; the only genuine gate is the *valid sitekey*, which we
  could not obtain (per-account, account-gated).
- `scripts/cg-proxy-score.sh` reproduces the test with any proxy (creds passed
  via curl args, none embedded).

#### Deep-dive 4: the sitekey hunt — real production key found (2026-12-02)

**Goal:** find a *validated* ClickGUARD sitekey (the one thing that lights up
the real scoring model; `session-init`/`email-check` 404 every fake key).

**Path to the key (all public):**
1. ClickGUARD's case studies (`/success-stories`, CMS-rendered) → 6 named
   merchants: Flexopus, HIP Creative, Compost Guy, CLICKPlacement, Battle Plan
   Marketing, Senior Care Clicks.
2. Merchant sweeps → Compost Guy + Flexopus use the **legacy pulse tracker**
   (`pulse.clickguard.com/s/<acid>/<ast>`) — real but different product.
3. ClickGUARD's own site embeds the **widget** (`api.clickguard.ai/v1/api.js`
   + `data-sitekey`) but *commented out* on every page (free-demo, calculator,
   contact, staging webflow) with `data-sitekey="0x49969fc35be2afaff662c40b"` —
   a placeholder (literally `"0x" + Webflow collection ID`; `session-init` 404s
   it, so never registered).
4. The **app bundle** (`app.clickguard.com/static/js/main.46fad382.js`, 8.5 MB)
   reveals the real tracker bootstrap:
   ```js
   script.src = "https://collect.oraami.com/oraami-tracker.js"
   script.dataset.siteKey = "oraami_61222492b6cae89d1cff83197a8e56f6fd361fbaf9f5e353"
   ```
   → ClickGUARD's advanced-tracking product is **Oraami**
   (`collect.oraami.com`, `app.oraami.com`).

**The validated key + origin binding (proven live):**
```
siteKey = oraami_61222492b6cae89d1cff83197a8e56f6fd361fbaf9f5e353
GET collect.oraami.com/v1/site-config?siteKey=<key>
  Origin: https://app.clickguard.com  -> 200 {identificationVersion:1, policy:{...}}
  Origin: app.oraami.com / clickguard.com / null / evil.com -> 403 {"error":"origin_rejected"}
```
- The sitekey is **registered and bound to the app.clickguard.com origin** —
  this is ClickGUARD's real production key on the Oraami collector, properly
  origin-gated (unlike `api.clickguard.ai/v1/challenge` which accepts any key).
- `POST collect.oraami.com/v1/collect` exists (400 `invalid_collection` — the
  payload is the AES-encrypted `oraami.protection.capture.v1` envelope from
  the tracker; the format is checked before the sitekey).

**Net:** a real, registered ClickGUARD sitekey now in hand, with its platform
(Oraami) and endpoint surface mapped. The `api.clickguard.ai` widget challenge
remains the *loose* endpoint (any sitekey → token), while Oraami + session-init
+ email-check are the strict ones. The static `0.86 confirmed_bot` verdict
holds from our IP even with the real key — scoring still resolves server-side.

#### Deep-dive 5: the Oraami collect envelope (2026-12-02)

**Target:** `POST collect.oraami.com/v1/collect` — the sealed ingestion path.

**What the 670 KB tracker reveals (source analysis + live probes):**
- **Transport + endpoints mapped:** boot flow is
  `GET /v1/site-config?siteKey=` → first-party `GET app.clickguard.com/.well-known/oraami/session`
  (returns `{sessionId, token, sequence, intervalMs}`) → then collection via the
  session proxy / collector. All **origin-gated**: no `Origin: app.clickguard.com`
  → 403 `origin_rejected` (proven on both site-config and collect).
- **`_x()` is NOT encryption** — it's a deterministic **UUID v4**:
  `sha256(parts.join("\n"))` with version/variant bits set, hex-formatted.
  `gx = UUID("oraami.protection.subject.v1", …)`, `eo = "0aa1" + UUID("capture.v1", …)`.
- **Collect envelope (from code):** `{siteKey, sessionId, batchId, events,
  visitorContext:{accountId, visitorId, email, plan, …}, policyVersion, proof,
  nonce, context, id}` — `proof` matches `/^[A-Za-z0-9_-]{43}$/` (base64url-ish,
  32 bytes), `id = eo(...)`. Sessions cached under `localStorage["oraami:site-session:<sitekey>"]`.
- **Public API:** `window.Oraami = {ready, sessionId, status, flush(), track(name,opts),
  setContext(), resetIdentity(), stop(), discard()}` — exposed only when the
  script tag is part of the page DOM with `data-*` attrs (document.currentScript).

**Live verification:**
- `site-config` with real key + app origin → **200** with the real policy
  (`replayEnabled:true`, `networkIntelligenceEnabled:true`, …); any other origin
  → 403.
- `POST /v1/collect` → 400 `invalid_collection` for every malformed body tried
  (empty, siteKey-only, events-only, full-ish shape) — **strict schema**; also
  403 without the app origin. The `invalid_collection` is checked *before*
  sitekey validity, and the full envelope needs the tracker's exact encoding
  (session token + proof/nonce/id + encoded events), which we could not mint
  without the real app session handshake resolving.
- Tracker boot needs the real app context: `window.Oraami` never materialized on
  spoofed/app-origin pages without the full `av()` bootstrap wiring
  (data-* attrs parsed in-document + first-party session).

**Honest verdict on the envelope:** **sealed.** Origin-gated + strict schema +
session-token handshake + deterministic-UUID ids. Read = fully mapped (key,
endpoints, envelope, API). Tamper/mint = not achievable with public info — this
is the tightest gate in the whole ClickGUARD stack (and the opposite of the
loose `api.clickguard.ai/v1/challenge` token mint). The one asymmetry worth
carrying: the *widget* challenge path (PoW + tokens) is forgeable/mintable, but
the *real* scoring/collect path (Oraami) is properly origin-gated and
schema-validated — a good example of "gates on the public edge, secrets behind
auth" done mostly right.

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
  ClickGUARD got the *verification* right — the server re-hashes the submitted
  nonce and rejects bad proofs (`action:block`). If you ship a PoW, do this:
  the wasm is public, so the only thing protecting you is server-side re-check.
- **Line-item scoping** (DV `signals/*`): return publisher-scoped blocklists
  to the client (not fraud secrets) — even a leaked token leaks little.

**CHUCK / AVOID**
- **Client-minted identity** accepted without validation (ClickPatrol
  `visitor_id=cp_…`, ClickCease `Fp:''`) — forgeable in one request. Stop.
- **Decorative auth tokens** (DV `signals?token=…`) — if the token isn't
  checked, any "security" from it is theater.
- **Plaintext landing+click beacons** (ClickPatrol `?uid=&u=&visitor_id=` GCD)
  — readable and forgeable end to end.
- **Unvalidated sitekeys** (ClickGUARD `v1/challenge`) — the whole fingerprint
  + PoW machinery is pointless if the *sitekey* (the one credential that ties a
  request to a real customer) is never checked. A fake key got a signed token
  with a real verdict. Gate on sitekey *first*, then fingerprint.
- **PoW as a bot *detector*** (ClickGUARD) — PoW is a cost gate, not a signal.
  Our Node solver reproduces the wasm in ms; a real bot does the same. PoW only
  buys you ~2^(4·difficulty) hashes of friction.

**HARDEN (for our own stack)**
- Combine the three patterns that held: **server-issued identity + per-session
  nonce + key-gate the *decision*** (Adscore/DV/Lunio all do parts).
- If you must mint an id client-side, **sign it** (HMAC with server key) and
  **verify on every decision**, never accept an unsigned client id.
- Return **scoped, non-secret data** to the client (DV line-item blocklists:
  fine) and keep **real verdicts** server-side (nobody here exposes a usable
  verdict — and the ones that did, like TrafficGuard, we forged).
- If you ship a PoW, **verify it server-side by re-hashing** (ClickGUARD does
  this — the one genuinely-not-forgeable piece we found this round), but treat
  it as rate-limiting, not as bot detection.

## Scripts/artifacts

- `scripts/doubleverify-sweep.mjs`, `doubleverify-tamper.mjs`
- `scripts/clickpatrol-sweep.mjs`, `clickpatrol-tamper.mjs`
- `scripts/adscore-sweep.mjs`
- `scripts/cg-pow-solve.mjs` (standalone ClickGUARD PoW solver + verifier),
  `scripts/cg-challenge.mjs` (drives the v1/challenge flow end-to-end),
  `scripts/cg-token.mjs` (token mint + HMAC forgery check),
  `scripts/cg-proxy-score.sh` (score vs proxy-exit experiment; creds via args)
- `results/dv/` (sweep + tamper + 425KB measurements bundle)
- `results/clickpatrol/` (sweep)
- `results/adscore/` (98KB c.adsco bundle + control-page sweep)
- `results/clickguard/` (pow.wasm + wasm2wat disassembly, 31KB captured signals
  body, deobfuscated api.js, widget HTML)
- `results/clickguard/oraami/` (670 KB Oraami tracker — the real ClickGUARD
  advanced-tracking sensor; `cg-api-deobf-final.js` + rotated string table)
- `scripts/oraami-sweep.mjs`/`oraami-flush*.mjs` (Oraami boot + collect capture;
  run from the browser harness dir — creds via script tag attrs, none embedded)
- Lunio: recon-only this round (account/deployment-gated).

---

> **2026-12-05 Deep Static RE Addendum:** Follow-up full-bundle static unpacking and re-validation findings are documented in [DEEP_STATIC_RE_2026_12_05.md](DEEP_STATIC_RE_2026_12_05.md) and integrated into [README.md](README.md).
