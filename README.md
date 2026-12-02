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
  ?id=<clickId>&adpos=…&kw=…&url={lpurl}&cpn=…`) + **landing-page pixel**
  (Ensighten-delivered, `https://nexus.ensighten.com/clickcease/prod/Bootstrap.js`).
- `monitor.clickcease.com/tracker/tracker?id=<ID>&url=<lpurl>` → **302 redirect
  to the landing page**: a pure click-verification hop; the fraud decision is
  **entirely server-side** from the click + IP, with an IP exclusion list pushed
  into Google Ads.
- Client-side surface is minimal — nothing to read/tamper beyond the hop
  params. CHEQ-owned (2020).

## 4. Spider AF (`sp-trk.com`)

- Sensor: `sptrk('config','<tracker>-01')` bootstrap → `sp-trk.com/u` returns
  `window.__spd.u='<tracker>'` → real sensor loads from `sp-trk.com/t/<tracker>?…`.
- Form integration exposes `saf_score` + `saf_request` hidden fields (the
  verdict passed to the page). Tracker IDs are account-unique; fake ids 404.
- **Adjacent product to learn from:** **SiteScan** — 5-min script-hash polling
  for tag drift, third-party script inventory, PCI DSS 4.0 script-integrity
  logging (a *defender-side* technique we can reuse).

---

## Verdict summary (proven results only)

| Vendor | Read payload | Tamper | Mint identity | Evidence |
|---|---:|---:|---:|---|
| **TrafficGuard** | 🟢 **live plaintext** (`validate/event` POST) | 🟢 **live, accepted (200)** — `bih/bipe` flipped, `HeadlessChrome→Chrome` UA+UA-CH, `bf` hash blanked | 🟡 not minted (pid-gated) | `results/trafficguard-live-sweep.json`, `results/trafficguard-live-tamper.json` |
| Anura | 🔴 not captured live (instance domain-locked; flow documented from vendor docs) | 🔴 not run | 🔴 | `results/anura-hbw-sweep.json` |
| ClickCease | ⚠️ 302 hop observed with a test id only — no live merchant beacon | 🔴 not run | 🔴 | — |
| Spider AF | ⚠️ `/u` bootstrap only (36 B); real sensor tracker-gated | 🔴 not run | 🔴 | `results/spideraf-u-bootstrap.js` |

Only **TrafficGuard** carries proven read + tamper results. The other three are
recon/doc-grade: the read grades reflect *what the sensor looks like*, not a
captured payload. Anura's flow and ClickCease/Spider AF shapes are documented
from vendor sources and endpoint probes, not live captures.

Scripts: `anura-sweep.mjs`, `trafficguard-sweep.mjs`.
Artifacts: `results/`.
Requires `node` + `playwright`.