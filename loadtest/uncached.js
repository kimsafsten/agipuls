// What the API and the database cost when the response cache does not help: every request carries a
// query string nobody has asked for before, so each one reaches the controller. It is the worst case, such as
// many different classes being opened at the same moment.
//
// Kept below the rate limit of 600 requests a minute per address (10 a second): RATE is requests a second.
import { sleep } from 'k6';
import { BASE_URL, getPublic, pick } from './lib/common.js';
import { discoverPublic } from './lib/setup.js';

const rate = Number(__ENV.RATE || 5);

export const options = {
  scenarios: {
    uncached: {
      executor: 'constant-arrival-rate',
      rate,
      timeUnit: '1s',
      duration: `${__ENV.DURATION_SECONDS || 60}s`,
      preAllocatedVUs: 20,
      maxVUs: 50,
    },
  },
  thresholds: {
    'http_req_duration{kind:public}': ['p(95)<500'],
    http_req_failed: ['rate<0.01'],
    rate_limited_429: ['count==0'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'max'],
};

export function setup() {
  console.log(`Target ${BASE_URL}, ${rate} uncached requests a second`);
  return discoverPublic();
}

let counter = 0;

export default function (data) {
  const nonce = `${__VU}-${__ITER}-${counter++}`;
  const classId = pick(data.resultClassIds);
  getPublic(`/api/public/classes/${classId}/results?nocache=${nonce}`, 'class-results-uncached');
  if (__ITER % 5 === 0) {
    getPublic(`/api/public/competitions/${data.competitionId}?nocache=${nonce}`, 'competition-uncached');
  }
  sleep(0);
}
