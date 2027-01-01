const SCORE_TABS = new Map([['AT', 'Scores_AT'], ['AJ', 'Scores_AJ']]);
const PARTICIPANT_HEADERS = ['id', 'name', 'ph no', 'email id', 'dob', 'comps'];
const SCORE_HEADERS = ['timestamp', 'participant id', 'competition', 'revision', 'request id', 'scores'];
const MINUTE = 60000;
let workbookForRequest;
const sheetsForRequest = new Map();

function doGet(event) {
  if (event?.parameter?.state) return googleCallback_(event.parameter);
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle('Final Test · Judges Portal')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function include_(file) { return HtmlService.createHtmlOutputFromFile(file).getContent(); }

// This is the only callable API. The helpers ending in _ are private to Apps Script.
function rpc(action, data) {
  try {
    data = data && typeof data === 'object' ? data : {};
    if (action === 'loginOptions') return {google: Boolean(googleConfig_())};
    if (action === 'googleStart') return googleStart_();
    if (action === 'googleFinish') return googleFinish_(data);
    if (action === 'requestCode') return requestCode_(data);
    if (action === 'verifyCode') return verifyCode_(data);
    if (action === 'signOut') return signOut_(data.token);
    if (action === 'save') return locked_(() => save_(judge_(data.token), data));
    const judge = judge_(data.token);
    if (action === 'me') return profile_(judge);
    if (action === 'search') return search_(judge, data);
    if (action === 'roster') return roster_(judge, data);
    if (action === 'card') return card_(judge, data);
    fail_('Invalid request.');
  } catch (error) {
    if (error.publicMessage) return {error: error.publicMessage, signedOut: error.signedOut};
    console.error('Portal request failed: ' + (error.setupHint || 'Unexpected Apps Script error.'));
    return {error: 'The portal could not complete your request. Try again or contact the organizer.'};
  } finally {
    workbookForRequest = undefined;
    sheetsForRequest.clear();
  }
}

function fail_(message, signedOut = false) {
  throw Object.assign(new Error(message), {publicMessage: message, signedOut});
}

function locked_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) fail_('The portal is busy. Please try again.');
  try { return fn(); } finally { lock.releaseLock(); }
}

function props_() { return PropertiesService.getScriptProperties(); }

function setupError_(hint) {
  return Object.assign(new Error('Portal setup error'), {setupHint: hint});
}

function sheet_(tab) {
  if (sheetsForRequest.has(tab)) return sheetsForRequest.get(tab);
  if (!workbookForRequest) {
    const id = (props_().getProperty('SPREADSHEET_ID') || '').trim();
    if (!id) throw setupError_('SPREADSHEET_ID is missing in Script properties.');
    if (!/^[A-Za-z0-9_-]+$/.test(id)) throw setupError_('SPREADSHEET_ID must be the ID only, not the full URL.');
    try {
      workbookForRequest = SpreadsheetApp.openById(id);
    } catch {
      throw setupError_('Could not open the workbook. Check the spreadsheet ID, owner access, and spreadsheet permission.');
    }
  }
  const sheet = workbookForRequest.getSheetByName(tab);
  if (!sheet) throw setupError_(`Workbook tab missing: ${tab}.`);
  sheetsForRequest.set(tab, sheet);
  return sheet;
}

function records_(tab, columns) {
  const sheet = sheet_(tab);
  const count = sheet.getLastRow();
  const headerError = () => setupError_(`${tab} row 1 must be: ${columns.join(' | ')}.`);
  if (!count) throw headerError();
  let values;
  try {
    values = sheet.getRange(1, 1, count, columns.length).getDisplayValues();
  } catch {
    throw setupError_(`Could not read workbook tab: ${tab}.`);
  }
  const [headers, ...rows] = values;
  if (!columns.every((column, i) => headers[i] === column)) throw headerError();
  return rows.filter(row => row.some(Boolean)).map(row => Object.fromEntries(headers.map((h, i) => [h, row[i]])));
}

function list_(value) { return [...new Set(value.split(',').map(item => item.trim()).filter(Boolean))]; }
function email_(value) { return typeof value === 'string' && value.length <= 254 ? value.toLowerCase().trim() : ''; }
function judgeForEmail_(email) {
  if (!email) return null;
  const rows = records_('Judges', ['judge', 'email', 'comps']);
  const found = rows.filter(row => email_(row.email) === email);
  if (found.length !== 1 || !SCORE_TABS.has(found[0].judge) || rows.filter(r => r.judge === found[0].judge).length !== 1) return null;
  return found[0];
}

function hash_(value) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value));
}
function state_(key) { return JSON.parse(props_().getProperty(key) || 'null'); }
function store_(key, value) { props_().setProperty(key, JSON.stringify(value)); }

function requestCode_(data) {
  const email = email_(data.email);
  const judge = judgeForEmail_(email);
  const result = {sent: true};
  if (!judge) return result;
  const code = locked_(() => {
    const now = Date.now();
    const key = 'code:' + judge.judge;
    const previous = state_(key);
    const windowStart = previous && now - previous.windowStart < 24 * 60 * MINUTE ? previous.windowStart : now;
    const sent = previous && windowStart === previous.windowStart ? previous.sent : 0;
    if ((previous && now - previous.at < 2 * MINUTE) || sent >= 10) return '';
    let quota;
    try {
      quota = MailApp.getRemainingDailyQuota();
    } catch {
      throw setupError_('Could not check email quota. Check MailApp authorization for the deployment owner.');
    }
    if (quota < 1) {
      console.warn('Sign-in email not sent: daily Apps Script email quota is exhausted.');
      return '';
    }
    const code = (Utilities.getUuid().slice(0, 8) + Utilities.getUuid().slice(0, 2)).toUpperCase();
    const salt = Utilities.getUuid();
    store_(key, {email, windowStart, sent: sent + 1, at: now, attempts: 0, salt, digest: hash_(salt + code)});
    return code;
  });
  if (code) {
    try {
      MailApp.sendEmail(email, 'Final Test · Your sign-in code',
        `Your Judges Portal sign-in code is ${code}. It expires in 10 minutes and can be used once. If you did not request it, ignore this email.`);
    } catch (error) {
      console.error('Sign-in email could not be sent.');
    }
  }
  return result;
}

function verifyCode_(data) {
  const email = email_(data.email);
  const code = typeof data.code === 'string' ? data.code.trim().toUpperCase() : '';
  const judge = judgeForEmail_(email);
  const invalid = () => fail_('Code invalid or expired. Check your inbox or request a new code.');
  if (!judge || !/^[A-F0-9]{10}$/.test(code)) invalid();
  return locked_(() => {
    const key = 'code:' + judge.judge;
    const record = state_(key);
    const now = Date.now();
    if (!record || !record.digest || record.email !== email || now - record.at >= 10 * MINUTE || record.attempts >= 5) invalid();
    record.attempts++;
    if (record.digest !== hash_(record.salt + code)) {
      store_(key, record);
      invalid();
    }
    delete record.digest;
    delete record.salt;
    store_(key, record);
    return issueSession_(judge, email);
  });
}

function issueSession_(judge, email) {
  const secret = Utilities.getUuid() + Utilities.getUuid();
  store_('session:' + judge.judge, {email, digest: hash_(secret), until: Date.now() + 4 * 60 * MINUTE});
  return {...profile_(judge), token: judge.judge + '.' + secret};
}

function session_(token) {
  if (typeof token !== 'string' || !/^(AT|AJ)\.[a-f0-9-]{72}$/.test(token)) return null;
  const [label, secret] = token.split('.');
  const key = 'session:' + label;
  const state = state_(key);
  return state && state.until > Date.now() && state.digest === hash_(secret) ? {key, state, label} : null;
}

function signOut_(token) {
  return locked_(() => {
    const session = session_(token);
    if (session) props_().deleteProperty(session.key);
    return {signedOut: true};
  });
}

function judge_(token) {
  const session = session_(token);
  const judge = session && judgeForEmail_(session.state.email);
  if (!judge || judge.judge !== session.label) fail_('Sign in again to continue.', true);
  return judge;
}

function profile_(judge) { return {judge: judge.judge, competitions: list_(judge.comps)}; }

function competition_(judge, data) {
  if (!list_(judge.comps).includes(data.competition)) fail_('You are not assigned to this competition.');
  return data.competition;
}

function participants_(competition) {
  const rows = records_('Master', PARTICIPANT_HEADERS);
  const ids = rows.map(row => row.id);
  if (ids.includes('') || new Set(ids).size !== ids.length) throw new Error('Invalid participant IDs');
  return rows.filter(row => list_(row.comps).includes(competition));
}

function participant_(competition, id) {
  const row = participants_(competition).find(person => person.id === id);
  if (!row) fail_('Participant not found in this competition.');
  return row;
}

function roster_(judge, data) {
  const competition = competition_(judge, data);
  return {participants: participants_(competition)
    .map(({id, name}) => ({id, name}))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))};
}

function search_(judge, data) {
  const competition = competition_(judge, data);
  const query = typeof data.query === 'string' ? data.query.trim().toLowerCase() : '';
  if (!query || query.length > 100) fail_('Enter a name or participant ID.');
  const matches = participants_(competition).filter(row => [row.id, row.name].some(value => value.toLowerCase().includes(query)));
  return {
    results: matches.slice(0, 30).map(({id, name}) => ({id, name})),
    more: matches.length > 30,
    card: matches.length === 1 ? participantCard_(judge, competition, matches[0]) : null,
  };
}

function rules_(competition) {
  const rows = records_('Criteria', ['competition', 'criterion id', 'label', 'status']).filter(row => row.competition === competition);
  const criteria = rows.map(row => ({key: row['criterion id'], label: row.label}));
  if (criteria.length < 2 || criteria.some(c => !c.key || !c.label) || new Set(criteria.map(c => c.key)).size !== criteria.length) {
    fail_('The organizer must configure at least two unique criteria.');
  }
  return {criteria, enabled: rows.every(row => row.status.trim().toLowerCase() === 'open')};
}

function history_(judge, competition, id) {
  return records_(SCORE_TABS.get(judge.judge), SCORE_HEADERS)
    .filter(row => row['participant id'] === id && row.competition === competition);
}
function decode_(row) { return {revision: row.revision, timestamp: row.timestamp, scores: JSON.parse(row.scores)}; }

function card_(judge, data) {
  const competition = competition_(judge, data);
  return participantCard_(judge, competition, participant_(competition, data.id));
}

function participantCard_(judge, competition, participant) {
  try {
    const rules = rules_(competition);
    return {participant, ...rules, history: history_(judge, competition, participant.id).reverse().map(decode_)};
  } catch (error) {
    const hint = error.publicMessage || error.setupHint || 'Check that your judge’s score tab exists and its saved rows are intact.';
    console.warn('Scorecard unavailable: ' + hint);
    return {participant, criteria: [], enabled: false, history: [], scorecardIssue: hint};
  }
}

function save_(judge, data) {
  const competition = competition_(judge, data);
  const participant = participant_(competition, data.id);
  if (typeof data.requestId !== 'string' || !/^[a-f0-9-]{36}$/.test(data.requestId)) fail_('Invalid submission ID.');
  const rows = history_(judge, competition, participant.id);
  const previous = rows.find(row => row['request id'] === data.requestId);
  if (previous) return {saved: decode_(previous)};
  const {criteria, enabled} = rules_(competition);
  if (!enabled) fail_('Scoring is closed for this competition.');
  if (data.revision !== (rows.length ? rows[rows.length - 1].revision : null)) fail_('A newer scorecard exists. Reopen the participant.');
  const scores = data.scores;
  const sameCriteria = Array.isArray(data.criteria) && data.criteria.length === criteria.length
    && criteria.every((c, i) => c.key === data.criteria[i]?.key && c.label === data.criteria[i]?.label);
  if (!sameCriteria || !scores || typeof scores !== 'object'
      || Object.keys(scores).length !== criteria.length || criteria.some(c => !Object.prototype.hasOwnProperty.call(scores, c.key))) {
    fail_('The scorecard criteria changed. Reopen the participant.');
  }
  if (criteria.some(c => !Number.isInteger(scores[c.key]) || scores[c.key] < 0 || scores[c.key] > 10)) {
    fail_('Enter a whole-number score from 0 to 10 for every criterion.');
  }
  const value = {revision: String(rows.length + 1), timestamp: new Date().toISOString(), scores: criteria.map(c => ({...c, value: scores[c.key]}))};
  const sheet = sheet_(SCORE_TABS.get(judge.judge));
  const lastRow = sheet.getLastRow();
  const range = sheet.getRange(lastRow + 1, 1, 1, SCORE_HEADERS.length);
  range.setNumberFormat('@').setValues([[value.timestamp, literal_(participant.id), literal_(competition), value.revision,
    data.requestId, JSON.stringify(value.scores)]]);
  // Save the official revision before touching the optional display column.
  SpreadsheetApp.flush();
  return {saved: value, summaryWarning: !writeScoreSummary_(sheet, lastRow, value.scores)};
}

function writeScoreSummary_(sheet, lastRow, scores) {
  try {
    if (!initScoreSummary_(sheet, lastRow)) return false;
    sheet.getRange(lastRow + 1, SCORE_HEADERS.length + 1).setNumberFormat('@').setValue(scoreSummary_(scores));
    SpreadsheetApp.flush();
    return true;
  } catch {
    console.warn('Score saved; could not update the optional score summary column.');
    return false;
  }
}

function initScoreSummary_(sheet, lastRow) {
  const column = SCORE_HEADERS.length + 1;
  if (sheet.getMaxColumns() < column) sheet.insertColumnAfter(column - 1);
  const header = 'score summary';
  if (sheet.getRange(1, column).getDisplayValue() === header) return true;
  const target = sheet.getRange(1, column, lastRow, 1);
  if (!target.isBlank()) {
    console.warn('Score saved; column G is already in use, so no score summary was written.');
    return false;
  }
  const summaries = [[header]];
  if (lastRow > 1) {
    for (const [raw] of sheet.getRange(2, column - 1, lastRow - 1, 1).getDisplayValues()) {
      let summary = '';
      try { summary = scoreSummary_(JSON.parse(raw)); } catch { /* Leave invalid legacy data untouched. */ }
      summaries.push([summary]);
    }
  }
  target.setNumberFormat('@').setValues(summaries);
  return true;
}

function scoreSummary_(scores) {
  if (!Array.isArray(scores)) return '';
  return literal_(scores.filter(score => score && typeof score.label === 'string' && Number.isInteger(score.value))
    .map(score => `${score.label}: ${score.value}/10`).join(' · '));
}

function literal_(value) { return /^[=']/.test(value) ? "'" + value : value; }
