'use strict';

const $ = (id) => document.getElementById(id);
const session = { token: '', generation: 0, pending: false, card: null, submission: null };
const status = (message) => {
  $('status').textContent = message;
  $('status').hidden = !message;
};

function clearCard() {
  session.card = session.submission = null;
  $('cards').hidden = true;
  $('person').textContent = '';
  for (const id of ['criteria', 'revisions', 'details']) $(id).replaceChildren();
}

function reset(message = '') {
  session.generation++;
  session.token = '';
  session.pending = false;
  $('workspace').hidden = $('sign-out').hidden = true;
  $('signin').hidden = false;
  $('google-button').inert = false;
  $('query').value = '';
  $('competition').replaceChildren();
  $('results').replaceChildren();
  clearCard();
  window.google?.accounts.id.disableAutoSelect();
  status(message);
}

async function api(path, body) {
  const response = await fetch(`/api/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${session.token}`, ...(body ? {'Content-Type': 'application/json'} : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || 'Request failed. Try again.'), {code: response.status});
  return data;
}

async function run(action) {
  if (session.pending) return;
  const generation = session.generation;
  const current = () => generation === session.generation;
  session.pending = true;
  $('workspace').inert = true;
  try { await action(current); }
  catch (error) {
    if (current()) {
      if (error.code === 401 || error.code === 403 && $('workspace').hidden) reset(error.message);
      else status(error.message || 'Request failed. Try again.');
    }
  } finally {
    if (current()) session.pending = false;
    if (!session.pending) $('workspace').inert = false;
  }
}

async function start() {
  try {
    const response = await fetch('/api/config');
    const { clientId } = await response.json();
    if (!response.ok || !clientId || !window.google?.accounts.id) throw new Error();
    google.accounts.id.initialize({client_id: clientId, callback: ({credential}) => {
      reset();
      session.token = credential;
      $('google-button').inert = true;
      status('Checking judge access…');
      run(async (current) => {
        try {
          const data = await api('me');
          if (!current()) return;
          $('judge').textContent = `JUDGE ${data.judge}`;
          for (const name of data.competitions) $('competition').add(new Option(name, name));
          $('signin').hidden = true;
          $('workspace').hidden = $('sign-out').hidden = false;
          $('search').querySelector('button').disabled = !data.competitions.length;
          status(data.competitions.length ? '' : 'No competitions are assigned to this account yet.');
        } finally {
          if (current()) $('google-button').inert = false;
        }
      });
    }});
    google.accounts.id.renderButton($('google-button'), {theme: 'outline', size: 'large'});
  } catch {
    status('Google sign-in could not load. Reload the page or contact your event organizer.');
  }
}

function renderHistory(history) {
  $('history').hidden = !history.length;
  $('revisions').replaceChildren();
  for (const entry of history) {
    const item = document.createElement('li');
    const time = new Date(entry.timestamp).toLocaleString();
    item.textContent = `Revision ${entry.revision} · ${time} — ${entry.scores.map(s => `${s.label}: ${s.value}/10`).join(', ')}`;
    $('revisions').append(item);
  }
}

function renderCard(data, competition) {
  session.card = {...data, competition};
  $('person').textContent = data.participant.name;
  for (const [key, label] of [['id', 'Participant ID'], ['ph no', 'Phone'], ['email id', 'Email'], ['dob', 'Date of birth'], ['comps', 'Competitions']]) {
    const term = document.createElement('dt');
    const value = document.createElement('dd');
    term.textContent = label;
    value.textContent = data.participant[key] || 'Not provided';
    $('details').append(term, value);
  }
  const previous = new Map(data.history[0]?.scores.map(s => [s.key, s.value]) ?? []);
  data.criteria.forEach((criterion, index) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'number';
    input.inputMode = 'numeric';
    input.min = '0'; input.max = '10'; input.step = '1'; input.required = true;
    input.name = `score-${index}`;
    if (previous.has(criterion.key)) input.value = previous.get(criterion.key);
    label.append(criterion.label, input);
    $('criteria').append(label);
  });
  $('marking').disabled = !data.enabled;
  renderHistory(data.history);
  $('cards').hidden = false;
  status(data.enabled ? `Scorecard opened for ${data.participant.name}.` : 'Scoring is closed. Saved scores are read-only.');
  $('cards').scrollIntoView({block: 'start'});
}

$('sign-out').addEventListener('click', () => reset('Signed out.'));
$('competition').addEventListener('change', () => {
  clearCard();
  $('results').replaceChildren();
  status('');
});
$('search').addEventListener('submit', (event) => {
  event.preventDefault();
  const competition = $('competition').value;
  const query = $('query').value.trim();
  run(async (current) => {
    clearCard();
    $('results').replaceChildren();
    status('Searching…');
    const data = await api('search', {competition, query});
    if (!current()) return;
    for (const match of data.results) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.textContent = `${match.name} · ${match.id}`;
      button.addEventListener('click', () => run(async (isCurrent) => {
        clearCard();
        status('Opening scorecard…');
        const card = await api('card', {competition, id: match.id});
        if (isCurrent()) renderCard(card, competition);
      }));
      item.append(button);
      $('results').append(item);
    }
    status(data.more ? 'Showing the first 30 matches. Refine your search to find more.' : `${data.results.length} match${data.results.length === 1 ? '' : 'es'}.`);
  });
});
$('scorecard').addEventListener('submit', (event) => {
  event.preventDefault();
  const card = session.card;
  if (!card || !card.enabled) return;
  const scores = Object.fromEntries(card.criteria.map((c, i) => [c.key, $('scorecard').elements.namedItem(`score-${i}`).valueAsNumber]));
  const signature = JSON.stringify(scores);
  if (session.submission?.signature !== signature) session.submission = {signature, id: crypto.randomUUID()};
  run(async (current) => {
    status('Saving scorecard…');
    const data = await api('save', {id: card.participant.id, competition: card.competition, criteria: card.criteria,
      revision: card.history[0]?.revision ?? null, requestId: session.submission.id, scores});
    if (!current()) return;
    card.history.unshift(data.saved);
    session.submission = null;
    renderHistory(card.history);
    status(`Scorecard saved. Revision ${data.saved.revision}.`);
  });
});
start();
