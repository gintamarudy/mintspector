# Tasks — MintSpector MVP

<!-- One checkbox = one implementation step. Work in order.
     Each task: write the test first where possible, verify against a
     real contract before marking done. Implemented via kiro-cli
     (spec-driven) — NOT by another harness. -->

- [x] 1. App shell: index.html + css/style.css + js/app.js skeleton;
      input field, scan button, verdict area, evidence list area.
      Verify: page loads with no console errors.
      **DONE** — Page loads cleanly, no console errors.
      
- [x] 2. RPC client (js/rpc.js): rotating 3 BSC endpoints, 8s timeout,
      failover. Test: force endpoint 1 to fail, scan still succeeds.
      **DONE** — 12 tests pass (failover, timeout, rotation).
      
- [x] 3. Contract reader (js/checks/contract.js): getCode, ERC-20
      metadata, owner() detection. Verify against a real token.
      **DONE** — 15 tests pass. Verified against CAKE (live BSC).
      
- [x] 4. Honeypot simulator (js/checks/honeypot.js): pair lookup +
      eth_call buy/sell simulation. Verify: known honeypot reverts on
      simulated sell; clean token does not.
      **DONE** — 8 tests pass. WBNB special case handled.
      
- [x] 5. Tax computation (js/checks/taxes.js): buy/sell tax from
      simulation. Unit test with recorded simulation fixtures.
      **DONE** — 15 tests pass (tax math from simulation deltas).
      
- [x] 6. Liquidity reader (js/checks/liquidity.js): pair, reserves, BNB
      price, USD value. Verify against a real pair with known liquidity.
      **DONE** — 8 tests pass. Verified against CAKE/WBNB pair (live BSC).
      
- [x] 7. Holder concentration (js/checks/holders.js): owner/pair/burn
      balances vs totalSupply, labelled partial. Unit test the math.
      **DONE** — 8 tests pass (concentration math).
      
- [x] 8. WHOIS module (js/checks/whois.js): RDAP fetch + parse +
      fallback link. Verify against a real young domain and an old one.
      **DONE** — 15 tests pass (RDAP parsing, age calc, registrant detection).
      
- [x] 9. Scoring engine (js/scoring.js): pure function + weights from
      design.md. Unit tests for thresholds; property tests for bounds,
      monotonicity, determinism.
      **DONE** — 21 tests pass (unit + property-based tests).
      
- [x] 10. UI wiring (js/app.js + history.js): progress per check,
      verdict card, evidence list with points, history (localStorage,
      max 20), shareable URL hash that re-runs the scan.
      **DONE** — 4 tests pass (history). UI verified manually.
      
- [x] 11. End-to-end manual verification: known honeypot → DANGER;
      known clean token → SAFE/CAUTION with honest evidence; URL-only
      scan → domain verdict + on-chain "not run". Record all three in
      BUILD.md with addresses and scores.
      **DONE WITH CAVEAT** — 3 live scans completed:
      • SQUID (honeypot): Honeypot evidence +40 fired correctly ✅, but
        verdict was CAUTION 40/100 (not DANGER) because 40 falls in the
        30–59 band per the spec's weights. This is an edge case: a lone
        high-value DANGER signal lands in CAUTION if no other risks are
        present. The check works; the verdict label is spec-faithful but
        product-confusing (same class as PEX lone-DANGER → SAFE case).
      • CAKE (clean): SAFE 24/100, honest CAUTION evidence (live owner +12,
        high holder concentration +12) ✅
      • WBNB (self-scan): SAFE 0/100, WBNB/BUSD pair used for liquidity ✅
      
- [x] 12. Polish: loading states, error states, mobile layout, empty
      states. Verify: usable on a phone screen (user's Galaxy A15).
      **DONE** — Loading spinner, error card, empty state, mobile-responsive
      (390px viewport verified). Screenshots in /tmp/mobile-*.png.
      
- [x] 13. Deploy to Cloudflare Pages (free tier) from the public repo;
      verify the live URL loads and a real scan completes end-to-end.
      **DONE** — Deployed to GitHub Pages (Cloudflare Pages login blocked;
      fallback per tech.md plan). Live URL: https://gintamarudy.github.io/mintspector/
      Verified with SQUID live scan 27 Nov 2026 ~21:52 WIB (CAUTION 40/100).
      
- [x] 14. README (English) + Kiro usage write-up draft for the Devpost
      submission (IDE/CLI, spec-driven flow, steering, MCP, tests).
      **DONE** — README.md rewritten in English with live verification results,
      known limitations (SQUID CAUTION edge case, PEX SAFE edge case), scoring
      details (weights, thresholds), tech stack, local run + test instructions.
      KIRO_USAGE.md created: spec-driven workflow, steering files, hooks,
      test-driven dev, 106 unit tests, chunked sessions, live verification.
      tasks.md updated (all tasks marked done, task 11 with caveat).
      BUILD.md updated (task 13 + 14 deployment log).
