import json
import os
from datetime import datetime, timezone
from threading import Lock
from uuid import UUID

import google.auth
from flask import Flask, abort, jsonify, request, send_from_directory
from google.auth import impersonated_credentials
from google.auth.transport.requests import AuthorizedSession, Request
from google.oauth2 import id_token
from werkzeug.exceptions import HTTPException

APP_DIR = os.path.dirname(os.path.abspath(__file__))
CLOUD_SCOPE = 'https://www.googleapis.com/auth/cloud-platform'
SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets'


def split_list(text):
    return list(dict.fromkeys(item.strip() for item in text.split(',') if item.strip()))


def records(rows, headers):
    if not rows or len(set(rows[0])) != len(rows[0]) or not set(headers).issubset(rows[0]):
        raise ValueError('Missing or duplicate workbook headers')
    return [dict(zip(rows[0], [*row, *([''] * len(rows[0]))])) for row in rows[1:] if any(row)]


class Workbook:
    def __init__(self, sheet_id, writer):
        if not sheet_id or not writer:
            raise RuntimeError('Missing workbook configuration')
        self.base = f'https://sheets.googleapis.com/v4/spreadsheets/{sheet_id}/values'
        self.writer = writer
        self.credentials = None

    def call(self, method, tab, suffix='', **kwargs):
        # All tabs passed here come from fixed server constants.
        from urllib.parse import quote
        if self.credentials is None:
            source, _ = google.auth.default(scopes=[CLOUD_SCOPE])
            self.credentials = impersonated_credentials.Credentials(
                source_credentials=source, target_principal=self.writer, target_scopes=[SHEETS_SCOPE], lifetime=900,
            )
        with AuthorizedSession(self.credentials) as session:
            response = session.request(method, f'{self.base}/{quote(tab, safe="")}{suffix}', timeout=12, **kwargs)
            response.raise_for_status()
            return response.json()

    def read(self, tab, columns):
        return self.call('GET', f"'{tab}'!A:{columns}").get('values', [])

    def append(self, tab, row):
        self.call('POST', f"'{tab}'!A:F", ':append', params={
            'valueInputOption': 'RAW', 'insertDataOption': 'INSERT_ROWS',
        }, json={'values': [row]})


def google_email(token, client_id):
    claims = id_token.verify_oauth2_token(token, Request(), client_id)
    email = claims.get('email', '').lower()
    # Google is authoritative for Gmail and Google Workspace addresses.
    if not claims.get('email_verified') or not (email.endswith('@gmail.com') or claims.get('hd')):
        raise ValueError('Use Gmail or a Google Workspace address')
    return email


def create_app(book, client_id, verify=google_email):
    if not client_id:
        raise RuntimeError('Missing GOOGLE_CLIENT_ID')
    app = Flask(__name__, static_folder=None)
    app.config['MAX_CONTENT_LENGTH'] = 8192
    write_lock = Lock()
    score_tabs = {'AT': 'Scores_AT', 'AJ': 'Scores_AJ'}
    participant_columns = ['id', 'name', 'ph no', 'email id', 'dob', 'comps']
    score_columns = ['timestamp', 'participant id', 'competition', 'revision', 'request id', 'scores']

    @app.after_request
    def protect(response):
        response.headers.update({
            'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY',
            'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
            'Content-Security-Policy': "default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; "
                "style-src 'self' https://accounts.google.com/gsi/style; frame-src https://accounts.google.com/gsi/; "
                "connect-src 'self' https://accounts.google.com/gsi/; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
        })
        return response

    @app.errorhandler(HTTPException)
    def api_error(error):
        return jsonify(error=error.description), error.code

    @app.errorhandler(Exception)
    def unavailable(error):
        app.logger.error('Portal operation failed: %s', type(error).__name__)
        return jsonify(error='The portal could not complete your request. Check the workbook setup or try again.'), 503

    @app.get('/')
    def home():
        return send_from_directory(os.path.join(APP_DIR, 'public'), 'index.html')

    @app.get('/assets/<any(app.js,style.css):name>')
    def asset(name):
        return send_from_directory(os.path.join(APP_DIR, 'public'), name)

    @app.get('/api/config')
    def config():
        return jsonify(clientId=client_id)

    def judge():
        auth = request.headers.get('Authorization', '')
        if not auth.startswith('Bearer ') or len(auth) > 4096:
            abort(401, 'Sign in with Google to continue.')
        try:
            email = verify(auth[7:], client_id)
        except (ValueError, google.auth.exceptions.GoogleAuthError):
            abort(401, 'Sign in again with your approved Gmail or Google Workspace account.')
        entries = records(book.read('Judges', 'C'), ['judge', 'email', 'comps'])
        matches = [row for row in entries if row['email'].strip().lower() == email]
        if len(matches) != 1 or matches[0]['judge'] not in score_tabs:
            abort(403, 'This account is not on the judge list.')
        row = matches[0]
        if sum(item['judge'] == row['judge'] for item in entries) != 1:
            raise ValueError('Judge labels must be unique')
        return row['judge'], split_list(row['comps'])

    def payload():
        data = request.get_json()
        if not isinstance(data, dict):
            abort(400, 'Invalid request.')
        return data

    def participants(competition):
        rows = records(book.read('Master', 'F'), participant_columns)
        ids = [row['id'] for row in rows]
        if '' in ids or len(ids) != len(set(ids)):
            raise ValueError('Participant IDs must be unique and nonempty')
        return [row for row in rows if competition in split_list(row['comps'])]

    def authorize_comp(data, comps):
        competition = data.get('competition')
        if competition not in comps:
            abort(403, 'You are not assigned to this competition.')
        return competition

    def participant(data, competition):
        match = next((row for row in participants(competition) if row['id'] == data.get('id')), None)
        if not match:
            abort(404, 'Participant not found in this competition.')
        return match

    def rules(competition):
        criteria = [row for row in records(book.read('Criteria', 'D'), ['competition', 'criterion id', 'label', 'status'])
                    if row['competition'] == competition]
        keys = [item['criterion id'] for item in criteria]
        if len(keys) < 2 or '' in keys or len(keys) != len(set(keys)) or any(not c['label'] for c in criteria):
            abort(409, 'The organizer must configure at least two unique criteria.')
        enabled = all(item['status'].strip().lower() == 'open' for item in criteria)
        return [{'key': c['criterion id'], 'label': c['label']} for c in criteria], enabled

    def history(tab, competition, pid):
        rows = records(book.read(tab, 'F'), score_columns)
        return [row for row in rows if row['participant id'] == pid and row['competition'] == competition]

    def decode(row):
        return {'revision': row['revision'], 'timestamp': row['timestamp'], 'scores': json.loads(row['scores'])}

    @app.get('/api/me')
    def me():
        label, comps = judge()
        return jsonify(judge=label, competitions=comps)

    @app.post('/api/search')
    def search():
        _, comps = judge()
        data = payload()
        competition = authorize_comp(data, comps)
        query = data.get('query')
        if not isinstance(query, str) or not 1 <= len(query.strip()) <= 100:
            abort(400, 'Enter a name or participant ID.')
        query = query.strip().casefold()
        found = [{'id': row['id'], 'name': row['name']} for row in participants(competition)
                 if query in row['name'].casefold() or query in row['id'].casefold()]
        return jsonify(results=found[:30], more=len(found) > 30)

    @app.post('/api/card')
    def card():
        label, comps = judge()
        data = payload()
        competition = authorize_comp(data, comps)
        person = participant(data, competition)
        criteria, enabled = rules(competition)
        rows = history(score_tabs[label], competition, person['id'])
        return jsonify(participant={key: person[key] for key in participant_columns}, criteria=criteria,
                       enabled=enabled, history=[decode(row) for row in reversed(rows)])

    @app.post('/api/save')
    def save():
        data = payload()
        with write_lock:
            label, comps = judge()
            competition = authorize_comp(data, comps)
            person = participant(data, competition)
            tab = score_tabs[label]
            request_id = data.get('requestId')
            try:
                if str(UUID(request_id)) != request_id:
                    raise ValueError
            except (AttributeError, ValueError, TypeError):
                abort(400, 'Invalid submission ID.')
            rows = history(tab, competition, person['id'])
            previous = next((row for row in rows if row['request id'] == request_id), None)
            if previous:
                return jsonify(saved=decode(previous))
            criteria, enabled = rules(competition)
            if not enabled:
                abort(409, 'Scoring is closed for this competition.')
            if data.get('revision') != (rows[-1]['revision'] if rows else None):
                abort(409, 'A newer scorecard exists. Reopen the participant before saving.')
            scores = data.get('scores')
            if (data.get('criteria') != criteria or not isinstance(scores, dict)
                    or set(scores) != {c['key'] for c in criteria}):
                abort(409, 'The scorecard criteria changed. Reopen the participant.')
            if any(type(value) is not int or not 0 <= value <= 10 for value in scores.values()):
                abort(400, 'Enter a whole-number score from 0 to 10 for every criterion.')
            snapshot = [{**c, 'value': scores[c['key']]} for c in criteria]
            revision = str(len(rows) + 1)
            timestamp = datetime.now(timezone.utc).isoformat(timespec='seconds')
            book.append(tab, [timestamp, person['id'], competition, revision, request_id, json.dumps(snapshot)])
            return jsonify(saved={'revision': revision, 'timestamp': timestamp, 'scores': snapshot})

    return app


def production_app():
    return create_app(Workbook(os.getenv('SPREADSHEET_ID'), os.getenv('SHEETS_WRITER_ACCOUNT')),
                      os.getenv('GOOGLE_CLIENT_ID'))
