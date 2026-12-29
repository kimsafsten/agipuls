import { check, sleep } from 'k6';
import { getPublic, pick, request } from './common.js';

// The results page asks again every 15 seconds (RESULTS_POLL_INTERVAL_MS in frontend/src/lib/publicResults.ts).
const POLL_SECONDS = 15;

// A spectator who opens the start page, picks the competition and then keeps one class open, as
// people do on a phone while waiting for their dog. Occasionally they look at a start list too.
export function spectatorSession(data) {
  const sessionSeconds = Number(__ENV.SESSION_SECONDS || 120);

  // People arrive spread out, not all in the same second.
  sleep(Math.random() * POLL_SECONDS);

  getPublic('/api/public/competitions/today', 'today');
  getPublic(`/api/public/competitions/${data.competitionId}`, 'competition');

  if (Math.random() < 0.2) {
    const startList = getPublic(`/api/public/classes/${pick(data.startListClassIds)}/start-list`, 'start-list');
    check(startList, { 'start list answers 200': (r) => r.status === 200 });
  }

  const classId = pick(data.resultClassIds);
  for (let elapsed = 0; elapsed < sessionSeconds; elapsed += POLL_SECONDS) {
    const res = getPublic(`/api/public/classes/${classId}/results`, 'class-results');
    check(res, { 'results answer 200': (r) => r.status === 200 });
    sleep(POLL_SECONDS);
  }
}

// What the secretariat does per dog: a tap on refusals and course faults (and the undo of each),
// the time, and a reload of the list. CLASS_ID must be a class that is Started.
// SECRETARY_PACE is the pause between dogs in seconds (default 15; 0 for a stress run).
export function secretaryDog(data) {
  const classId = __ENV.CLASS_ID;
  const auth = { Authorization: `Bearer ${data.token}` };
  const pace = Number(__ENV.SECRETARY_PACE || 15);

  const list = request('GET', `/api/classes/${classId}/results`, 'secretary-results', 'secretary', null, auth);
  if (!check(list, { 'secretary list answers 200': (r) => r.status === 200 })) {
    sleep(pace || 1);
    return;
  }

  const waiting = list.json().entries.filter((e) => e.result && !e.isStruck && isPresent(e.result.attendanceStatus));
  if (waiting.length === 0) {
    throw new Error('No dog to score. Is the class started and are the dogs marked as arrived?');
  }
  const entry = pick(waiting);

  // Every write answers with the result as it is now, and the time must carry its RowVersion, as the
  // frontend does: a result changed by someone else in between is then refused instead of overwritten.
  let rowVersion = entry.result.rowVersion;
  const writes = [
    ['POST', `/api/entries/${entry.entryId}/result/refusals`, () => ({ delta: 1 }), 'refusals'],
    ['POST', `/api/entries/${entry.entryId}/result/refusals`, () => ({ delta: -1 }), 'refusals'],
    ['POST', `/api/entries/${entry.entryId}/result/course-faults`, () => ({ delta: 1 }), 'course-faults'],
    ['POST', `/api/entries/${entry.entryId}/result/course-faults`, () => ({ delta: -1 }), 'course-faults'],
    ['PUT', `/api/entries/${entry.entryId}/result/time`, () => ({ timeSeconds: randomTime(), rowVersion }), 'time'],
  ];
  for (const [method, path, makeBody, name] of writes) {
    const res = request(method, path, `secretary-${name}`, 'secretary', makeBody(), auth);
    if (check(res, { 'secretary write answers 200': (r) => r.status === 200 })) {
      rowVersion = res.json().rowVersion;
    } else {
      // The first few refusals say which write is turned away and why.
      console.warn(`${method} ${name} answered ${res.status}: ${String(res.body).slice(0, 160)}`);
    }
  }

  request('GET', `/api/classes/${classId}/results`, 'secretary-results', 'secretary', null, auth);
  sleep(pace);
}

function isPresent(status) {
  return status === 0 || status === 'Present';
}

// 25.00 to 70.99, two decimals as the API requires.
function randomTime() {
  return Math.round((25 + Math.random() * 45.99) * 100) / 100;
}
