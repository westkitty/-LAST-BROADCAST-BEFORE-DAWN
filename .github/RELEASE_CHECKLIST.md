# Release checklist

## Before publication

- [ ] Verify agreed requirements and acceptance criteria.
- [ ] Review docs, the security contact and the vendored Three.js licence.
- [ ] Run `node --test tests/simulation.test.mjs` plus the optional jsdom smoke tests.
- [ ] Verify the changed journey in a WebGL2 browser at narrow and wide widths, including keyboard access and reduced motion.
- [ ] Review the public artifact and evidence for secrets, personal data, and unintended files.
- [ ] Confirm **Settings → Pages → Source** is **GitHub Actions** if this release uses Pages.

## After publication

- [ ] Verify the Pages build and deploy jobs succeeded for the release commit on the configured default branch.
- [ ] Open the deployment URL, verify the newsroom, city, wall, on-air view and one full dispatch-to-broadcast loop, then record the live URL in project state.
- [ ] Update [project state](../PROJECT_STATE.md), [feature matrix](../FEATURE_MATRIX.md), and [evidence](../EVIDENCE.md) with the result and any outstanding limits.
