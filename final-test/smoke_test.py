"""Test the Apps Script app in Edge with local fakes (no Google calls)."""
import pathlib
import subprocess
import sys
import tempfile
from html.parser import HTMLParser

ROOT = pathlib.Path(__file__).resolve().parent / 'apps-script'
EDGE = sys.argv[1] if len(sys.argv) > 1 else r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'

MOCK = r'''
const sent = [];
const browserCalls = [], sheetReads = [];
let workbookOpens = 0, protectSummary = false;
const properties = new Map([['SPREADSHEET_ID', 'fixture']]);
const header = ['timestamp','participant id','competition','revision','request id','scores'];
const tabs = {
  Judges:[['judge','email','comps'],['AT','at@example.com','Dance'],['AJ','aj@example.org','Dance, Music']],
  Master:[['id','name','ph no','email id','dob','comps'],['P1','Sample Judge Entry','555','p@example.com','2000-01-01','Dance'],['P2','Music Entry','','','','Music']],
  Criteria:[['competition','criterion id','label','status'],['Dance','rhythm','Rhythm','open'],['Dance','style','Style','open']],
  Scores_AT:[header], Scores_AJ:[header],
};
const PropertiesService = {getScriptProperties: () => ({getProperty: k => properties.get(k), setProperty: (k,v) => properties.set(k,v), deleteProperty: k => properties.delete(k)})};
const SheetsFixture = {getSheetByName: tab => ({getLastRow: () => tabs[tab].length, getMaxColumns: () => 26,
  getRange: (row, col, n = 1, width = 1) => {
    const read = () => tabs[tab].slice(row-1,row-1+n).map(v => Array.from({length:width}, (_,i) => v[i+col-1] ?? ''));
    return {
      getDisplayValues: () => {sheetReads.push(tab); return read();},
      getDisplayValue: () => read()[0]?.[0] ?? '',
      isBlank: () => read().flat().every(v => v === ''),
      setNumberFormat: () => {
        const setValues = values => values.forEach((v,i) => {
          if (protectSummary && col === 7) throw new Error('protected range');
          const destination = tabs[tab][row-1+i] ??= [];
          v.forEach((value,j) => destination[col-1+j] = value);
        });
        return {setValues, setValue: value => setValues([[value]])};
      },
    };
  },
})};
const SpreadsheetApp = {openById: () => {workbookOpens++; return SheetsFixture;}, flush() {}};
const LockService = {getScriptLock: () => ({tryLock: () => true, releaseLock() {}})};
const cached = new Map();
const CacheService = {getScriptCache:()=>({get:k=>cached.get(k),put:(k,v)=>cached.set(k,v),remove:k=>cached.delete(k)})};
const ScriptApp = {getService:()=>({getUrl:()=> 'https://script.google.com/macros/s/fixture/exec'})};
const HtmlService = {createHtmlOutput:text=>({text,setTitle(){return this;}})};
let googleIdentity = {email:'at@gmail.com',email_verified:true};
const UrlFetchApp = {fetch:(url,options)=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify(url.endsWith('/token') ? {access_token:'fixture'} : googleIdentity)})};
const MailApp = {getRemainingDailyQuota: () => 100, sendEmail: (email, subject, text) => sent.push({email,text})};
const Utilities = {getUuid: () => crypto.randomUUID(), DigestAlgorithm:{SHA_256:0}, computeDigest: (_, v) => v, base64EncodeWebSafe: v => v};
const google = {script:{run:{withFailureHandler(){return this;},withSuccessHandler(fn){this.onSuccess=fn;return this;},rpc(action,data){browserCalls.push(action);const call=this.onSuccess;Promise.resolve().then(()=>call(rpc(action,data)));}}}};
'''

TEST = r'''
function check(condition, description) { if (!condition) throw new Error(description); }
const sequence = async () => {
  const wait = () => new Promise(resolve => setTimeout(resolve, 25));
  check(document.querySelector('.masthead h1').textContent === 'Judges Portal', 'portal heading was split');
  await document.querySelector('.brand-logo').decode();
  const code = (index) => sent[index].text.match(/\b[A-F0-9]{10}\b/)[0];
  const logs = [];
  const logError = console.error;
  console.error = (line) => logs.push(line);
  properties.set('SPREADSHEET_ID','https://docs.google.com/spreadsheets/d/private-id/edit');
  const invalidSetup = rpc('requestCode',{email:'at@example.com'});
  check(invalidSetup.error && !invalidSetup.error.includes('SPREADSHEET_ID'), 'setup detail exposed to visitor');
  check(logs[0].includes('SPREADSHEET_ID must be the ID only') && !logs[0].includes('private-id'), 'invalid ID diagnosis');
  properties.set('SPREADSHEET_ID','fixture');
  tabs.Judges[0][0] = 'Judge';
  rpc('requestCode',{email:'at@example.com'});
  check(logs[1].includes('Judges row 1 must be: judge | email | comps'), 'header diagnosis');
  tabs.Judges[0][0] = 'judge';
  const checkQuota = MailApp.getRemainingDailyQuota;
  MailApp.getRemainingDailyQuota = () => { throw new Error('private quota details'); };
  rpc('requestCode',{email:'at@example.com'});
  check(logs[2].includes('Check MailApp authorization') && !logs[2].includes('private quota details'), 'quota diagnosis');
  MailApp.getRemainingDailyQuota = checkQuota;
  console.error = logError;
  rpc('requestCode',{email:'unknown@example.com'});
  check(!sent.length, 'unknown email received a code');
  check(rpc('card',{}).signedOut, 'missing token accepted');
  $('email').value = 'at@example.com';
  $('email-form').requestSubmit();
  await wait();
  check(!$('code-form').hidden && sent.length === 1, 'email request UI');
  rpc('requestCode',{email:'at@example.com'});
  check(sent.length === 1, 'resend cooldown');
  check(rpc('verifyCode',{email:'at@example.com',code:code(0) === '0000000000' ? '1111111111' : '0000000000'}).error, 'wrong code accepted');
  $('code').value = code(0);
  $('code-form').requestSubmit();
  await wait();
  check(!$('workspace').hidden, 'verify code UI');
  check($('roster').querySelector('button')?.textContent === 'Sample Judge Entry' && $('roster').querySelectorAll('button').length === 1, 'competition roster should show only names');
  $('roster').querySelector('button').click();
  await wait();
  check(!$('scorecard').hidden && $('person').textContent === 'Sample Judge Entry', 'roster scorecard failed');
  const token = session.token;
  check(rpc('verifyCode',{email:'at@example.com',code:code(0)}).error, 'code reuse accepted');
  check(rpc('card',{token,competition:'Music',id:'P2'}).error, 'unassigned competition leak');
  $('query').value = 'Sample';
  browserCalls.length = sheetReads.length = workbookOpens = 0;
  $('search').requestSubmit();
  await wait();
  check(browserCalls.join() === 'search', 'single match triggered a second browser request');
  check(workbookOpens === 1 && sheetReads.join() === 'Judges,Master,Criteria,Scores_AT', 'single match re-opened or re-read the workbook');
  check(!$('cards').hidden && $('details').rows.length === 6, 'single result did not open full participant table');
  check($('details').textContent.includes('2000-01-01') && $('details').querySelector('th[scope=row]'), 'participant labels or date missing');
  check(!$('scorecard').hidden && $('criteria').querySelectorAll('input').length === 2, 'scorecard missing');
  $('criteria').querySelectorAll('input').forEach((input,i) => input.value = i * 10);
  $('scorecard').requestSubmit();
  await wait();
  check($('status').textContent.includes('Revision 1') && tabs.Scores_AT.length === 2, 'score save UI');
  check(tabs.Scores_AT[0][6] === 'score summary' && tabs.Scores_AT[1][6] === 'Rhythm: 0/10 · Style: 10/10', 'sheet score summary missing');
  const originalScores = tabs.Scores_AT[1][5];
  // Simulate a score tab saved by the old release, before column G existed.
  tabs.Scores_AT.forEach(row => row.length = 6);
  const criteria = session.card.criteria;
  const data = {token, competition:'Dance', id:'P1', revision:'1', criteria, scores:{rhythm:5,style:6}, requestId:crypto.randomUUID()};
  check(rpc('save',{...data,scores:{rhythm:11,style:6}}).error, 'invalid score accepted');

  check(rpc('save',data).saved.revision === '2', 'edit failed');
  check(tabs.Scores_AT[1][5] === originalScores && tabs.Scores_AT[1][6] === 'Rhythm: 0/10 · Style: 10/10', 'old score was not backfilled safely');
  check(tabs.Scores_AT[2][6] === 'Rhythm: 5/10 · Style: 6/10', 'new revision summary missing');
  check(rpc('save',data).saved.revision === '2' && tabs.Scores_AT.length === 3, 'duplicate submission');
  tabs.Scores_AT[0][6] = 'organizer notes';
  const occupied = {...data,requestId:crypto.randomUUID(),revision:'2'};
  const third = rpc('save',occupied);
  check(third.saved.revision === '3' && third.summaryWarning && tabs.Scores_AT[0][6] === 'organizer notes', 'occupied column prevented saving or was overwritten');
  check(rpc('save',occupied).saved.revision === '3' && tabs.Scores_AT.length === 4, 'retry duplicated an official save');
  tabs.Scores_AT[0][6] = 'score summary';
  protectSummary = true;
  const fourth = rpc('save',{...data,requestId:crypto.randomUUID(),revision:'3'});
  protectSummary = false;
  check(fourth.saved.revision === '4' && fourth.summaryWarning && JSON.parse(tabs.Scores_AT[4][5])[0].value === 5, 'protected summary blocked official score');
  tabs.Criteria[1][3]='closed';
  check(rpc('save',{...data,requestId:crypto.randomUUID(),revision:'4'}).error, 'closed event accepted score');
  rpc('requestCode',{email:'aj@example.org'});
  const ajCode = code(1);
  const saved = JSON.parse(properties.get('code:AJ'));
  properties.set('code:AJ',JSON.stringify({...saved,at:Date.now()-11*MINUTE}));
  check(rpc('verifyCode',{email:'aj@example.org',code:ajCode}).error, 'expired code accepted');
  properties.set('code:AJ',JSON.stringify({...saved,attempts:5}));
  check(rpc('verifyCode',{email:'aj@example.org',code:ajCode}).error, 'attempt cap not enforced');
  properties.set('code:AJ',JSON.stringify(saved));
  const aj = rpc('verifyCode',{email:'aj@example.org',code:ajCode});
  check(rpc('card',{token:aj.token,competition:'Dance',id:'P1'}).history.length === 0, 'another judge history leaked');
  tabs.Master.push(['P3','Sample Second','','','','Dance']);
  sheetReads.length = 0;
  $('search').requestSubmit();
  await wait();
  check(sheetReads.join() === 'Judges,Master', 'multiple results loaded score data early');
  check($('cards').hidden && $('results').querySelectorAll('button').length === 2, 'multiple results should wait for selection');
  tabs.Scores_AT[0] = ['bad header'];
  $('results').querySelector('button').click();
  await wait();
  check(!$('cards').hidden && $('details').rows.length === 6 && $('scorecard').hidden, 'broken scorecard hid participant details');
  check($('card-message').textContent.includes('Scores_AT row 1 must be'), 'scorecard setup hint missing');
  check(document.documentElement.scrollWidth <= window.innerWidth, 'layout overflow');
  $('sign-out').click();
  await wait();
  check(!$('person').textContent && rpc('card',{token}).signedOut, 'sign-out failed');
  check(!rpc('loginOptions',{}).google, 'unconfigured Google button');
  properties.set('GOOGLE_CLIENT_ID','fake-client');
  properties.set('GOOGLE_CLIENT_SECRET','fake-secret');
  tabs.Judges[1][1] = 'at@gmail.com';
  const flow = rpc('googleStart',{});
  check(rpc('googleFinish',flow).pending, 'OAuth completed before callback');
  check(doGet({parameter:{state:flow.state,code:'fixture'}}).text.includes('verified your account'), 'OAuth callback failed');
  check(rpc('googleFinish',{state:flow.state,pollSecret:crypto.randomUUID()+crypto.randomUUID()}).pending, 'OAuth flow not bound to originating browser');
  const signedIn = rpc('googleFinish',flow);
  check(signedIn.judge === 'AT' && rpc('roster',{token:signedIn.token,competition:'Dance'}).participants.length === 2, 'OAuth allowlist or roster failed');
  check(rpc('googleFinish',flow).pending, 'OAuth completion reused');
  const denied = rpc('googleStart',{});
  googleIdentity = {email:'other@gmail.com',email_verified:true};
  doGet({parameter:{state:denied.state,code:'fixture'}});
  check(rpc('googleFinish',denied).error.includes('not approved'), 'unapproved Google judge admitted');
  document.body.dataset.result='passed';
};
sequence().catch(error => {document.body.dataset.result='failed';document.body.dataset.error=error.message;});
'''


def read(name):
    return (ROOT / name).read_text(encoding='utf8')


class BalancedMarkup(HTMLParser):
    void = set('area base br col embed hr img input link meta param source track wbr'.split())

    def __init__(self):
        super().__init__()
        self.stack = []

    def handle_starttag(self, tag, attrs):
        if tag not in self.void:
            self.stack.append(tag)

    def handle_endtag(self, tag):
        if not self.stack or self.stack[-1] != tag:
            raise ValueError(f'Unexpected closing tag </{tag}> at {self.getpos()}')
        self.stack.pop()


with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
    root = pathlib.Path(folder)
    html = read('Index.html').replace("<?!= include_('Styles'); ?>", read('Styles.html'))
    html = html.replace("<?!= include_('Client'); ?>", f'<script>{MOCK}\n{read("Code.gs")}\n{read("GoogleAuth.gs")}</script>\n{read("Client.html")}\n<script>{TEST}</script>')
    markup = BalancedMarkup()
    markup.feed(html)
    markup.close()
    if markup.stack:
        raise ValueError(f'Unclosed HTML tags: {markup.stack}')
    page = root / 'smoke.html'
    page.write_text(html, encoding='utf8')
    for width in (390, 1200):
        result = subprocess.run([EDGE, '--headless', '--disable-gpu', '--no-first-run', '--dump-dom',
                                 '--virtual-time-budget=4000', f'--window-size={width},900',
                                 f'--user-data-dir={root / str(width)}', page.as_uri()],
                                capture_output=True, timeout=25, check=True)
        if b'data-result="passed"' not in result.stdout:
            print(next((line for line in result.stdout.splitlines() if line.startswith(b'<body')), result.stderr[-800:]))
            raise SystemExit('Portal smoke test failed')
        print(f'{width}px: email code, participant search, save/revise, access checks and sign-out passed')
