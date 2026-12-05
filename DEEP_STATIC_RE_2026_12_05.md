# Deep Static Bundle Teardown (2026-12-05)

> Companion static-RE pass over the local production JS/WASM bundles captured in this repository. Back to [README.md](README.md) · [Field Atlas](https://github.com/JWally/dfp-redteam-index/blob/main/guides/DEEP_BUNDLE_TEARDOWNS.md).

# Deep Static RE Teardown — `06_dv_and_geoedge`

## 1. Headline Discovery

The "DV" bundle is not just a viewability pixel — it's a **full bot-detection + AI-agent fingerprinting stack** welded onto a 527 KB NYT-flavored build (`dv_nyt_size: 527311`) and a 425 KB Cloudflare-flavored sibling (`dv_cf_size: 425479`). The 1.08 MB `grumi` bundle is a separate **ad-network tag rewriter** that fetches VAST/display tags, inlines same-origin iframes into `srcdoc`, and proxies Prebid's `auctionManager` to observe every auction. Together they form a two-headed system: one head profiles the *browser and its AI copilots*, the other profiles the *ad tag pipeline*.

## 2. Exact Unpacked Mechanics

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

## 3. Killer Quirks & Novelties

- **AI-copilot fingerprinting is real and shipped.** `dvpf_wmhec` / `dvpf_wmtc` / `__jetski_console_buffer` / `__generateAccessibilityTree` are not generic bot checks — they specifically detect in-page LLM agent surfaces (tool registries, accessibility-tree generators, console buffers). This is the first bundle in the set that treats *AI agents* as a distinct traffic class from *headless browsers*.
- **`srcdoc` iframe as a touch-probe.** The random `String.fromCharCode(26*Math.random()+97)` prefix is a cheap anti-collision trick — every probe gets a unique srcdoc so cached iframe state can't be reused.
- **`ProxyObject` string sniff.** Checking `get.toString()` for `"function () {"` or `"ProxyObject"` catches monkey-patched getters that leak their wrapper origin — a stealth-detection counter-countermeasure.
- **Grumi's `auctionManager` Proxy is a Prebid tap.** It doesn't replace `auctionManager`; it wraps it and records `(node.id → auctionId[])` on every `set`. That's a passive auction observer, not a bidder.
- **`keepalive:true` on tag fetches.** Means the fetch survives page unload — tag extraction continues after navigation, which is unusual for ad-verification code.
- **`removeBlockedAd` waits 2 s before `.remove()`.** Deliberate: keeps the node in the DOM long enough for downstream observers (including DV's own MutationObserver) to see it, then yanks it.
- **`isTrusted` bit 27 + `dvpf_ovc`.** Synthetic clicks are flagged *and* geo-located relative to viewport — a two-signal click-fraud primitive.

## 4. Builder Takeaway (Copy vs. Avoid)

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

# Deep Static RE Teardown — `08_clickfraud_cohort`

## 1. Headline Discovery

Two independent anti-fraud stacks fell out of this cohort: a **TrafficGuard `tg.js` v2.14.3** fingerprinting module (116 KB, no WASM) and a **ClickGuard** client (`cg-api`, ~114–120 KB, no WASM) that ships a full proof-of-work challenge solver plus a sandboxed verification widget. Neither uses WebAssembly — all the crypto, fingerprinting, and challenge logic is plain JS, which means the entire trust model is readable end-to-end.

## 2. Exact Unpacked Mechanics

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

## 3. Killer Quirks & Novelties

- **PoW is the gate, not the widget.** The `challenge`/`seed`/`difficulty`/`nonce`/`hash` loop is a client-side hashcash solver — the human checkbox is theater layered on top of a computational cost.
- **`WEBGL_lose_context` cleanup** in TrafficGuard is a deliberate anti-detection courtesy: grab the renderer string, then kill the context so the page doesn't leak a live GL surface.
- **`native code` regex** is the classic hook-detector — any patched `Function.prototype.toString` (Puppeteer stealth, etc.) trips it.
- **`SharedWorker` absence as an Android signal** — a weirdly specific mobile-emulation tell bundled with `onorientationchange`.
- **Deobfuscation artifacts are loud**: the "deobfuscated" build has string-table corruption (`document["chromeos"]`, `document["#ef4444"]`, `"iPhone"` as a property) — the obfuscator's string array got misaligned, which is itself a fingerprint of the build pipeline.

## 4. Builder Takeaway (Copy vs. Avoid)

**Copy:** the `WEBGL_debug_renderer_info` → `loseContext()` pattern; the `native code` regex tamper check; the `{webdriver, headless, automationControlled}` tri-state probe; the `data-response-field-name` indirection for captcha response fields; the seed/difficulty PoW contract.

**Avoid:** the `>=3`/`>=2` feature-count heuristics (brittle, easy to spoof); the string-table obfuscation that corrupts its own output; the `_phantom`/`callPhantom` checks (dead since PhantomJS); and shipping the full fingerprint + PoW solver in cleartext JS with no WASM boundary — every probe here is trivially patchable at runtime.
