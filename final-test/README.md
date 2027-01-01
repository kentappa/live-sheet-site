# Final Test · Judges Portal

A separate, responsive judges app for the same restricted Google workbook. GitHub stores the source, not the workbook or the running portal. Deploy this service independently of the public GitHub Pages viewer.

## 1. Get the workbook ready

**Before adding real participant data:** keep general access **Restricted**, stop **Publish to web** for the workbook, and disable the old anonymous Test 2 Apps Script deployment if it still points to this workbook. Check the old published URL and anonymous `/exec` URL in an incognito window. If the original public viewer needs to stay online, give it a separate workbook with public-only data. Don't share this workbook directly with judges.

Create the following tabs. Paste the header lines into row 1, starting at A1 (the separators are tabs):

**Master**

```text
id	name	ph no	email id	dob	comps
```

Use a unique, stable `id` for every participant, e.g. `P001`. Format IDs and phone numbers as plain text to preserve leading zeroes. Put all competitions in the `comps` cell, e.g. `Dance, Music`. Competition names must match `Judges` and `Criteria` exactly; don't use commas within a competition name. Use an unambiguous date format, e.g. `2000-12-31`.

**Judges**

```text
judge	email	comps
```

Add one row for `AT` and one for `AJ`. Enter their real Gmail or Google Workspace email and their comma-separated competition assignments. Each judge label and email must be unique. Judges don't enter `AT` or `AJ` to log in; these are internal labels. Personal non-Gmail addresses without a Workspace account aren't supported by this verification policy.

**Criteria**

```text
competition	criterion id	label	status
```

Add at least two rows per competition. For example: `Dance` / `rhythm` / `Rhythm` / `open`. Assign a unique stable criterion ID within each competition. Scores are integers from 0–10. Add rows to add criteria, edit labels to rename them, or remove rows to retire criteria. Use a **new ID** if a criterion changes meaning. Set any criterion status for a competition to `closed` to stop score writes while leaving its scores visible. All criteria must be `open` to score.

**Scores_AT** and **Scores_AJ** (both need the same headers)

```text
timestamp	participant id	competition	revision	request id	scores
```

Leave the rows beneath the headers empty. Don't reuse Test 2's `AT` tab or manually sort, overwrite, or delete score rows. The app appends each revision and retains the labels used at the time of scoring.

## 2. Configure Google Cloud

1. Create or select a Google Cloud project with billing, then enable Cloud Run, Cloud Build, Artifact Registry, Google Sheets API, and IAM Service Account Credentials API. Use Cloud billing alerts and check your quota before the event.
2. Create two service accounts: a Cloud Run runtime account and a separate Sheets writer account. Share **only this private workbook** with the Sheets writer as **Editor**. On the writer account, grant the runtime account **Service Account Token Creator**. No downloaded service-account keys are needed.
3. Create a web OAuth client under [Google Auth Platform](https://console.cloud.google.com/auth/overview). Use an external audience so personal Gmail accounts can sign in. Add both judges as Google OAuth test users if the app is in testing mode. The portal only requests Google sign-in; workbook access comes from the separate writer account.
4. Deploy this directory (`final-test`) to Cloud Run from source or via its `Dockerfile`. Set `GOOGLE_CLIENT_ID` (the web OAuth client ID), `SPREADSHEET_ID` (part of the workbook URL between `/d/` and `/edit`), and `SHEETS_WRITER_ACCOUNT` (the writer account's email) as service configuration, not in Git. Use the runtime account created in step 2. Allow unauthenticated access to the **Cloud Run service** so browsers can load the sign-in page; the app denies data requests without an approved Google account.
5. Set **maximum instances to 1** at the service level and **concurrency to 1**. Run one worker as in the supplied Dockerfile. This test setup serializes writes in one process and is subject to Google Sheets API quotas. Sheets does not provide transactional row locking; don't split traffic between revisions, or roll out updates while judges are scoring. Before a larger event, use a transactional datastore if simultaneous writers or stricter audit guarantees are needed.
6. In the OAuth client's **Authorized JavaScript origins**, add the exact HTTPS origin from Cloud Run, without a path or trailing slash. Open that URL in a private browser and sign in with each test account.

## 3. Test before judging

With synthetic entries, test these flows on a laptop and a phone: search by name and ID, check all six participant fields, switch competitions, save 0 and 10, revise a score, and close a competition. Verify that a third email is denied and that a judge can't open an unassigned competition or see the other judge's history. Restarting a browser or signing out clears the credentials and participant data from the app.

The repository's automated tests exercise the API against a mocked workbook and identity verifier. Run `pip install -r requirements.txt` and `python -m unittest -v` from this directory. A successful mock test does not verify your real OAuth or Google Sheets setup.
