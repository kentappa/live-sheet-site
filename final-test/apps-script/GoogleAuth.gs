const GOOGLE_FLOW_SECONDS = 300;

function googleConfig_() {
  const props = props_();
  const clientId = props.getProperty('GOOGLE_CLIENT_ID')?.trim();
  const clientSecret = props.getProperty('GOOGLE_CLIENT_SECRET')?.trim();
  if (!clientId || !clientSecret) return null;
  const redirectUri = ScriptApp.getService().getUrl();
  return redirectUri?.endsWith('/exec') ? {clientId, clientSecret, redirectUri} : null;
}

function googleStart_() {
  const config = googleConfig_();
  if (!config) fail_('Google sign-in is not configured. Use an email code instead.');
  const state = Utilities.getUuid();
  const pollSecret = Utilities.getUuid() + Utilities.getUuid();
  const verifier = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put(`google:${state}`, JSON.stringify({proof: hash_(pollSecret), verifier}), GOOGLE_FLOW_SECONDS);
  const params = {client_id: config.clientId, redirect_uri: config.redirectUri, response_type: 'code',
    scope: 'openid email', state, prompt: 'select_account', code_challenge_method: 'S256', code_challenge: hash_(verifier).replace(/=+$/, '')};
  const query = Object.entries(params).map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
  return {url: `https://accounts.google.com/o/oauth2/v2/auth?${query}`, state, pollSecret};
}

function googleCallback_(params) {
  const state = params.state;
  if (!/^[a-f0-9-]{36}$/.test(state)) return googleCallbackPage_(false);
  const cache = CacheService.getScriptCache();
  const key = `google:${state}`;
  let record;
  try {
    record = locked_(() => {
      const entry = JSON.parse(cache.get(key) || 'null');
      if (!entry?.verifier) return null;
      cache.remove(key);
      return entry;
    });
    if (!record) return googleCallbackPage_(false);
    const config = googleConfig_();
    if (!config || !params.code || params.error) throw new Error('Google authorization was not completed');
    const response = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
      method: 'post', followRedirects: false, muteHttpExceptions: true,
      payload: {code: params.code, client_id: config.clientId, client_secret: config.clientSecret,
        redirect_uri: config.redirectUri, grant_type: 'authorization_code', code_verifier: record.verifier},
    });
    if (response.getResponseCode() !== 200) throw new Error('Token exchange failed');
    const token = JSON.parse(response.getContentText()).access_token;
    if (!token) throw new Error('Missing Google access token');
    const identity = UrlFetchApp.fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: {Authorization: `Bearer ${token}`}, followRedirects: false, muteHttpExceptions: true,
    });
    if (identity.getResponseCode() !== 200) throw new Error('Google identity lookup failed');
    const user = JSON.parse(identity.getContentText());
    const email = email_(user.email);
    // Google is authoritative for Gmail and Workspace addresses, not external inboxes.
    if (user.email_verified !== true || !(email.endsWith('@gmail.com') || user.hd)) throw new Error('Email must use email-code sign-in');
    cache.put(key, JSON.stringify({proof: record.proof, email}), 120);
    return googleCallbackPage_(true);
  } catch {
    if (record) cache.put(key, JSON.stringify({proof: record.proof, failed: true}), 120);
    console.warn('Google sign-in did not complete. Check the OAuth settings or use email-code sign-in.');
    return googleCallbackPage_(false);
  }
}

function googleCallbackPage_(success) {
  const text = success ? 'Google has verified your account. Close this tab and return to the Judges Portal.'
    : 'Google sign-in could not be completed. Return to the Judges Portal and try again or use an email code.';
  return HtmlService.createHtmlOutput(`<meta name="viewport" content="width=device-width, initial-scale=1"><main style="font:1rem system-ui;padding:1rem">${text}</main>`)
    .setTitle('Judges Portal · Sign-in');
}

function googleFinish_(data) {
  if (typeof data.state !== 'string' || !/^[a-f0-9-]{36}$/.test(data.state)
      || typeof data.pollSecret !== 'string' || !/^[a-f0-9-]{72}$/.test(data.pollSecret)) fail_('Invalid Google sign-in request.');
  const cache = CacheService.getScriptCache();
  const key = `google:${data.state}`;
  const proof = hash_(data.pollSecret);
  const pending = JSON.parse(cache.get(key) || 'null');
  if (!pending || pending.proof !== proof || pending.verifier) return {pending: true};
  return locked_(() => {
    const record = JSON.parse(cache.get(key) || 'null');
    if (!record || record.proof !== proof || record.verifier) return {pending: true};
    cache.remove(key);
    if (record.failed) fail_('Google sign-in did not finish. Try again or use an email code.');
    const judge = judgeForEmail_(record.email);
    if (!judge) fail_('This Google email is not approved for judging.');
    return issueSession_(judge, record.email);
  });
}
