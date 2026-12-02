# What we learned — click-fraud vendors, applied to our own stack

The **secondary mission**: every technique these vendors use is fair game to
reuse (defense) or avoid (their mistakes). Collected live, 2026-12-01.

---

## KEEP — fingerprinting signals worth stealing (the good stuff)

**TrafficGuard's UA-CH high-entropy capture is the cleanest we've seen:**
```
buad = { architecture, bitness, brands[], fullVersionList[],
         mobile, model, platform, platformVersion }
```
→ Always send `navigator.userAgentData.getHighEntropyValues(...)` in our
collectors; **`fullVersionList` + `brands` catches HeadlessChrome/Playwright
instantly** (we observed `HeadlessChrome/159` brand rows in a live capture —
the single most reliable automation tell in this whole study).

**The FingerprintJS `sourcesToLoad` list is a great minimal signal set:**
`touchSupport, userAgentData, languages, colorDepth, deviceMemory,
devicePixelRatio, hardwareConcurrency, screenResolution, timezoneOffset,
timezone, sessionStorage, localStorage, indexedDB, openDatabase, cpuClass,
platform, doNotTrack, adblock, webdriver` — compact, low-false-positive,
covers persistence + env + automation. Steal this list for our own probe.

**Flag naming that's honest and cheap:**
TrafficGuard ships `bih` (browserIsHeadless) and `bipe` (privacy enabled) as
explicit booleans. Naming tells beat scoring blobs: surface the raw flags.

**Server-issued claim pattern (Anura) is the *right* identity design:**
`request → responseId → result.json` (15-min, single-use). Client never mints
the verdict; it only *holds* a claim it can query. This is the fingerprint of
a well-hardened vendor (contrast Sift/CHEQ client-asserted identities).

## KEEP — automation / bot checks worth adopting

1. **UA-CH high-entropy brands/fullVersionList** (HeadlessChrome tell) — #1.
2. **`webdriver` + `doNotTrack` + privacy-enablement** tri-state — TrafficGuard
   `bih/bipe` pairs these with `bdnt`.
3. **Storage API probes** (sessionStorage/localStorage/indexedDB/openDatabase
   presence + persisted()) — cheap, catches privacy-mode stripping.
4. **`bts=0,false,false` style touch/timer triplet** (TrafficGuard) — early
   boot timing signals.
5. **Screen/colorDepth/DPR/hwConcurrency/deviceMemory bundle** — coherent
   fingerprint anchor (all four vendors rely on it; use it server-side too).
6. **Canvas + WebGL vendor/renderer (incl. unmasked)** — from the bundled
   FingerprintJS; SwiftShader/ANGLE-Google strings = headless GPU.
7. **Click-verification hop (ClickCease)** — a 302 that ties the click ID to
   the landing URL is cheap and effective for *click* fraud (not for bots).
8. **Script-integrity polling (Spider AF SiteScan)** — hash every loaded
   script every 5 min; alert on drift. Cheap defender-side hardening for
   Magecart-style injection (we can apply this to our own deployed sensors).

## CHUCK — what we don't need / their mistakes

- **CHEQ-class static-XOR obfuscation** (`On` XOR-214 + btoa) — provides zero
  protection; it's theater. Don't waste effort obfuscating; **seal server-side**
  instead (Anura/TrafficGuard verdict pattern).
- **Client-asserted cookie identity** (CHEQ `_cq_duid`, iovation evercookie)
  — forgeable in one line; we proved it live. Don't key trust on client
  cookies unless the *verdict* stays server-issued.
- **`JSON.stringify`-visible sensor models** (Akamai sensor_data, TrafficGuard
  form POST) — if the client must build the payload, it's readable at the
  serialization boundary; treat client signals as *evidence, not proof*.
- **Server responses that say `success` with no verdict** — TrafficGuard
  returns 200/success always; that's fine for them (server-side decision) but
  teaches us: **never leak decision to the client** if you want to block bots.
- **Domain-lock only on the collector** (Anura) — fine, but the result endpoint
  still answers for any instance; lock both.

## HARDEN — what we'd do differently (defender side)

1. **Never ship the decision to the client.** Client sends signals; server
   returns a single-use claim ID (Anura model). Response ID, 15-min TTL,
   single-use. No `isBad()` in page JS.
2. **Send the full UA-CH high-entropy set + unmasked WebGL** server-side, and
   cross-check against the wire `User-Agent`/`sec-ch-ua` headers (the one
   signal the client cannot fake with a JS patch alone).
3. **Seal the payload with a server key** (AES-GCM/HKDF or RSA-wrap like
   Signifyd/Oak) — never static XOR or btoa.
4. **Bind identity to server-issued state** (session UUID via HttpOnly cookie
   + evercookie *mirror*, not source) — the iovation model.
5. **Rate-limit + velocity on the claim endpoint** — Anura's single-use result
   is the model; replay a claim once and it's gone.
6. **Script-integrity watch** (hash drift polling) on any sensor we deploy.
7. **Response envelope**: return `success` + claim id; the *verdict* lives in
   the server/API layer (ClickCease/TrafficGuard model).

## One-line takeaways per vendor

- **TrafficGuard** — best *signal collection* (UA-CH, storage, honest flags);
  weakest *client security* (plaintext form POST) — but that's fine, they
  decide server-side.
- **Anura** — best *verdict architecture* (response-ID claim); hardest to
  poke (instance lock).
- **ClickCease** — click-level hop is minimal by design; everything is IP/server.
- **Spider AF** — the SiteScan script-integrity idea is the keeper; the fraud
  tag is standard tracker fare.
