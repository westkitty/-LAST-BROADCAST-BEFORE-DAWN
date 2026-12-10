# Deploy with GitHub Pages

The site is a static ES-module application with no build step. Three.js is vendored, so the published tree needs no package installation.

## Publish

1. **Settings → Pages → Source** must be **GitHub Actions**.
2. Push to the default branch (`main`), or run **Actions → Deploy GitHub Pages → Run workflow** on the default branch. The workflow deliberately skips builds for other branches so feature branches never publish.
3. The build job validates the simulation with `node --test tests/simulation.test.mjs`, then stages:

   ```
   index.html  styles.css  app.js  .nojekyll  src/  vendor/
   ```

   Everything the browser imports must be under the artifact root. The entry graph is `app.js → src/main.js → src/**/*.js → vendor/three.module.min.js`, all referenced with relative paths so a project Pages URL such as `/<repository>/` works.
4. Confirm the `build` and `deploy` jobs both succeed, then open the environment URL.

## Verify the live site

- The briefing dialog appears; **BEGIN THE NIGHT** starts the clock at 04:12.
- The newsroom renders with the anchor desk, monitor bank and the city through the glass; the City tab shows the district.
- The Live Wall fills with cached feed frames; **WATCH** takes a camera full-frame.
- A story opens from the scanner with a timeline, witnesses and claims.
- Dispatching a crew changes reporter state to en route and, after the ETA, to on scene.
- **CUT NOW** puts a live feed on air; the On Air tab shows the composited lower third, ticker and bug.
- At 04:32 the debrief opens automatically with coverage and a claim audit.
- Test a narrow viewport and keyboard-only navigation (`1–4`, `Space`, `Esc`, `Tab`).

Record the run URL, commit, browser version, viewport sizes and any limitation in [EVIDENCE.md](../EVIDENCE.md).

## Known hosting constraints

- **WebGL2** is required. Pages serves the files, but the viewer's browser and GPU do that rendering.
- The site requests no external origins: no CDN, fonts, analytics or API calls. A strict Content-Security-Policy that allows same-origin scripts, styles and `data:`/`blob:` images should not break it.
- If you add assets, add them to the staging step; publishing only the three root files will break the module graph.
- A seed can be locked with `?seed=12345` for reproducible screenshots or regression review.

## Roll back

Revert the merge commit on `main` and let the workflow redeploy, or re-run the Pages workflow for the last known-good commit. Pages keeps the deployment history under **Settings → Pages** and **Actions**.

[GitHub Pages publishing source documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
