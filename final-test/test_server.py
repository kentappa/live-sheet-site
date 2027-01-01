import unittest
from copy import deepcopy
from uuid import uuid4

from server import create_app


class SampleWorkbook:
    def __init__(self):
        headers = ['timestamp', 'participant id', 'competition', 'revision', 'request id', 'scores']
        self.tabs = {
            'Judges': [['judge', 'email', 'comps'], ['AT', 'at@example.com', 'Dance'], ['AJ', 'aj@example.com', 'Dance, Music']],
            'Criteria': [['competition', 'criterion id', 'label', 'status'], ['Dance', 'rhythm', 'Rhythm', 'open'],
                         ['Dance', 'technique', 'Technique', 'open'], ['Music', 'pitch', 'Pitch', 'open'],
                         ['Music', 'timing', 'Timing', 'open']],
            'Master': [['id', 'name', 'ph no', 'email id', 'dob', 'comps'],
                       ['P01', 'Sample Person', '555-0123', 'example@example.com', '2000-01-01', 'Dance, Music'],
                       ['P02', 'Music Only', '', '', '', 'Music']],
            'Scores_AT': [headers], 'Scores_AJ': [headers.copy()],
        }

    def read(self, tab, _columns):
        return deepcopy(self.tabs[tab])

    def append(self, tab, row):
        self.tabs[tab].append(row)


class PortalTests(unittest.TestCase):
    def setUp(self):
        self.book = SampleWorkbook()
        self.client = create_app(self.book, 'fixture', lambda token, _: f'{token}@example.com').test_client()
        self.person = {'competition': 'Dance', 'id': 'P01'}

    def post(self, path, data, judge='at'):
        return self.client.post(f'/api/{path}', json=data, headers={'Authorization': f'Bearer {judge}'})

    def card(self, judge='at'):
        return self.post('card', self.person, judge).get_json()

    def submission(self, **changes):
        return {**self.person, 'criteria': self.card()['criteria'], 'revision': None, 'requestId': str(uuid4()),
                'scores': {'rhythm': 0, 'technique': 10}, **changes}

    def test_access(self):
        for path in ['/', '/assets/app.js']:
            with self.client.get(path) as response:
                self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.get('/api/me').status_code, 401)
        self.assertEqual(self.post('card', self.person, 'other').status_code, 403)
        self.assertEqual(self.post('card', {'competition': 'Music', 'id': 'P02'}).status_code, 403)
        self.assertEqual(self.post('card', {'competition': 'Dance', 'id': 'P02'}).status_code, 404)
        self.assertEqual(self.post('search', {'competition': 'Music', 'query': 'only'}, 'aj').get_json()['results'][0]['id'], 'P02')
        self.assertEqual(self.card()['participant']['dob'], '2000-01-01')
        self.assertEqual(self.post('card', self.person).headers['Cache-Control'], 'no-store')

    def test_save_revise_retry_and_isolation(self):
        first = self.submission()
        self.assertEqual(self.post('save', first).status_code, 200)
        self.assertEqual(self.post('save', first).get_json()['saved']['revision'], '1')
        self.assertEqual(len(self.book.tabs['Scores_AT']), 2)
        self.assertEqual(self.post('save', self.submission()).status_code, 409)
        self.assertEqual(self.post('save', self.submission(revision='1')).status_code, 200)
        self.assertEqual([r['revision'] for r in self.card()['history']], ['2', '1'])
        self.assertEqual(self.card('aj')['history'], [])
        self.assertEqual(self.post('save', first, 'aj').status_code, 200)
        self.assertEqual(len(self.book.tabs['Scores_AJ']), 2)

    def test_invalid_scores_closed_and_changed_criteria(self):
        for bad in (-1, 11, True, 4.5, '5'):
            with self.subTest(bad=bad):
                self.assertEqual(self.post('save', self.submission(scores={'rhythm': bad, 'technique': 10})).status_code, 400)
        stale = self.submission()
        self.book.tabs['Criteria'].append(['Dance', 'stage', 'Stage Presence', 'open'])
        self.assertEqual(self.post('save', stale).status_code, 409)
        fresh = self.submission(scores={'rhythm': 5, 'technique': 6, 'stage': 7})
        self.assertEqual(self.post('save', fresh).status_code, 200)
        self.book.tabs['Criteria'][1][3] = 'closed'
        self.assertFalse(self.card()['enabled'])
        self.assertEqual(self.post('save', self.submission(revision='1')).status_code, 409)


if __name__ == '__main__':
    unittest.main()
