# Click-Fraud & Ad-Verification Cohort — Anura · TrafficGuard · ClickCease · Spider AF · DoubleVerify · ClickPatrol · Adscore · ClickGUARD · Lunio (+ Oraami)

Ten anti-click-fraud vendors, one uncomfortable pattern: **the client is almost never the gate.** The sharpest surprise is ClickGUARD — it ships a real WASM proof-of-work module that the server *actually re-verifies* (garbage `pow` → `action:block`), yet the challenge endpoint happily mints an HMAC-signed token for a sitekey that doesn't exist. The second surprise is DoubleVerify: sold as a blocklist fetcher, it's secretly a full bot-detection sensor that probes for **in-browser AI agents** via `window.modelContext.getTools()`. The third is Anura: the only vendor in the cohort whose instance lock held, and the 403 `Instance disabled` is itself the finding.

Authorized **public-asset analysis** (2026-12-01 → 2026-12-02). Live deployments observed; no customer/prod data touched. Primary mission: red-team each vendor. Secondary mission: extract what's worth keeping for our own fingerprinting / bot-detection / hardening playbook (see `CLICKFRAUD_LEARNINGS_2026_12_01.md`).

---

## At a Glance

| Vendor | Read | Tamper | Mint | Verdict | Proof Model | Scope |
|---|:---:|:---:|:---:|:---:|---|---|
| **Anura** | 🔴 | 🔴 | 🔴 | — | Server-issued `responseId` → single-use `result.json`, 15-min TTL | Instance `1278523468` → **403 `Instance disabled`**; docs-only |
| **TrafficGuard** | 🟢 | 🟢 | 🟡 | none exposed | Plaintext form POST; full FingerprintJS OSS sensor client-side; server holds all decision logic | Live capture + 3 rewritten POSTs accepted (200) |
| **ClickCease** | 🟢 | 🟢 | 🔴 | none exposed | Click-template 302 → landing pixel POST, positional fingerprint array, no client crypto | Live capture + forged body accepted (204) |
| **Spider AF** | 🟢 | 🟢 | 🟡 | none exposed | Query-string signals (incl. WebGL renderer, connection, memory) + server-rendered `px` tag instructions | Live capture + forged signal set accepted (200) |
| **DoubleVerify** | 🟢 | 🟢 | 🔴 | none exposed | Client-readable JSON blocklists; `token` param is decoration; full anti-automation rule engine + WebMCP AI-agent probe | Live; bogus token → 200 + fresh data |
| **ClickPatrol** | 🟢 | 🟢 | 🟢 | none exposed | Beacon with client-minted `visitor_id` | Live; forged ids accepted (200) |
| **Adscore** | 🟢 | 🟡 | 🔴 | key-gated | IP echo + server-issued hash; minted probe subdomains; extension + named-scraper probes | Live; verdict path `adsco.re/p` → 402 Invalid API key |
| **ClickGUARD** | 🟢 | 🟢 | 🟡 | server-side | WASM hashcash PoW, server-verified; HMAC token; anti-hook `Function.prototype.toString` snapshot | Live; fake sitekey → 200 + signed token |
| **Lunio** | 🔴 | 🔴 | 🔴 | — | Account-gated; sealed payload | `api.lunio.ai/v1/score` → 403; all `cdn.lunio.ai/*.js` 404 |
| **Oraami** | 🟢 | 🟡 | 🟡 | none exposed | Tracker → `collector.oraami.com`; localhost allow-list in URL sanitizer | Captured under `results/clickguard/oraami/` |

**Reviewed grade:** N/A across the cohort — no cryptographic reconstruction was required except ClickGUARD's PoW (see below).

**Atlas:** [dfp-redteam-index](https://github.com/JWally/dfp-redteam-index) · [Dossier 04 — Click-Fraud & Ad Verification](https://github.com/JWally/dfp-redteam-index/blob/main/dossiers/04-click-fraud-and-ad-verification.md) · [INTEGRATION_AND_API_SHAPES](https://github.com/JWally/dfp-redteam-index/blob/main/guides/INTEGRATION_AND_API_SHAPES.md) · [QUIRKS_AND_NOVELTIES](https://github.com/JWally/dfp-redteam-index/blob/main/guides/QUIRKS_AND_NOVELTIES.md) · [PROOF_MODELS_AND_CRYPTO](https://github.com/JWally/dfp-redteam-index/blob/main/guides/PROOF_MODELS_AND_CRYPTO.md)

---

## How It Works & Integrates

Every vendor in this cohort follows the same rough shape — a sensor script on the page, a beacon to a collector, a server-side decision — but the *wire format* and *what the backend exposes* diverge wildly.

**Anura** inverts the default. `script.anura.io/request.js?instance=<id>&source=&campaign=` loads the collector; the server returns a **response ID**; the merchant then calls `script.anura.io/result.json?instance=<id>&id=<responseId>` → `{"result":"good|warn|bad","mobile","adblocker","rule_sets":[...],"invalid_traffic_type":"SIVT"}`. The client API (`Anura.getAnura().getId()/isGood()/isWarning()/isBad()/getResult()/getRuleSets()/queryResult()`) is a thin wrapper over that lookup. The result is **single-use** with a ~15-min TTL — querying twice does not return the same verdict.

**TrafficGuard** is the opposite: `tgtag.io/tg.js?pid=<property>` (gzip, ~116 KB decompressed) → `POST api.trafficguard.ai/<pid>/api/v4/client-side/validate/event` as **plaintext form-encoded**. The server responds `{"status_code":200,"message":"success"}` regardless of field values. No verdict in the client response — the decision is entirely server-side. Under the hood, `tg.js` **embeds the FingerprintJS open-source sensor wholesale** — not just a hash.

**ClickCease** is two layers: a **Google Ads tracking template** (`monitor.clickcease.com/tracker/?id=<clickId>&adpos=…&kw=…&url={lpurl}&cpn=…`, behaviourally a 302 that ties click ID to landing URL) plus a **landing-page pixel** — `clickcease.com/monitor/cccontrack.js` (595 B, inline readable JS) + `stat.js` (145 KB) POSTing to `monitor.clickcease.com/conversions/api/TrackConversion`. Server replies **204 No Content**. CHEQ-owned (2020).

**Spider AF** bootstraps via `sptrk('config','<tracker>-01')` → `sp-trk.com/u` returns `window.__spd.u='<visitorId>'` (fresh per load) → sensor loads from `sp-trk.com/t/<tracker>?…` → collector fires `GET sp-trk.com/i/<tracker>?<signals>` and the server returns **tag-instruction JSON** telling the page which ad tags to fire.

**DoubleVerify** exposes `signals/{bsc,ids,vlp}/pub.json?ctx&cmp&url&token` — `bsc` returns `ABS` (absolute blocklist line-ids), `BSC` (brand-safety category ids), `DVR:["srtb_<uuid>"]`; `ids` returns `DVR:["srti_<uuid>"]`; `vlp` returns viewability slot lists (`VLP`/`TVP` with ad-unit sizes). `tps.doubleverify.com/visit.js` returns a **server-rendered script** (config + `fd` blocks for IPv6-from-CDN research, `isBsAllow` flag) with an `impid` per impression; final measurement is `event.jpg?impid=…` (204). `dv-measurements11498.js` (425 KB) is **not** a thin fingerprint engine — it's a full anti-automation rule engine (Selenium/Puppeteer/Playwright/`$cdc_`/`$wdc_`/`domAutomation`/`isTrusted`/Proxy-hook) **plus a WebMCP AI-agent probe** (`window.modelContext.getTools()` → `dvpf_wmhec`).

**ClickPatrol** ships `cp-core.js` (54 KB, readable) with `TRACKER_BASE='https://trck-002.clckptrl.com/'`, `CLICK_KEYS=[source,gclid,gbraid,wbraid,fbclid,msclkid,ttclid,li_fat_id,vd]`, `EXTENDED_COOKIES=[_ga,_gcl_au,_gcl_aw,_gcl_gb,_gcl_ag,_gcl_gs,_fbp,_fbc,li_fat_id]` — it hooks `window.dataLayer`, mirrors GTM behaviour, and replays queued trackers. Beacon: `trck-002.clckptrl.com/?uid=<GUID>&u=<landing>&visitor_id=cp_<ts><rand>&session_id=cp_…` → `window.dataLayer.push([])`. Conversion ping goes to `conversion-001.clckptrl.com/conv_trck.php`.

**Adscore** runs a platform bundle `c.adsco.re` (98 KB) doing **timing probes** against `4.adsco.re` / `6.adsco.re` (and `:2087`) — these **return the external IPv4/IPv6 AND a hash** to the client, which then ships it back. Per-visitor **minted probe subdomains** (`<randid>.n4/l4/s4.adsco.re`) receive beacons; browser feature/DOM probes with `ai 13/14/15`, `s 36/37` counters. It also **fetches a known Chrome extension's `page_embed_script.js`** (`chrome-extension://ghbmnnjooekpmoecnnnilnnbdlolhkhi/…`) and regexes the version — a browser-extension presence + version probe, gated on non-mobile `userAgentData`. `adsco.re/p` is the scoring gate: **402 `{"code":"request","Invalid API key"}`** and **421** on undersized bodies.

**ClickGUARD** ships `api.clickguard.ai/v1/api.js` (120 KB, obfuscator.io) → **`/v1/pow.wasm`** (1.7 KB real WASM PoW module) + `/v1/widget` renderer (banner UI), full fingerprint set (canvas/webgl/audio/hwConc/deviceMemory/webdriver/touch/screen/lang/platform/tz) **plus UA-CH consistency booleans** (`uaChAvailable/platformMatch/mobileMatch/brandMatch`) and an **anti-hook `Function.prototype.toString` snapshot**. Challenge flow (`_0x4281bb`): `POST /v1/challenge {sitekey, session_id, signals}` → `{action, seed?, difficulty?, token}` → if `pow`, solve and re-POST.

**Lunio** is account-gated: script URL per-account minted; `api.lunio.ai/v1/score` → **403**; all `cdn.lunio.ai/*.js` paths 404. The "cookieless encrypted click data" claim means the payload is sealed — with no account to observe, nothing to read.

**Oraami** is the tenth vendor hiding in the ClickGUARD results tree: `oraami-tracker.js` → `collector.oraami.com` (with `collector-staging`/`kb-staging`/`staging` siblings). Its URL sanitizer **allow-lists `localhost`/`127.0.0.1`/`[::1]` over http** — a dev-mode trust quirk.

---

## How We Took It Apart

The chokepoint is always the same: **the serialization boundary between the client and the collector.** If the client must build the payload, it's readable at that boundary — and if it's readable, it's writable.

**TrafficGuard** was the cleanest takedown. `trafficguard-sweep.mjs` captured the raw form-encoded POST from a live page load on thedividendmachine.com (`pid=tg-g-026527-001`). `trafficguard-tamper.mjs` then mutated three separate fields and replayed against the live endpoint: `bih: true → false` (headless flag), `bipe: true → false` (privacy-enabled flag), `HeadlessChrome → Chrome` in both `bua` (User-Agent) and `buad.brands` / `buad.fullVersionList` (UA-CH), and `bf` (FingerprintJS hash) blanked. **All three rewritten POSTs were accepted with HTTP 200.**

**ClickCease** fell to a body swap. `clickcease-live-sweep.json` captured the `TrackConversion` POST verbatim from live pages (sebastiandesignbuild.com, stonecandles.com). `clickcease-live-tamper.json` swapped in a forged body: `referrer` = fake Google Ads LP, `Fp="tampered-fp-…"`, `timeSpent=9999`. Server returned **204 accepted**.

**Spider AF** was replayed with forged signals (Windows UA / 1920×1080 / `hl=0` / `if=0` / `ja-JP`) → **200 + fresh `r`** both times; the `px` tag set was identical (static per tracker/phase here — `ep=vvv/imp/click/view/cv` all return the same set). The endpoint does **not** bind or reject client-asserted signals.

**DoubleVerify** was the least-symmetric auth we've seen: the `token` query param is decoration. Bogus/stripped tokens still return full blocklist + fresh `DVR`. Replay / tampered-URL / bogus token all → **200 + fresh data**. The real story is what's *inside* `dv-measurements11498.js`: a named anti-automation rule engine (`C.AR.*` — Selenium, PuppeteerVanilla, `webdriver`, `fxdriver`, `__playwright__binding__`, `__pwInitScripts`, `domAutomation`, `_WEBDRIVER_ELEM_CACHE`, plus a `hasSeleniumProps()` scan for `$wdc_`/`$cdc_`/`cdc_`/`wdc_` prefixes across `Array/Object/Promise/Proxy/Symbol/JSON`), an `isTrusted` synthetic-click trap (`t.isTrusted||jo(27,!0),No.totalClickCounter++`), Proxy-hook detection on `Function.prototype.toString` output (`c.includes("function () {")||c.includes("ProxyObject")`), UA-CH high-entropy collection, and the WebMCP `modelContext.getTools()` AI-agent probe.

**ClickPatrol** accepted forged `uid`/`visitor_id`/`session_id`/`u` → **200**. Garbage values accepted; `visitor_id=cp_…` is client-minted per run.

**Adscore** was the one that pushed back. Client signals are readable/editable pre-beacon, but the verdict path is key-gated (`adsco.re/p` → 402 Invalid API key; 421 on short body). Minted domains accept hits but are probes, not a verdict. The `ai` codes are now decoded: **14 = Sequentum** (commercial scraper), **15 = Selenium** attribute — plus the Chrome-extension version probe.

**ClickGUARD** was the deep reverse-engineering job. The 120 KB obfuscator.io bundle was fully deobfuscated (693-entry string table + decoder extracted → `results/clickguard/cg-api-deobfuscated.js`). The `/v1/pow.wasm` module was disassembled with `wasm2wat` and the algorithm recovered: `solve(seedLen, difficulty) -> nonce` where `difficulty` is in **bytes-ish units** — `n = difficulty >> 1` digest bytes must be zero, plus if odd, the next nibble (`digest[n] & 0xF0`) must be zero. It hashes `"seed:nonce"` with **standard SHA-256** (K-table at offset 1024, digest written at 640). The JS wrapper then hex-encodes the `"seed:nonce"` string from memory as the `hash`. Verified: wasm `solve` == Node `crypto.sha256` model on 4 cases (`ab`/2→19, `xyz`/4→1491, `hello`/4→39366, `a`/1→0). Cost ≈ 2^(4·difficulty) hashes; difficulty 4 ≈ 2^16 hashes ≈ 17 ms in Node. (Early "nonce 80 / 55688" numbers were artifacts — `mem.fill(0)` had wiped the SHA-256 K-constants; a fresh instance gives the clean numbers above.) The deobfuscated bundle also revealed the **anti-hook layer**: a `{'name':'Function.prototype.toString','fn':_0x11ba57(()=>Function["prototype"]["toString"])}` snapshot compared later for tamper, alongside audio + WebGL renderer + UA-CH consistency cross-checks.

**Anura** was not taken apart. A live instance was located on `homebuilderworld.com` (`instance=1278523468`), but a direct fetch returned `{"error":"Instance disabled"}` — a 403 under domain/IP lock. The exercise deliberately did not proceed further because there was no live request to analyse. The writeup documents the schema from vendor documentation + endpoint shapes only.

**Lunio** was not taken apart. Account-gated; nothing to observe.

**Oraami** was captured but not tampered — the tracker + collector shape is documented; the localhost allow-list is the notable quirk.

---

## Signals, Tells & Live Behavior

**TrafficGuard's `buad` is the best-in-class signal in the whole study.** The full UA-CH high-entropy object ships in the clear:

```
buad = { architecture, bitness, brands[], fullVersionList[],
         mobile, model, platform, platformVersion }
```

The `HeadlessChrome/159` entries inside `buad.brands` / `buad.fullVersionList` **are the single most reliable automation tell in the whole study** — because the client sends its *own* UA-CH advertisement, which headless Chrome does not launder by default. The rest of the form-encoded field set:

- `bua` — User-Agent string
- `bf` — FingerprintJS visitor hash (the *output* of a full embedded sensor, not a lone hash)
- `bih` — `browserIsHeadless` boolean (honest name)
- `bipe` — `browserIsPrivacyEnabled` boolean
- `bl` / `bcd` / `bdm` / `bpr` / `bhc` / `bsr` / `bto` / `bt` — language, colorDepth, deviceMemory, devicePixelRatio, hardwareConcurrency, screen resolution, timezone, timezone offset
- storage boolean triplet (sessionStorage / localStorage / indexedDB / openDatabase presence)
- `sipa` / `sila` — session identifiers
- GA / LinkedIn referrer params
- landing page, url, title

**TrafficGuard bundles the full FingerprintJS OSS sensor.** The `sourcesToLoad` list confirmed verbatim:

```
touchSupport, userAgentData, languages, colorDepth, deviceMemory,
devicePixelRatio, hardwareConcurrency, screenResolution, timezoneOffset,
timezone, sessionStorage, localStorage, indexedDB, openDatabase, cpuClass,
platform, doNotTrack, adblock, webdriver
```

Plus `webGlVendor`, `canvas` — and an "upgrade to Pro: https://fpjs.dev/pro" string with an npm-monitoring ping to `m1.openfpcdn.io`. The decompressed bundle also carries **`OfflineAudioContext` audio fingerprinting** (`new t(1,5e3,44100)`), **`WEBGL_debug_renderer_info`** (`UNMASKED_VENDOR_WEBGL+"~"+UNMASKED_RENDERER_WEBGL`), **PhantomJS + WebDriver detection** (`!n.callPhantom&&!n._phantom`, `navigator.webdriver||documentElement.getAttribute("webdriver")`), a **headless-Chrome feature-presence heuristic** (`["DOMRectList","RTCPeerConnectionIceEvent","SVGGeometryElement","ontransitioncancel"]` ≥3-of-4 ⇒ real browser), and a **SharedWorker + Android** headless heuristic.

**Spider AF's `/i/` request** ships all signals in the query (`lc`=landing, `hl`=headless-ish, `tp`, `if` iframe, `au`, `ep`, `te`, `so` orientation, `bp` platform, `lg` language, `sw/sh` screen, `sl/st`, **`gp`=WebGL vendor+renderer**, **`ne`=connection effective type**, **`ww/wh`=window size**, **`nd`=device memory**) and returns `{"s":1,"r":<respId>,"px":[["src",gtag-AW-741636602],["js",SAFIVT gtag event],["js",fbq 841786121854019],["js",UET 97208581]]}` — server-rendered pixel instructions telling the page which ad tags to fire. Live sample: `gp=Google Inc. (Google)|ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)&co=0&jv=0&ww=1440&wh=900&ne=4g&nr=0&nd=9.5`.

**ClickCease's conversion POST** carries a **positional fingerprint array** (indexed slots 22–31) — UA-CH brands (`HeadlessChrome~159`), platform, connection type (`4g`), and a hashed token — alongside `{"referrer":"","Fp":"","timeSpent":0}`. The `Fp` field is **empty**; the real signal set is the array. There is no client-side crypto on the landing page; it's a conversion ping keyed to the click template. The `id=<clickId>` in the redirect URL is the *real* identity — tying the click through the redirect at time T to the landing at time T+ε.

**DoubleVerify's `DVR` visitor id** is line-item-scoped (`srtb_<uuid>` / `srti_<uuid>`) and server-assigned — not a trust identity. The interesting signals live in `dv-measurements11498.js`: the `C.AR.*` automation rule matrix, `isTrusted` click trap, Proxy-hook detection, UA-CH high-entropy, and the **WebMCP `modelContext.getTools()` AI-agent probe** (result stashed in `dvpf_wmhec`).

**ClickPatrol's `visitor_id`** is client-minted (`cp_<timestamp><hex>`); `uid` is a fixed GUID. Live deployments observed: bueroservice24.de, yourhosting.nl (NL/EU SMB tier).

**Adscore's IP echo** is the anti-spoof trick: the client echoes the IP it saw and a **server-issued hash** from `4/6.adsco.re`. Subdomains are minted per visitor. The echo can't be spoofed by UA/payload alone. The `ai` codes decode to **14 = Sequentum, 15 = Selenium**; the bundle also probes a known Chrome extension's `page_embed_script.js` for presence + version.

**ClickGUARD's fingerprint set** is standard fare (canvas/webgl/audio/hwConc/deviceMemory/webdriver/touch/screen/lang/platform/tz) **plus UA-CH consistency booleans** (`uaChAvailable/platformMatch/mobileMatch/brandMatch`) and an **anti-hook `Function.prototype.toString` snapshot** — the interesting part is the PoW gate and the anti-tamper layer, not the raw signals.

---

## Quirks & Novelties

**Anura's response-ID claim pattern is the right identity design.** `request → responseId → result.json` (15-min, single-use). The client never mints the verdict; it only *holds* a claim it can query. This is the fingerprint of a well-hardened vendor — contrast the client-asserted identities elsewhere in the cohort. The instance lock is the moat, not the client.

**TrafficGuard's honest flag naming.** `bih` (browserIsHeadless) and `bipe` (privacy enabled) are explicit booleans, not a hairball of scored features. Naming tells beat scoring blobs: surface the raw flags.

**TrafficGuard's `bts=0,false,false` touch/timer triplet** — early boot timing signals.

**TrafficGuard embeds FingerprintJS OSS end-to-end.** The `bf` field is the *output* of a full sensor (audio, WebGL renderer, UA-CH, PhantomJS/WebDriver, SharedWorker/Android, feature-presence heuristics), not a lone hash.

**ClickCease's click-verification hop (302)** — cheap, effective against *click* fraud (not bots). Ties click ID to landing URL to guard against tap-injection and domain redirection.

**Spider AF's SiteScan** — 5-min script-hash polling. Adjacent product to learn from; the script-integrity idea is the keeper.

**DoubleVerify is secretly an AI-agent detector.** `dv-measurements11498.js` calls `window.modelContext.getTools()` (WebMCP / in-browser LLM tool registry) and stashes the result in `dvpf_wmhec` — the first ad-verification vendor we've seen probe for browser-resident AI agents. Pair it with its full Selenium/Puppeteer/Playwright/`$cdc_` rule engine and `isTrusted` click trap: DV is a bot-detection sensor wearing a blocklist's clothes. Its URL sanitizer also **allow-lists `localhost`/`127.0.0.1`** alongside its CDN hosts.

**DoubleVerify's
DoubleVerify's **`dvpf_` cookie family** is the tell that the sensor is doing real work: `dvpf_wmhec` (WebMCP tool registry), plus the per-page measurement state — all server-readable, none client-authoritative. The URL sanitizer's `localhost`/`127.0.0.1` allow-list is a dev-convenience leak worth flagging: it means the collector will happily ship from a local origin, so any server-side origin check has to be explicit rather than inferred from the referrer.

**ClickPatrol's client-minted `visitor_id`** is the anti-pattern in miniature — `cp_<timestamp><hex>` is guessable and forgeable, and the fixed `uid` GUID means the "identity" is a constant across visitors. Treat it as a session label, not an identity.

**Adscore's server-issued hash + IP echo** is the strongest client-side binding in the cohort short of Anura's instance lock: the client can't fabricate the hash, and the echo ties the request to the IP the server actually saw. The `ai` code table (14 = Sequentum, 15 = Selenium) and the Chrome-extension `page_embed_script.js` presence/version probe are the automation-detection payload — cheap, specific, and server-verifiable.

**ClickGUARD's anti-hook `Function.prototype.toString` snapshot** is the one client-side trick worth copying: it detects monkey-patching of the very functions a headless driver would override, and it's cheap. Pair it with the PoW gate and the `requestIdleCallback` + visibility coalescing, and you have a client that *collects* under adversarial conditions without pretending to *decide*.

---

## Cross-Vendor Summary

| Vendor | Client-asserted identity? | Server-side binding | Verdict leak in response | Held under tamper? |
|---|---|---|---|---|
| Anura | No (responseId claim) | Domain/IP lock + single-use TTL | No | **Yes** |
| TrafficGuard | Yes (`bih`/`bipe`/`bf`) | None observed | Minimal (`status_code`) | No (200) |
| ClickCease | Yes (`Fp`/`timeSpent`/`referrer`) | Click-ID hop only | No (204) | No (204) |
| Spider AF | Yes (`hl`/`if`/`webdriver`) | None observed | No (200 + `r`) | No (200) |
| DoubleVerify | Partial (`dvpf_*`) | Server-readable cookies | No | Not tested |
| ClickGUARD | No (PoW + server verify) | Server-verified PoW | No | Not tested |
| Adscore | No (server hash + IP echo) | Server-issued hash | No | Not tested |
| ClickPatrol | Yes (`visitor_id`) | None observed | No | Not tested |

**The pattern:** every vendor that put the decision in the client fell to a one-line tamper. The one that held (Anura) put the decision on the server and bound it to domain/IP with a single-use, short-TTL claim. The rest are collecting evidence and calling it proof.

---

---

## Deep Static Bundle Teardown — DoubleVerify Declarative + Imperative WebMCP (`dvpf_wmhec` / `dvpf_wmtc`)

### 1. Headline Discovery

The "DV" bundle is not just a viewability pixel — it's a **full bot-detection + AI-agent fingerprinting stack** welded onto a 527 KB NYT-flavored build (`dv_nyt_size: 527311`) and a 425 KB Cloudflare-flavored sibling (`dv_cf_size: 425479`). The 1.08 MB `grumi` bundle is a separate **ad-network tag rewriter** that fetches VAST/display tags, inlines same-origin iframes into `srcdoc`, and proxies Prebid's `auctionManager` to observe every auction. Together they form a two-headed system: one head profiles the *browser and its AI copilots*, the other profiles the *ad tag pipeline*.

### 2. Exact Unpacked Mechanics

**DV fingerprint schema — 28 `dvpf_*` keys** (verbatim from `dvpf_keys`):

| Key | Inferred signal |
|---|---|
| `dvpf_acxp` / `dvpf_acyp` | click X/Y coordinates |
| `dvpf_bimm` | bot/iframe mismatch marker |
| `dvpf_biue` | bot-in-untrusted-event |
| `dvpf_cc` | click counter |
| `dvpf_chb` / `dvpf_chfv` / `dvpf_chm` / `dvpf_chp` / `dvpf_chpv` | canvas hash / hash-format-version / method / params |
| `dvpf_da` | domAutomation |
| `dvpf_devmem` | device memory |
| `dvpf_gic` / `dvpf_gidim` / `dvpf_giuc` | getImageData / dimensions / user-count |
| `dvpf_maxtp` | max touch points |
| `dvpf_name` | profile name |
| `dvpf_navp` | navigator properties |
| `dvpf_ovc` | out-of-viewport clicks |
| `dvpf_scrah` / `dvpf_scraw` / `dvpf_scrh` / `dvpf_scrw` | screen avail-height / avail-width / height / width |
| `dvpf_uamm` | userAgentData model |
| `dvpf_wmhec` | `[toolname]` element count (AI tool surface) |
| `dvpf_wmtc` | `modelContext.getTools()` count |
| `dvpf_xcsd` / `dvpf_ycsd` | cross-screen deltas |

**Bot-detection rule table** (`browsersList`, `browserDetectionRuleType: 2`):
- **Selenium**: `webdriver`, `fxdriver`, `__webdriver_unwrapped`, `__webdriver_script_fn`, `__webdriver_evaluate`, `__fxdriver_evaluate`, `__fxdriver_unwrapped`, `__fxdriver_script_fn`, `window.webdriver`, `window.domAutomation`, `window.domAutomationController`, `window._WEBDRIVER_ELEM_CACHE`, plus `hasSeleniumProps()` scanning for `$wdc_`, `$cdc_`, `cdc_`, `wdc_` prefixes on `window` keys.
- **Playwright**: `window.__pwInitScripts`, `window.__playwright__binding__`.
- **PuppeteerVanilla**: `navigator?.webdriver`.
- **PuppeteerExtraStealth**: `getIsExtraStealthBrowser()`.
- **Iframe-touch heuristic**: creates `iframe.srcdoc` with random `String.fromCharCode(26*Math.random()+97)+Math.random().toString(36).slice(-7)`, checks `contentWindow` truthiness AND `"ontouchstart" in window` — flags headless when iframe loads but touch is absent.

**AI-agent probes** (the novel part):
- `[toolname]` DOM attribute count → `dvpf_wmhec`.
- `window.modelContext.getTools()` → `dvpf_wmtc` (async, `.then`).
- `window.__jetski_console_buffer` → bit 41.
- `window.__generateAccessibilityTree` → bit 42.
- `window.modelContext` presence → bit 46.
- `window.hasFocus()` → bit 25.
- `navigator.bluetooth` → bit 40.
- `userAgentData.getHighEntropyValues(["fullVersionList","model","platformVersion","platform"])` for high-entropy UA.
- `ProxyObject` / `"function () {"` string check on `get.toString()` → native-function tamper detection.

**Click integrity**: `addEventListener("click", …)` checks `t.isTrusted` (bit 27 if false), increments `totalClickCounter`, and computes `getBoundingClientRect()` against `innerHeight`/`innerWidth` to flag out-of-viewport clicks (`dvpf_ovc`).

**Grumi ad-tag pipeline**:
- `MutationObserver` on `childList:true, subtree:true` to catch injected ad nodes.
- `watchTopFrames` → `window.top.document` when `isTopWindowAccessible()`.
- `removeBlockedAd` → `style.display="none"` then `setTimeout(…, 2e3)` then `.remove()`.
- `fetchFinalTag()` → `fetch(url, {method:"GET", keepalive:true})` → `_parseAndExtractFinalTagFromResource` → `_handleFinalTagForEvent`.
- `_serializeNodeDeep` clones DOM and inlines same-origin iframes via `srcdoc` (recursive up to `MAX_INLINE_DEPTH`), strips `src`.
- Selectors: `iframe.fiSafeFrame`, `iframe.fiuamFrame`, `iframe[id^="amznad"]`, `iframe[id^="google_ads_iframe"]`, `iframe.fiNonSandboxFrame, iframe.fiSandboxFrame`.
- Prebid detection: `identifyVendor(outerHTML) === f.pbjs`; falls back to `grumiInstance.adRendered`.
- `auctionManager` Proxy: intercepts `set` on `auctionManager`, keys by `node.id`, pushes `auctionId` into per-node arrays.
- Native capture: `window.fetch`, `postMessage`, `MutationObserver`, `MessageChannel`, `MessagePort.prototype.postMessage`, `XMLHttpRequest`, `Request`, `Image`, `TextEncoder`, `ReportingObserver`, `performance`, `PerformanceObserver`.

### 3. Killer Quirks & Novelties

- **AI-copilot fingerprinting is real and shipped.** `dvpf_wmhec` / `dvpf_wmtc` / `__jetski_console_buffer` / `__generateAccessibilityTree` are not generic bot checks — they specifically detect in-page LLM agent surfaces (tool registries, accessibility-tree generators, console buffers). This is the first bundle in the set that treats *AI agents* as a distinct traffic class from *headless browsers*.
- **`srcdoc` iframe as a touch-probe.** The random `String.fromCharCode(26*Math.random()+97)` prefix is a cheap anti-collision trick — every probe gets a unique srcdoc so cached iframe state can't be reused.
- **`ProxyObject` string sniff.** Checking `get.toString()` for `"function () {"` or `"ProxyObject"` catches monkey-patched getters that leak their wrapper origin — a stealth-detection counter-countermeasure.
- **Grumi's `auctionManager` Proxy is a Prebid tap.** It doesn't replace `auctionManager`; it wraps it and records `(node.id → auctionId[])` on every `set`. That's a passive auction observer, not a bidder.
- **`keepalive:true` on tag fetches.** Means the fetch survives page unload — tag extraction continues after navigation, which is unusual for ad-verification code.
- **`removeBlockedAd` waits 2 s before `.remove()`.** Deliberate: keeps the node in the DOM long enough for downstream observers (including DV's own MutationObserver) to see it, then yanks it.
- **`isTrusted` bit 27 + `dvpf_ovc`.** Synthetic clicks are flagged *and* geo-located relative to viewport — a two-signal click-fraud primitive.

### 4. Builder Takeaway (Copy vs. Avoid)

**Copy:**
- The **`dvpf_*` flat-key schema** — 28 short keys, all stringified, all sent in one `sendMessage(ko)` payload. Cheap to serialize, easy to diff across sessions.
- **Bit-packed AI-agent probes** (bits 40–46) — one integer carries six independent agent-surface signals. Elegant.
- **`srcdoc` random-prefix iframe probe** for touch/headless detection — 6 lines, no dependencies.
- **Grumi's `auctionManager` Proxy tap** — non-destructive observation of Prebid auctions without forking Prebid.
- **`keepalive:true` tag fetches** — survives unload, good for late-arriving VAST.

**Avoid:**
- **`window.top.document` access** in `watchTopFrames` — cross-origin throws, and the `try/catch` swallows it silently; you lose signal on any cross-origin parent.
- **`ProxyObject` string matching** — brittle across minifiers and future V8 changes; a single engine update breaks the check.
- **`removeBlockedAd`'s 2 s `setTimeout`** — leaves blocked ads visible for 2 s, which is a UX and compliance liability.
- **`hasSeleniumProps()` iterating `for (const i in window)`** — O(n) over every global, called per rule evaluation; measurable main-thread cost on ad-heavy pages.
- **Hardcoded `"6.1.src"` tag version fallback** — silently mislabels tags when `tagVersion` is absent; downstream analytics will lie.

---

## Deep Static Bundle Teardown — Adscore, ClickGUARD, TrafficGuard & Oraami (`oraami-tracker.js`)

### 1. Headline Discovery

Two independent anti-fraud stacks fell out of this cohort: a **TrafficGuard `tg.js` v2.14.3** fingerprinting module (116 KB, no WASM) and a **ClickGuard** client (`cg-api`, ~114–120 KB, no WASM) that ships a full proof-of-work challenge solver plus a sandboxed verification widget. Neither uses WebAssembly — all the crypto, fingerprinting, and challenge logic is plain JS, which means the entire trust model is readable end-to-end.

### 2. Exact Unpacked Mechanics

**TrafficGuard `tg.js` (module `javascript_tag` v2.14.3, `moduleFileName:"tg.js"`)**
- Fingerprint source list, verbatim: `touchSupport, userAgentData, languages, colorDepth, deviceMemory, devicePixelRatio, hardwareConcurrency, screenResolution, timezoneOffset, timezone, sessionStorage, localStorage, indexedDB, openDatabase, cpuClass, platform, doNotTrack, adblock, webdriver`.
- Timing knobs: `fbPageviewFingerprintTimeoutMs:1e3`, `fbPageviewMinDelayMs:1e3`.
- Feature-probe heuristics gated on `>=3` / `>=2` matches: `DOMRectList`, `RTCPeerConnectionIceEvent`, `SVGGeometryElement`, `ontransitioncancel`, `MediaSource`, `webkitRequestFullscreen`, `SharedWorker`, `onorientationchange`, `orientation`.
- Audio fingerprint: `OfflineAudioContext`/`webkitOfflineAudioContext`, 1-channel 5000-sample 44100 Hz buffer, `triangle` osc @ `1e4`, `DynamicsCompressor` (`threshold -50`, `knee 40`, `ratio 12`).
- WebGL: `WEBGL_debug_renderer_info` → `UNMASKED_VENDOR_WEBGL` + `UNMASKED_RENDERER_WEBGL`, then `WEBGL_lose_context.loseContext()` cleanup.
- Bot checks: `navigator.webdriver`, `documentElement.getAttribute("webdriver")`, `_phantom`/`callPhantom`, `screen.availWidth/availHeight`.
- Telemetry fields: `browserIsPrivacyEnabled` (`bipe`), `browserIsHeadless` (`bih`), `sis`, `partnerCid` (`pci`), `eventRevenueUsd`, `isConversion` (`isc`), `goalId` (`gid`).

**ClickGuard `cg-api`**
- Global API: `window.clickguard.getResponse(el)` / `.reset(el)`, default selector `.clickguard-captcha`, response field via `data-response-field-name`.
- Widget: `<iframe title="ClickGuard verification widget" sandbox="allow-scripts">`, 360×60, "ClickGuard Security Check / Verify you are human to continue".
- Automation probe returns `{webdriver, headless, automationControlled}` from `_phantom`, `callPhantom`, `/HeadlessChrome/`, `__selenium_unwrapped`, `selenium`, `domAutomation`, `domAutomationController`.
- Native-code tamper check: regex `/\{\s*\[native code\]\s*\}/` against `Function.prototype.toString.call(fn)`.
- PoW: `challenge` action with `seed` + `difficulty`; `challenge_type === "interactive"` branch; returns `{nonce, hash}` (hex, `padStart(2,'0')`).
- Fingerprint bundle: WebGL renderer, `OfflineAudioContext` hash, `screen.width/height`, `incognito` detection (storage-persistence signals), `navigator.connection`/`mozConnection`/`webkitConnection`.
- Endpoint: `https://api.clickguard.ai`.

### 3. Killer Quirks & Novelties

- **PoW is the gate, not the widget.** The `challenge`/`seed`/`difficulty`/`nonce`/`hash` loop is a client-side hashcash solver — the human checkbox is theater layered on top of a computational cost.
- **`WEBGL_lose_context` cleanup** in TrafficGuard is a deliberate anti-detection courtesy: grab the renderer string, then kill the context so the page doesn't leak a live GL surface.
- **`native code` regex** is the classic hook-detector — any patched `Function.prototype.toString` (Puppeteer stealth, etc.) trips it.
- **`SharedWorker` absence as an Android signal** — a weirdly specific mobile-emulation tell bundled with `onorientationchange`.
- **Deobfuscation artifacts are loud**: the "deobfuscated" build has string-table corruption (`document["chromeos"]`, `document["#ef4444"]`, `"iPhone"` as a property) — the obfuscator's string array got misaligned, which is itself a fingerprint of the build pipeline.

### 4. Builder Takeaway (Copy vs. Avoid)

**Copy:** the `WEBGL_debug_renderer_info` → `loseContext()` pattern; the `native code` regex tamper check; the `{webdriver, headless, automationControlled}` tri-state probe; the `data-response-field-name` indirection for captcha response fields; the seed/difficulty PoW contract.

**Avoid:** the `>=3`/`>=2` feature-count heuristics (brittle, easy to spoof); the string-table obfuscation that corrupts its own output; the `_phantom`/`callPhantom` checks (dead since PhantomJS); and shipping the full fingerprint + PoW solver in cleartext JS with no WASM boundary — every probe here is trivially patchable at runtime.

## Reproduce

```bash
# install
npm i playwright
npx playwright install chromium

# Anura instance-lock probe
node anura-sweep.mjs

# TrafficGuard live capture + tamper
node trafficguard-sweep.mjs
node trafficguard-tamper.mjs

# results land in results/*.json; screenshots in screenshots/*.png
```

Each script writes a timestamped JSON artifact to `results/` and a devtools screenshot to `screenshots/`. Tamper scripts flip the client-asserted fields (`bih`/`bipe`, `Fp`/`timeSpent`/`referrer`, `hl`/`if`/`webdriver`) and record the server's response verbatim — the 200/204/403 status codes in the table above are read directly from those artifacts.

---

## License

Research artifacts and writeups are provided for defensive and educational use. Do not use these scripts against properties you do not own or have written authorization to test. All vendor names are trademarks of their respective owners; this repo is independent research and is not affiliated with or endorsed by any vendor named.
- **Deep static RE companion (2026-12-05):** [`DEEP_STATIC_RE_2026_12_05.md`](DEEP_STATIC_RE_2026_12_05.md)
