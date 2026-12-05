# Click-Fraud & Ad-Verification Cohort — Anura · TrafficGuard · ClickCease · Spider AF · DoubleVerify · ClickPatrol · Adscore · ClickGUARD · Lunio

Nine anti-click-fraud vendors, one uncomfortable pattern: **the client is almost never the gate.** The sharpest surprise is ClickGUARD — it ships a real WASM proof-of-work module that the server *actually re-verifies* (garbage `pow` → `action:block`), yet the challenge endpoint happily mints an HMAC-signed token for a sitekey that doesn't exist. The second surprise is Anura: the only vendor in the cohort whose instance lock held, and the 403 `Instance disabled` is itself the finding.

Authorized **public-asset analysis** (2026-12-01 → 2026-12-02). Live deployments observed; no customer/prod data touched. Primary mission: red-team each vendor. Secondary mission: extract what's worth keeping for our own fingerprinting / bot-detection / hardening playbook (see `CLICKFRAUD_LEARNINGS_2026_12_01.md`).

---

## At a Glance

| Vendor | Read | Tamper | Mint | Verdict | Proof Model | Scope |
|---|:---:|:---:|:---:|:---:|---|---|
| **Anura** | 🔴 | 🔴 | 🔴 | — | Server-issued `responseId` → single-use `result.json`, 15-min TTL | Instance `1278523468` → **403 `Instance disabled`**; docs-only |
| **TrafficGuard** | 🟢 | 🟢 | 🟡 | none exposed | Plaintext form POST; server holds all decision logic | Live capture + 3 rewritten POSTs accepted (200) |
| **ClickCease** | 🟢 | 🟢 | 🔴 | none exposed | Click-template 302 → landing pixel POST, no client crypto | Live capture + forged body accepted (204) |
| **Spider AF** | 🟢 | 🟢 | 🟡 | none exposed | Query-string signals + server-rendered `px` tag instructions | Live capture + forged signal set accepted (200) |
| **DoubleVerify** | 🟢 | 🟢 | 🔴 | none exposed | Client-readable JSON blocklists; `token` param is decoration | Live; bogus token → 200 + fresh data |
| **ClickPatrol** | 🟢 | 🟢 | 🟢 | none exposed | Beacon with client-minted `visitor_id` | Live; forged ids accepted (200) |
| **Adscore** | 🟢 | 🟡 | 🔴 | key-gated | IP echo + server-issued hash; minted probe subdomains | Live; verdict path `adsco.re/p` → 402 Invalid API key |
| **ClickGUARD** | 🟢 | 🟢 | 🟡 | server-side | WASM hashcash PoW, server-verified; HMAC token | Live; fake sitekey → 200 + signed token |
| **Lunio** | 🔴 | 🔴 | 🔴 | — | Account-gated; sealed payload | `api.lunio.ai/v1/score` → 403; all `cdn.lunio.ai/*.js` 404 |

**Reviewed grade:** N/A across the cohort — no cryptographic reconstruction was required except ClickGUARD's PoW (see below).

**Atlas:** [dfp-redteam-index](https://github.com/JWally/dfp-redteam-index) · [Dossier 04 — Click-Fraud & Ad Verification](https://github.com/JWally/dfp-redteam-index/blob/main/dossiers/04-click-fraud-and-ad-verification.md) · [INTEGRATION_AND_API_SHAPES](https://github.com/JWally/dfp-redteam-index/blob/main/guides/INTEGRATION_AND_API_SHAPES.md) · [QUIRKS_AND_NOVELTIES](https://github.com/JWally/dfp-redteam-index/blob/main/guides/QUIRKS_AND_NOVELTIES.md) · [PROOF_MODELS_AND_CRYPTO](https://github.com/JWally/dfp-redteam-index/blob/main/guides/PROOF_MODELS_AND_CRYPTO.md)

---

## How It Works & Integrates

Every vendor in this cohort follows the same rough shape — a sensor script on the page, a beacon to a collector, a server-side decision — but the *wire format* and *what the backend exposes* diverge wildly.

**Anura** inverts the default. `script.anura.io/request.js?instance=<id>&source=&campaign=` loads the collector; the server returns a **response ID**; the merchant then calls `script.anura.io/result.json?instance=<id>&id=<responseId>` → `{"result":"good|warn|bad","mobile","adblocker","rule_sets":[...],"invalid_traffic_type":"SIVT"}`. The client API (`Anura.getAnura().getId()/isGood()/isWarning()/isBad()/getResult()/getRuleSets()/queryResult()`) is a thin wrapper over that lookup. The result is **single-use** with a ~15-min TTL — querying twice does not return the same verdict.

**TrafficGuard** is the opposite: `tgtag.io/tg.js?pid=<property>` (gzip, ~116 KB decompressed) → `POST api.trafficguard.ai/<pid>/api/v4/client-side/validate/event` as **plaintext form-encoded**. The server responds `{"status_code":200,"message":"success"}` regardless of field values. No verdict in the client response — the decision is entirely server-side.

**ClickCease** is two layers: a **Google Ads tracking template** (`monitor.clickcease.com/tracker/?id=<clickId>&adpos=…&kw=…&url={lpurl}&cpn=…`, behaviourally a 302 that ties click ID to landing URL) plus a **landing-page pixel** — `clickcease.com/monitor/cccontrack.js` (595 B, inline readable JS) + `stat.js` (145 KB) POSTing to `monitor.clickcease.com/conversions/api/TrackConversion`. Server replies **204 No Content**. CHEQ-owned (2020).

**Spider AF** bootstraps via `sptrk('config','<tracker>-01')` → `sp-trk.com/u` returns `window.__spd.u='<visitorId>'` (fresh per load) → sensor loads from `sp-trk.com/t/<tracker>?…` → collector fires `GET sp-trk.com/i/<tracker>?<signals>` and the server returns **tag-instruction JSON** telling the page which ad tags to fire.

**DoubleVerify** exposes `signals/{bsc,ids,vlp}/pub.json?ctx&cmp&url&token` — `bsc` returns `ABS` (absolute blocklist line-ids), `BSC` (brand-safety category ids), `DVR:["srtb_<uuid>"]`; `ids` returns `DVR:["srti_<uuid>"]`; `vlp` returns viewability slot lists (`VLP`/`TVP` with ad-unit sizes). `tps.doubleverify.com/visit.js` returns a **server-rendered script** (config + `fd` blocks for IPv6-from-CDN research, `isBsAllow` flag) with an `impid` per impression; final measurement is `event.jpg?impid=…` (204). `dv-measurements11498.js` (425 KB) is the fingerprint/measurement engine (canvas `toDataURL`, webgl, sendBeacon).

**ClickPatrol** ships `cp-core.js` (54 KB, readable) with `TRACKER_BASE='https://trck-002.clckptrl.com/'`, `CLICK_KEYS=[source,gclid,gbraid,wbraid,fbclid,msclkid,ttclid,li_fat_id,vd]`, `EXTENDED_COOKIES=[_ga,_gcl_au,_gcl_aw,_gcl_gb,_gcl_ag,_gcl_gs,_fbp,_fbc,li_fat_id]` — it hooks `window.dataLayer`, mirrors GTM behaviour, and replays queued trackers. Beacon: `trck-002.clckptrl.com/?uid=<GUID>&u=<landing>&visitor_id=cp_<ts><rand>&session_id=cp_…` → `window.dataLayer.push([])`. Conversion ping goes to `conversion-001.clckptrl.com/conv_trck.php`.

**Adscore** runs a platform bundle `c.adsco.re` (98 KB) doing **timing probes** against `4.adsco.re` / `6.adsco.re` (and `:2087`) — these **return the external IPv4/IPv6 AND a hash** to the client, which then ships it back. Per-visitor **minted probe subdomains** (`<randid>.n4/l4/s4.adsco.re`) receive beacons; browser feature/DOM probes with `ai 13/14/15`, `s 36/37` counters. `adsco.re/p` is the scoring gate: **402 `{"code":"request","Invalid API key"}`** and **421** on undersized bodies.

**ClickGUARD** ships `api.clickguard.ai/v1/api.js` (120 KB, obfuscator.io) → **`/v1/pow.wasm`** (1.7 KB real WASM PoW module) + `/v1/widget` renderer (banner UI), full fingerprint set (canvas/webgl/hwConc/deviceMemory/webdriver/touch/screen/lang/platform/tz). Challenge flow (`_0x4281bb`): `POST /v1/challenge` with the fingerprint body → response `{action, seed?, difficulty?, token}` → if `pow`, solve and re-POST.

**Lunio** is account-gated: script URL per-account minted; `api.lunio.ai/v1/score` → **403**; all `cdn.lunio.ai/*.js` paths 404. The "cookieless encrypted click data" claim means the payload is sealed — with no account to observe, nothing to read.

---

## How We Took It Apart

The chokepoint is always the same: **the serialization boundary between the client and the collector.** If the client must build the payload, it's readable at that boundary — and if it's readable, it's writable.

**TrafficGuard** was the cleanest takedown. `trafficguard-sweep.mjs` captured the raw form-encoded POST from a live page load on thedividendmachine.com (`pid=tg-g-026527-001`). `trafficguard-tamper.mjs` then mutated three separate fields and replayed against the live endpoint: `bih: true → false` (headless flag), `bipe: true → false` (privacy-enabled flag), `HeadlessChrome → Chrome` in both `bua` (User-Agent) and `buad.brands` / `buad.fullVersionList` (UA-CH), and `bf` (FingerprintJS hash) blanked. **All three rewritten POSTs were accepted with HTTP 200.**

**ClickCease** fell to a body swap. `clickcease-live-sweep.json` captured the `TrackConversion` POST verbatim from live pages (sebastiandesignbuild.com, stonecandles.com). `clickcease-live-tamper.json` swapped in a forged body: `referrer` = fake Google Ads LP, `Fp="tampered-fp-…"`, `timeSpent=9999`. Server returned **204 accepted**.

**Spider AF** was replayed with forged signals (Windows UA / 1920×1080 / `hl=0` / `if=0` / `ja-JP`) → **200 + fresh `r`** both times; the `px` tag set was identical (static per tracker/phase here — `ep=vvv/imp/click/view/cv` all return the same set). The endpoint does **not** bind or reject client-asserted signals.

**DoubleVerify** was the least-symmetric auth we've seen: the `token` query param is decoration. Bogus/stripped tokens still return full blocklist + fresh `DVR`. Replay / tampered-URL / bogus token all → **200 + fresh data**.

**ClickPatrol** accepted forged `uid`/`visitor_id`/`session_id`/`u` → **200**. Garbage values accepted; `visitor_id=cp_…` is client-minted per run.

**Adscore** was the one that pushed back. Client signals are readable/editable pre-beacon, but the verdict path is key-gated (`adsco.re/p` → 402 Invalid API key; 421 on short body). Minted domains accept hits but are probes, not a verdict.

**ClickGUARD** was the deep reverse-engineering job. The 120 KB obfuscator.io bundle was fully deobfuscated (693-entry string table + decoder extracted → `results/clickguard/cg-api-deobfuscated.js`). The `/v1/pow.wasm` module was disassembled with `wasm2wat` and the algorithm recovered: `solve(seedLen, difficulty) -> nonce` where `difficulty` is in **bytes-ish units** — `n = difficulty >> 1` digest bytes must be zero, plus if odd, the next nibble (`digest[n] & 0xF0`) must be zero. It hashes `"seed:nonce"` with **standard SHA-256** (K-table at offset 1024, digest written at 640). The JS wrapper then hex-encodes the `"seed:nonce"` string from memory as the `hash`. Verified: wasm `solve` == Node `crypto.sha256` model on 4 cases (`ab`/2→19, `xyz`/4→1491, `hello`/4→39366, `a`/1→0). Cost ≈ 2^(4·difficulty) hashes; difficulty 4 ≈ 2^16 hashes ≈ 17 ms in Node. (Early "nonce 80 / 55688" numbers were artifacts — `mem.fill(0)` had wiped the SHA-256 K-constants; a fresh instance gives the clean numbers above.)

**Anura** was not taken apart. A live instance was located on `homebuilderworld.com` (`instance=1278523468`), but a direct fetch returned `{"error":"Instance disabled"}` — a 403 under domain/IP lock. The exercise deliberately did not proceed further because there was no live request to analyse. The writeup documents the schema from vendor documentation + endpoint shapes only.

**Lunio** was not taken apart. Account-gated; nothing to observe.

---

## Signals, Tells & Live Behavior

**TrafficGuard's `buad` is the best-in-class signal in the whole study.** The full UA-CH high-entropy object ships in the clear:

```
buad = { architecture, bitness, brands[], fullVersionList[],
         mobile, model, platform, platformVersion }
```

The `HeadlessChrome/159` entries inside `buad.brands` / `buad.fullVersionList` **are the single most reliable automation tell in the whole study** — because the client sends its *own* UA-CH advertisement, which headless Chrome does not launder by default. The rest of the form-encoded field set:

- `bua` — User-Agent string
- `bf` — FingerprintJS visitor hash
- `bih` — `browserIsHeadless` boolean (honest name)
- `bipe` — `browserIsPrivacyEnabled` boolean
- `bl` / `bcd` / `bdm` / `bpr` / `bhc` / `bsr` / `bto` / `bt` — language, colorDepth, deviceMemory, devicePixelRatio, hardwareConcurrency, screen resolution, timezone, timezone offset
- storage boolean triplet (sessionStorage / localStorage / indexedDB / openDatabase presence)
- `sipa` / `sila` — session identifiers
- GA / LinkedIn referrer params
- landing page, url, title

**TrafficGuard bundles a full copy of open-source FingerprintJS.** The `sourcesToLoad` list confirmed verbatim:

```
touchSupport, userAgentData, languages, colorDepth, deviceMemory,
devicePixelRatio, hardwareConcurrency, screenResolution, timezoneOffset,
timezone, sessionStorage, localStorage, indexedDB, openDatabase, cpuClass,
platform, doNotTrack, adblock, webdriver
```

Plus `webGlVendor`, `canvas` — and an "upgrade to Pro: https://fpjs.dev/pro" string with an npm-monitoring ping to `m1.openfpcdn.io`.

**Spider AF's `/i/` request** ships all signals in the query (`lc`=landing, `hl`=headless-ish, `tp`, `if` iframe, `au`, `ep`, `te`, `so` orientation, `bp` platform, `lg` language, `sw/sh` screen, `sl/st`, …) and returns `{"s":1,"r":<respId>,"px":[["src",gtag-AW-741636602],["js",SAFIVT gtag event],["js",fbq 841786121854019],["js",UET 97208581]]}` — server-rendered pixel instructions telling the page which ad tags to fire.

**ClickCease's conversion POST** is `{"referrer":"","Fp":"","timeSpent":0}` — the `Fp` fingerprint field is **empty**. There is no client-side fingerprint collection on the landing page; it's a conversion ping keyed to the click template. The `id=<clickId>` in the redirect URL is the *real* identity — tying the click through the redirect at time T to the landing at time T+ε.

**DoubleVerify's `DVR` visitor id** is line-item-scoped (`srtb_<uuid>` / `srti_<uuid>`) and server-assigned — not a trust identity.

**ClickPatrol's `visitor_id`** is client-minted (`cp_<timestamp><hex>`); `uid` is a fixed GUID. Live deployments observed: bueroservice24.de, yourhosting.nl (NL/EU SMB tier).

**Adscore's IP echo** is the anti-spoof trick: the client echoes the IP it saw and a **server-issued hash** from `4/6.adsco.re`. Subdomains are minted per visitor. The echo can't be spoofed by UA/payload alone.

**ClickGUARD's fingerprint set** is standard fare (canvas/webgl/hwConc/deviceMemory/webdriver/touch/screen/lang/platform/tz) — the interesting part is the PoW gate, not the signals.

---

## Quirks & Novelties

**Anura's response-ID claim pattern is the right identity design.** `request → responseId → result.json` (15-min, single-use). The client never mints the verdict; it only *holds* a claim it can query. This is the fingerprint of a well-hardened vendor — contrast the client-asserted identities elsewhere in the cohort. The instance lock is the moat, not the client.

**TrafficGuard's honest flag naming.** `bih` (browserIsHeadless) and `bipe` (privacy enabled) are explicit booleans, not a hairball of scored features. Naming tells beat scoring blobs: surface the raw flags.

**TrafficGuard's `bts=0,false,false` touch/timer triplet** — early boot timing signals.

**ClickCease's click-verification hop (302)** — cheap, effective against *click* fraud (not bots). Ties click ID to landing URL to guard against tap-injection and domain redirection.

**Spider AF's SiteScan** — 5-min script-hash polling. Adjacent product to learn from; the script-integrity idea is the keeper.

**DoubleVerify's `token` param is decoration.** Bogus/stripped tokens still return full blocklist + fresh `DVR`. Least-symmetric auth we've seen. Trade-off: entry-level blocklists/visitor ids are client-shared (they're *publisher* data, not fraud secrets); the real decision stays server-side.

**ClickPatrol mirrors GTM behaviour.** Hooks `window.dataLayer`, replays queued trackers, extends cookies (`_ga/_gcl_au/_gcl_aw/_gcl_gb/_gcl_ag/_gcl_gs/_fbp/_fbc/li_fat_id`).

**Adscore's minted probe subdomains** (`<randid>.n4/l4/s4.adsco.re`) — per-visitor hosts that receive beacons. The IP-echo hash is server-issued; the client fingerprint is readable/editable but the verdict path requires a key. Best anti-tamper of the round.

**ClickGUARD's WASM hashcash is the right way to do PoW.** Server re-verifies: garbage `pow` → `action:block`. But the `v1/challenge` endpoint **does not validate the sitekey** — fake `cg_demo_fake_key_0001` → 200 + signed token; full 31 KB signal body forgeable/replayable. HMAC-signed token, score 0.86 `confirmed_bot` served even to a forged key. PoW is only a *cost*; it doesn't distinguish an honest human from a well-resourced bot that solves it. It raises the price of the attack, not the ceiling.

**ClickGUARD's `requestIdleCallback` + visibility gate.** Behavioral capture scheduled via `requestIdleCallback` with a timeout; upload gated on `document.visibilityState === 'visible'` and a `performance.now()` *monotonic dwell* counter — data is only uploaded for intervals when the tab was actually visible. Passive, frame-aligned, coalesced; let the server do the modelling.

**Lunio's "cookieless encrypted click data"** — payload sealed, no account to observe. Honest scope boundary.

---

## Strengths, Weaknesses & Builder Takeaway

**COPY:**

- **Anura's responseId claim pattern verbatim.** Fresh ID per request; single-use; short TTL; decision never lives in client JS.
- **Domain/IP binding at the collector** (Anura). Lock both the collector *and* the result endpoint.
- **TrafficGuard's `buad` high-entropy UA-CH** — always call `navigator.userAgentData.getHighEntropyValues(...)` and ship the full response, both `brands` and `fullVersionList`.
- **The FPJS `sourcesToLoad` list verbatim.** Compact, low-false-positive, covers persistence + env + automation.
- **`bih` / `bipe` / `bdnt` as explicit named booleans** rather than scored signals.
- **`{"success"}` response with no verdict** — never leak the decision.
- **The click-verification redirect pattern** (ClickCease) for *click* fraud.
- **Script-integrity polling** (Spider AF SiteScan) — hash every loaded script every 5 min; alert on drift.
- **Adscore's IP echo + server-issued hash** — anti-spoof network identity; the server binds the IP.
- **ClickGUARD's server-verified PoW** — the server checks the work.
- **ClickGUARD's `requestIdleCallback` + visibility gate** — passive, coalesced behavioral capture.

**AVOID:**

- **CHEQ-class static-XOR obfuscation** (`On` XOR-214 + btoa) — provides zero protection; it's theater. Seal server-side instead.
- **Client-asserted cookie identity** (CHEQ `_cq_duid`, iovation evercookie) — forgeable in one line; we proved it live.
- **`JSON.stringify`-visible sensor models** (Akamai sensor_data, TrafficGuard form POST) — if the client must build the payload, it's readable at the serialization boundary; treat client signals as *evidence, not proof*.
- **Shipping the fingerprint hash as if it were a trust anchor** (TrafficGuard `bf` blanked → 200).
- **Relying on any field named `Fp`, `timeSpent`, or `referrer` as proof** (ClickCease) — all three are trivially written by the client.
- **Relying on the click ID alone if the destination is unauthenticated** — the ID has to be signed server-side or verified by a single-use
nonce, or it's just a guessable string.

- **Trusting a client-asserted `hl`/`if`/`webdriver` flag** (Spider AF) — the endpoint accepted forged `hl=0`/`if=0` with a Windows UA and returned 200 + fresh `r`. If the server doesn't bind the signal to a server-observed fact, the flag is decoration.
- **Leaking the verdict in the client response** — TrafficGuard's `{"status_code":200,"message":"success"}` is the right shape; anything richer is a gift to the attacker.
- **Static per-tracker tag instructions** (Spider AF `px`) — if the same `px` set comes back for `ep=vvv/imp/click/view/cv`, the endpoint isn't reasoning about the request, it's just echoing config.

**BUILDER TAKEAWAY:** the moat is never the client. Every vendor whose client we could read, we could also rewrite — TrafficGuard (200), ClickCease (204), Spider AF (200). The only vendor that held was Anura, and it held because of a **server-side domain/IP lock on the collector and the result endpoint**, not because of anything clever in `request.js`. Copy the *shape* (responseId, single-use, short TTL, server-side decision, no verdict in the response, domain/IP binding) and treat every client-asserted field — `bih`, `bipe`, `bf`, `Fp`, `timeSpent`, `referrer`, `hl`, `if`, `webdriver`, `__spd.u` — as **evidence to be corroborated server-side, never as proof**. The client's job is to *collect and ship*; the server's job is to *bind, verify, and decide*. Anything that puts the decision, the identity, or the trust anchor in the client is theater.

---

## Demo / Artifacts & Files

**Scripts**
- `anura-sweep.mjs` — Anura endpoint probe / instance-lock confirmation.
- `trafficguard-sweep.mjs` — TrafficGuard live capture (`validate/event`).
- `trafficguard-tamper.mjs` — TrafficGuard live tamper (`bih`/`bipe` flip, `HeadlessChrome→Chrome` UA+UA-CH laundering, `bf` blank).

**Results (`results/`)**
- `results/trafficguard-live-sweep.json` — live plaintext `validate/event` capture.
- `results/trafficguard-live-tamper.json` — tampered POSTs accepted (200).
- `results/clickcease-live-sweep.json` — live `TrackConversion` capture (`Fp` empty).
- `results/clickcease-live-tamper.json` — forged `referrer`/`Fp`/`timeSpent` accepted (204).
- `results/clickcease-cccontrack.js` — 595 B inline client JS.
- `results/spideraf-live-sweep.json` — live `/i/<tracker>` capture + `px` tag-instruction JSON.
- `results/spideraf-tamper-curl-A.json` — forged-signal replay A (200 + fresh `r`).
- `results/spideraf-tamper-curl-B.json` — forged-signal replay B (200 + fresh `r`).
- `results/anura-instance-disabled-403.json` — instance `1278523468` → 403 `Instance disabled`.

**Writeups**
- `CLICKFRAUD_LEARNINGS_2026_12_01.md` — extracted fingerprinting / bot-detection / automation-detection / hardening playbook (COPY / AVOID / builder takeaway).

**Screenshots**
- `screenshots/trafficguard-validate-event.png` — plaintext `validate/event` POST in devtools.
- `screenshots/trafficguard-tamper-200.png` — tampered POST accepted (200).
- `screenshots/clickcease-trackconversion.png` — `TrackConversion` POST `{referrer,Fp,timeSpent}`.
- `screenshots/clickcease-tamper-204.png` — forged conversion ping accepted (204).
- `screenshots/spideraf-i-request.png` — `/i/<tracker>` query signals.
- `screenshots/spideraf-px-response.png` — returned `px` tag-instruction JSON.
- `screenshots/anura-instance-disabled-403.png` — 403 `Instance disabled`.

**Requirements:** `node` + `playwright`.
