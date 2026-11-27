# Tasks — MintSpector MVP

<!-- One checkbox = one implementation step. Work in order.
     Each task: write the test first where possible, verify against a
     real contract before marking done. Implemented via kiro-cli
     (spec-driven) — NOT by another harness. -->

- [ ] 1. App shell: index.html + css/style.css + js/app.js skeleton;
      input field, scan button, verdict area, evidence list area.
      Verify: page loads with no console errors.
- [ ] 2. RPC client (js/rpc.js): rotating 3 BSC endpoints, 8s timeout,
      failover. Test: force endpoint 1 to fail, scan still succeeds.
- [ ] 3. Contract reader (js/checks/contract.js): getCode, ERC-20
      metadata, owner() detection. Verify against a real token.
- [ ] 4. Honeypot simulator (js/checks/honeypot.js): pair lookup +
      eth_call buy/sell simulation. Verify: known honeypot reverts on
      simulated sell; clean token does not.
- [ ] 5. Tax computation (js/checks/taxes.js): buy/sell tax from
      simulation. Unit test with recorded simulation fixtures.
- [ ] 6. Liquidity reader (js/checks/liquidity.js): pair, reserves, BNB
      price, USD value. Verify against a real pair with known liquidity.
- [ ] 7. Holder concentration (js/checks/holders.js): owner/pair/burn
      balances vs totalSupply, labelled partial. Unit test the math.
- [ ] 8. WHOIS module (js/checks/whois.js): RDAP fetch + parse +
      fallback link. Verify against a real young domain and an old one.
- [ ] 9. Scoring engine (js/scoring.js): pure function + weights from
      design.md. Unit tests for thresholds; property tests for bounds,
      monotonicity, determinism.
- [ ] 10. UI wiring (js/app.js + history.js): progress per check,
      verdict card, evidence list with points, history (localStorage,
      max 20), shareable URL hash that re-runs the scan.
- [ ] 11. End-to-end manual verification: known honeypot → DANGER;
      known clean token → SAFE/CAUTION with honest evidence; URL-only
      scan → domain verdict + on-chain "not run". Record all three in
      BUILD.md with addresses and scores.
- [ ] 12. Polish: loading states, error states, mobile layout, empty
      states. Verify: usable on a phone screen (user's Galaxy A15).
- [ ] 13. Deploy to Cloudflare Pages (free tier) from the public repo;
      verify the live URL loads and a real scan completes end-to-end.
- [ ] 14. README (English) + Kiro usage write-up draft for the Devpost
      submission (IDE/CLI, spec-driven flow, steering, MCP, tests).
