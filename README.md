# Click-fraud / ad-fraud red-team series — Anura · TrafficGuard · ClickCease · Spider AF

Authorized **public-asset analysis** of four click-fraud / IVT vendors
(2026-12-01). Live deployments observed; no customer/prod data touched.

**Primary mission: red-team each vendor.**
**Secondary mission: extract what's worth keeping** for our own fingerprinting /
bot-detection / automation-detection / hardening playbook (see
`CLICKFRAUD_LEARNINGS_2026_12_01.md`).

---

## 1. Anura (`script.anura.io`)

- Sensor: `script.anura.io/request.js?instance=<id>&source=&campaign=` — loads
  the collection script; server returns a **response ID**; merchant then calls
  `script.anura.io/result.json?instance=<id>&id=<responseId>` →
  `{"result":"good|warn|bad","mobile","adblocker","rule_sets":[...],
   "invalid_traffic_type":"SIVT"}`.
- Client API: `Anura.getAnura().getId()/isGood()/isWarning()/isBad()/
  getResult()/getRuleSets()/queryResult()` — the verdict is *queryable from the
  client* (response-ID pattern, 15-min TTL, single-use result).
- Live instance found: `homebuilderworld.com` → `instance=1278523468`
  (domain-locked — direct fetch returns `{"error":"Instance disabled"}`; no
  live `request→result` payload was captured).
- **Scope note:** architecture documented from vendor docs + endpoint probes;
  **no live capture / tamper performed**.

## 2. TrafficGuard (`tgtag.io` / `api.trafficguard.ai`)

- Sensor: `tgtag.io/tg.js?pid=<property>` (gzip, ~116 KB decompressed) →
  `POST api.trafficguard.ai/<pid>/api/v4/client-side/validate/event`
  (**plaintext form-encoded**).
- **Live capture** (thedividendmachine.com, `pid=tg-g-026527-001`): every
  signal ships in the clear — `bua` (UA), `buad` (full UA-CH high-entropy
  incl. `HeadlessChrome/159` brands), `bf` (FingerprintJS hash), `bih:true`
  (browserIsHeadless), `bipe:true` (privacy), `bl/bcd/bdm/bpr/bhc/bsr/bto/bt`
  (lang/colorDepth/deviceMemory/DPR/hwConcurrency/screen/tz), storage booleans,
  `sipa/sila` session ids, GA/linkedin params, landing page/url/title.
- Server response: `{"status_code":200,"message":"success"}` — **no verdict in
  the client response** (decision is server-side from collected signals).
- **🟢 Tamper (proven live)**: `trafficguard-tamper.mjs` flipped `bih`/`bipe`
  to false, laundered `HeadlessChrome→Chrome` in UA + UA-CH brands/
  fullVersionList, and blanked the `bf` fingerprint hash — server accepted
  all three rewritten POSTs (**200**). Artifacts:
  `results/trafficguard-live-sweep.json`, `results/trafficguard-live-tamper.json`.
- **Embedded fingerprint library:** tg.js bundles a full copy of **FingerprintJS**
  (open-source) — `sourcesToLoad: [touchSupport, userAgentData, languages,
  colorDepth, deviceMemory, devicePixelRatio, hardwareConcurrency,
  screenResolution, timezoneOffset, timezone, sessionStorage, localStorage,
  indexedDB, openDatabase, cpuClass, platform, doNotTrack, adblock, webdriver]`,
  `webGlVendor`, `canvas`, plus the "upgrade to Pro: https://fpjs.dev/pro" string
  and an npm-monitoring ping to `m1.openfpcdn.io`.

## 3. ClickCease (`monitor.clickcease.com`)

- Two-layer: **Google Ads tracking template** (`monitor.clickcease.com/tracker/
  ?id=<clickId>&adpos=…&kw=…&url={lpurl}&cpn=…`) + **landing-page pixel** —
  the client side is `clickcease.com/monitor/cccontrack.js` (595 B, inline
  readable JS) + `stat.js` (145 KB), POSTing to
  `monitor.clickcease.com/conversions/api/TrackConversion`.
- **Live capture (sebastiandesignbuild.com, stonecandles.com):** the
  `TrackConversion` POST is `{"referrer":"","Fp":"","timeSpent":0}` — the
  fingerprint field `Fp` is **empty** (no client-side signal collection on the
  page; it's a conversion ping keyed to the click template). Server replies
  **204 No Content**.
- **🟢 Tamper (proven live):** forged `referrer` (google ads LP), `Fp`
  (`tampered-fp-…`), `timeSpent=9999` → server **204 accepted**. The client
  ping is trivially forgeable; the fraud decision lives in the server-side
  click/IP logic (IP exclusion list pushed into Google Ads). CHEQ-owned (2020).

## 4. Spider AF (`sp-trk.com`)

- Sensor: `sptrk('config','<tracker>-01')` bootstrap → `sp-trk.com/u` returns
  `window.__spd.u='<visitorId>'` (fresh per load) → sensor loads from
  `sp-trk.com/t/<tracker>?…` → the collector fires
  `GET sp-trk.com/i/<tracker>?<signals>` and the server returns
  **tag-instruction JSON**.
- **Live capture (e-sales.jp, tracker `cio6rr77`):** the `/i/` request ships
  all signals in the query (`lc`=landing, `hl`=headless-ish, `tp`, `if`
  iframe, `au`, `ep`, `te`, `so` orientation, `bp` platform, `lg` language,
  `sw/sh` screen, `sl/st`, …) and returns `{"s":1,"r":<respId>,
  "px":[["src",gtag-AW-741636602],["js",SAFIVT gtag event],["js",fbq
  841786121854019],["js",UET 97208581]]}` — i.e. **server-rendered pixel
  instructions** telling the page which ad tags to fire.
- **🟢 Tamper (proven live):** replayed `/i/` with **forged signals**
  (Windows UA / 1920×1080 / hl=0 / if=0 / ja-JP) → **200 + fresh `r`**
  both times; the `px` tag set is identical (static per tracker/phase here,
  `ep=vvv/imp/click/view/cv` all return the same set) — the endpoint does
  **not** bind or reject client-asserted signals.
- **Adjacent product to learn from:** SiteScan — 5-min script-hash polling.

---

## Verdict summary (proven results only)

| Vendor | Read payload | Tamper | Mint identity | Evidence |
|---|---:|---:|---:|---|
| **TrafficGuard** | 🟢 **live plaintext** (`validate/event` POST) | 🟢 **live, accepted (200)** — `bih/bipe` flipped, `HeadlessChrome→Chrome` UA+UA-CH, `bf` hash blanked | 🟡 not minted (pid-gated) | `results/trafficguard-live-sweep.json`, `results/trafficguard-live-tamper.json` |
| **ClickCease** | 🟢 **live** — `cccontrack.js` is 595 B of inline JS; `TrackConversion` POST `{referrer, Fp, timeSpent}` readable (Fp empty) | 🟢 **live, accepted (204)** — forged `referrer`/`Fp`/`timeSpent` shipped, server 204 | 🔴 server-side IP logic | `results/clickcease-live-sweep.json`, `results/clickcease-live-tamper.json`, `results/clickcease-cccontrack.js` |
| **Spider AF** | 🟢 **live** — `/i/<tracker>` request (all query signals) + returned `px` tag-instruction JSON (gtag SAFIVT/fbq/UET) | 🟢 **live, accepted (200)** — forged signal set (Windows/1920×1080/hl=0/if=0) → 200 + fresh `r` + same `px`; endpoint does not bind signals | 🟡 fresh `__spd.u` per `/u` call (client-gettable, trust unproven) | `results/spideraf-live-sweep.json`, `results/spideraf-tamper-curl-A/B.json` |
| Anura | 🔴 **not captured** — instance `1278523468` returns **403 `Instance disabled`** (domain/IP lock holds); flow documented from vendor docs only | 🔴 not run (no live payload) | 🔴 | `results/anura-instance-disabled-403.json` |

**3 of 4 vendors are now double-green (read + tamper) with live proof.**
Anura is the honest exception: its instance-lock is a working security
boundary from this environment — that 403 is itself a finding (their
Domain/IP locking is the moat, not the client).

Scripts: `anura-sweep.mjs`, `trafficguard-sweep.mjs`.
Artifacts: `results/`.
Requires `node` + `playwright`.