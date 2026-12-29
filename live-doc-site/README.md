# Live Google Doc site

Buildless HTML, CSS, and JavaScript. Open `dist/index.html` to preview.

## Connect a document

Set `url` and `title` in `dist/config.js`. The viewer accepts a normal Google Docs document URL or a published-to-web URL. A regular document retains Google's access restrictions; embedded sign-in may be blocked by browser settings, so an Open in Google Docs link is provided.

For public reading, the document owner can use Google Docs → File → Share → Publish to web, enable automatic republishing, and supply the published URL. Publishing exposes the document to the permitted publishing audience; do not publish private material unintentionally. Google may take a few minutes to show edits. The optional five-minute refresh reloads the frame and may reset its reading position. It does not verify whether the content changed.

## Git versions

Track all site source, configuration, and documentation. Commit each completed revision with a descriptive message; tag releases with increasing semantic versions. Push commits and tags to the selected remote when configured. Do not amend published commits or force-push release history. Git tracks this website's code, not edits made inside Google Docs; those remain in Google's document history.

No remote repository or deployment has been configured yet.

Google embedding documentation: https://support.google.com/docs/answer/183965
