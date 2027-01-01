# Changelog

## 1.4.1

- Fix malformed portal markup that prevented Apps Script from serving the page. Embed the circular logo as an image and check the assembled HTML in the smoke test.

## 1.4.0

- Simplify the Judges Portal header and add the circular foundation mark.
- List participant names by competition while keeping search and individual scorecards.
- Offer optional Google account sign-in alongside email codes.

## 1.3.5

- Save official scores even when the optional summary column is occupied, protected, or unavailable.

## 1.3.4

- Add a readable score summary to both judge tabs and fill it for existing scores without changing the original score history.

## 1.3.3

- Return a single participant match with its scorecard in one request, without reading the judge and participant sheets twice.
- Reuse the workbook and sheet handles within a request without caching private records between requests.

## 1.3.2

- Open single participant matches automatically and show all profile fields in a labeled table.
- Show scorecard setup problems next to the profile instead of hiding the whole card.

## 1.3.1

- Log actionable workbook and email setup failures for Final Test without exposing private values to visitors or logs.

## 1.3.0

- Run Final Test entirely on Google Apps Script instead of Cloud Run.
- Verify judges by one-time email codes and preserve competition access controls and score history.

## 1.2.0

- Add Final Test, a separate Google-authenticated judges portal with competition-scoped participant search and configurable scorecards.
- Save judging revisions in private AT and AJ score tabs without changing the existing GitHub Pages sites.

## 1.1.1

- Fix Test 2's read-only permission mismatch by using the advanced Google Sheets service.

## 1.1.0

- Add a separate `/test-2/` viewer with username lookup for `AT`, `VJ`, `VD`, and `AD`.
- Keep the workbook private and read the selected tab with Google Apps Script. The lookup is not authentication and requires an owner-deployed web app.

## 1.0.1

- Load the selected published Sheet tab directly instead of relying on Google's nested viewer.
- Request a fresh embed URL on every refresh and explain how to check for publication delays.

## 1.0.0

- Package only `live-doc-site/dist` for GitHub Pages on pushes to `main` and manual deployments.

## 0.2.0

- Connect the public Sheet1 tab and retain Google Docs support.
- Refresh every five minutes while visible and when returning to the tab, unless paused.

## 0.1.0

- Initial responsive document viewer, URL validation, direct-open fallback, manual refresh, and optional five-minute refresh.
- Document connection pending the owner's URL and access requirements.
