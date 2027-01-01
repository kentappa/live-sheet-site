# Final Test · Judges Portal

The app runs entirely in Google Apps Script, with no Cloud Run, billing account, or extra hosting provider. Email-code sign-in needs no OAuth client setup; Google account sign-in is optional. Judges use their existing email inboxes (Gmail is not required). GitHub is the source and version history; it does not host the live participant data or portal. Free Apps Script has daily send and execution quotas, so use sample data first and confirm the owner's quota before the event.

## 1. Prepare the workbook

**Before adding real participant data:** keep the workbook **Restricted**, stop **Publish to web**, and disable the old Test 2 deployment if it points to this workbook. Check the old public URLs in an incognito window. If you need to keep the original public viewer, move it to a separate workbook containing public-only data. Do not share this restricted workbook directly with judges.

Use these tabs and header rows (paste the tab-separated headers into A1):

**Master**

```text
id	name	ph no	email id	dob	comps
```

Use unique, stable IDs like `P001`, and format IDs and phone numbers as plain text. Put multiple competitions in the same `comps` cell, e.g. `Dance, Music`. Competition names must match `Judges` and `Criteria` exactly. Use unambiguous dates such as `2000-12-31`.

**Judges**

```text
judge	email	comps
```

Add one row for `AT` and one for `AJ` with an email address each judge controls and their assigned competitions. Use ordinary email addresses, not group addresses or aliases that deliver to multiple people. Each label and email must be unique.

**Criteria**

```text
competition	criterion id	label	status
```

Add at least two rows per competition, e.g. `Dance` / `rhythm` / `Rhythm` / `open`. Each criterion needs a unique stable ID within its competition. Add rows to add criteria, edit labels to rename them, or remove rows to retire them. Use a new ID if a criterion changes meaning. Set a criterion status to `closed` to stop score writes for the whole competition. Scores are whole numbers from 0 to 10.

**Scores_AT** and **Scores_AJ** (same header line for both)

```text
timestamp	participant id	competition	revision	request id	scores
```

For a new workbook, leave the rows below the headers empty. Leave column G available: the first new score saved to each tab creates a `score summary` column and fills it for past scores. If column G is occupied or the summary cannot be written, the official score still saves. For example: `Rhythm: 8/10 · Technique: 9/10`. You can hide column F (`scores`) if you prefer, but don't delete it; the portal uses it for score history. Do not manually sort or overwrite the score rows, or use Test 2's `AT` tab for score data.

## 2. Deploy Apps Script

1. Sign in to [script.google.com](https://script.google.com/) with the account that owns the workbook. Click **New project** and name it **Final Test Judges Portal**. **Do not reuse the Test 2 script project.**
2. In the Editor, replace the default `Code.gs` with the repository's [`Code.gs`](apps-script/Code.gs). Use **+ → Script** to create `GoogleAuth` and paste [`GoogleAuth.gs`](apps-script/GoogleAuth.gs). Use **+ → HTML** to create three HTML files named **Index**, **Client**, and **Styles**, then paste the matching [`Index.html`](apps-script/Index.html), [`Client.html`](apps-script/Client.html), and [`Styles.html`](apps-script/Styles.html) into them.
3. In **Project Settings** (gear icon), enable **Show “appsscript.json” manifest file in editor**. Under **Script properties**, add `SPREADSHEET_ID` and set it to the section of the workbook URL between `/d/` and `/edit`. Keep the workbook ID in Apps Script; don't put it in GitHub.
4. Back in the Editor, paste the repository's [`appsscript.json`](apps-script/appsscript.json) into the manifest and save all files. The owner grants spreadsheet access to save scores and permission to send sign-in emails.
5. Choose **Deploy → New deployment → Web app**. Set **Execute as: Me** and **Who has access: Anyone**. Authorize it with the workbook owner's account. This makes only the sign-in page public, not the workbook. If an organization account does not permit **Anyone** deployments, check with your administrator or deploy from an account that allows them. Use the default Apps Script-managed project; do not create or link a Google Cloud project.
6. Copy the `/exec` URL and open it in an incognito window. Enter the email for `AT`, check the inbox and spam folder, and paste the code. Repeat for `AJ`. Give judges the `/exec` URL directly. For future code updates, use **Deploy → Manage deployments → Edit → New version** to keep the same URL.

## Optional: enable Continue with Google

1. In [Google Auth Platform](https://console.cloud.google.com/auth/overview), select or create a Cloud project for an OAuth client. No billing, hosted service, or Sheets API is needed for this client. Keep your Apps Script project on its existing managed project; don't link it to the OAuth client's project.
2. Set the app's audience to **External** for personal Gmail accounts. If the OAuth app is in testing, add the judges as test users. Create a **Web application** client and add the exact deployed Apps Script `/exec` URL under **Authorized redirect URIs** (not JavaScript origins).
3. In the Final Test Apps Script **Project Settings → Script properties**, add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` from the OAuth client. Never put the secret in Git or HTML. Redeploy the updated files as a **New version** and approve the external-request permission if prompted. Check with the same `/exec` URL that was registered as the redirect URI.
4. Test in a private window: click **Continue with Google**, open the Google sign-in link, choose an approved Gmail or Google Workspace account, then return to the portal. The `Judges` tab still controls who is allowed. Non-Gmail addresses that Google does not host should use the email-code option. Remove either property to hide the Google option again.

## 3. Test before using real data

Use sample participants. Verify that an unapproved email never receives a code, each judge sees only assigned competitions and their own scores, and score revisions stay in history. Try on a phone and a laptop. Codes expire after 10 minutes and allow at most five attempts. The app waits at least two minutes between emails to a judge and caps sends at ten per rolling 24-hour window per judge, subject to the owner's Apps Script email quota. A login lasts up to four hours; signing in again replaces the previous session. Judges should sign out on shared devices.

Run `python smoke_test.py` from `final-test/` with Microsoft Edge installed (or pass its executable path). Local mock tests exercise code delivery, verification and score handling without sending email or touching a real workbook. They do not replace testing the deployed `/exec` with sample data.
