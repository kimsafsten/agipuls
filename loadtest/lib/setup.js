import { fail } from 'k6';
import { BASE_URL, getPublic, request } from './common.js';

// Finds the competition and its classes through the public API, the way a visitor would.
// COMPETITION_ID picks one; without it the first competition of today or, failing that, of the
// results list is used.
export function discoverPublic() {
  let competitionId = __ENV.COMPETITION_ID;
  if (!competitionId) {
    const today = getPublic('/api/public/competitions/today', 'today').json();
    const past = getPublic('/api/public/results', 'results-list').json();
    const first = [...today, ...past][0];
    if (!first) {
      fail('No competition found. Set COMPETITION_ID.');
    }
    competitionId = first.id;
  }

  const details = getPublic(`/api/public/competitions/${competitionId}`, 'competition').json();
  const all = getPublic(`/api/public/competitions/${competitionId}/classes`, 'competition-classes').json();
  const resultClassIds = details.classes.map((c) => c.id);
  if (resultClassIds.length === 0) {
    fail(`Competition ${competitionId} has no started or finished class with entries to read.`);
  }

  return {
    competitionId,
    resultClassIds,
    startListClassIds: all.classes.map((c) => c.id),
  };
}

// Signs the secretary in with SECRETARY_USER and SECRETARY_PASSWORD from the environment.
// The values never go in a file in the repository.
export function loginSecretary() {
  const identifier = __ENV.SECRETARY_USER;
  const password = __ENV.SECRETARY_PASSWORD;
  if (!identifier || !password) {
    fail('Set SECRETARY_USER and SECRETARY_PASSWORD in the environment.');
  }
  const res = request('POST', '/api/auth/login', 'login', 'secretary', { identifier, password });
  if (res.status !== 200) {
    fail(`Login against ${BASE_URL} failed with ${res.status}.`);
  }
  return res.json().token;
}
