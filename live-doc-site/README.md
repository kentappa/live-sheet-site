# Live Google Sheet site

Buildless HTML, CSS, and JavaScript. Open `dist/index.html` to preview.

The site displays the published Sheet1 tab (`gid=0`). Keep automatic republishing enabled in Google Sheets. Only publish data meant for everyone: limiting the viewer to one tab does not restrict access to other published tabs. Never put credentials in `dist/config.js`.

## Connect a document

Set `url` and `title` in `dist/config.js`. The viewer accepts a Google Sheets publication URL ending in `/pubhtml` (optionally with `?gid=0&single=true`), a normal Google Docs document URL or a published Google Doc URL. A regular document retains Google's access restrictions; embedded sign-in may be blocked by browser settings, so an Open in Google Docs link is provided.

For public reading, the document owner can use Google Docs → File → Share → Publish to web, enable automatic republishing, and supply the published URL. Publishing exposes the document to the permitted publishing audience; do not publish private material unintentionally. Google may take a few minutes to show edits. Automatic refresh is on by default. It reloads the frame every five minutes while visible and when returning to the tab, and may reset its reading position. It does not verify whether the content changed.

## Git versions

Track all site source, configuration, and documentation. Commit each completed revision with a descriptive message; tag releases with increasing semantic versions. Push commits and tags to the selected remote when configured. Do not amend published commits or force-push release history. Git tracks this website's code, not edits made inside Google Docs; those remain in Google's document history.

Remote: https://github.com/kentappa/live-sheet-site

## Deployment

In [Pages settings](https://github.com/kentappa/live-sheet-site/settings/pages), select **GitHub Actions** as the source. Push to `main` or run **Publish live sheet** from the Actions tab. If the first run predates Pages setup, re-run it. The workflow deploys `live-doc-site/dist` to https://kentappa.github.io/live-sheet-site/ and `test-2/site` to `/test-2/`. See [Test 2 setup](../test-2/README.md) for the separate username-based viewer.

Google embedding documentation: https://support.google.com/docs/answer/183965
