# Test 2 · Username-only Sheet viewer

GitHub Pages hosts the [Test 2 page](https://kentappa.github.io/live-sheet-site/test-2/). Google Apps Script reads the selected tab as the workbook owner. The workbook is not published or served by GitHub. Entering a username is **not authentication**: anyone who knows or guesses an allowed username can view its tab. Use only non-sensitive data and publish only the four intended tabs through this app.

## Connect the workbook

1. Create a **separate** Google Sheet, keep sharing set to **Restricted**, and do not use **Publish to web**. Create four tabs named `AT`, `VJ`, `VD`, and `AD`. The lookup ignores username case and surrounding spaces, but the actual tab names must match. Prefer a dedicated Google account with access only to the test workbook if practical.
2. As the workbook owner, create a new project at <https://script.google.com/>. Copy `apps-script/Code.gs` into `Code.gs` and add an HTML file called `Index` with the contents of `apps-script/Index.html`.
3. In **Project Settings**, turn on **Show "appsscript.json" manifest file in editor**, then copy `apps-script/appsscript.json` into the manifest. This enables the advanced Google Sheets service and requests read-only access. If your Apps Script project uses a manually linked Google Cloud project, also enable the Google Sheets API in that Cloud project. Under **Script properties**, add `SPREADSHEET_ID` with the value between `/d/` and `/edit` in the workbook URL. Keep that value in Google, not Git.
4. Choose **Deploy → New deployment → Web app**. Set **Execute as** to **Me** and **Who has access** to **Anyone** (anonymous). Authorize the read-only access. If your Google Workspace does not offer anonymous deployment, ask the administrator or use an account that permits it; do not publish the workbook as a workaround.
5. Open the deployed `/exec` URL in a private browser window. Test all four usernames and one invalid username. Put only the public `/exec` URL in `site/config.js`, then commit and push. Use the **open it in a new tab** link if a browser blocks the embedded app.

The viewer reads current display values on each submission, up to the first 500 rows and 30 columns. Workbook edits don’t require a website release. To publish a backend code change, update the Apps Script files and choose **Deploy → Manage deployments → Edit → New version** to keep the same `/exec` URL. Keep deployment credentials out of GitHub.
