// A competition day: the spectators of spectators.js and a secretary entering results at the same time.
// This is the run that answers whether result entry stays fast while the public pages are busy.
import { refuseHeavyProductionRun } from './lib/common.js';
import { discoverPublic, loginSecretary } from './lib/setup.js';
import { secretaryDog, spectatorSession } from './lib/journeys.js';

const vus = Number(__ENV.VUS || 200);
const hold = Number(__ENV.HOLD_SECONDS || 180);

export const options = {
  scenarios: {
    spectators: {
      executor: 'ramping-vus',
      exec: 'spectators',
      stages: [
        { duration: `${__ENV.RAMP_SECONDS || 30}s`, target: vus },
        { duration: `${hold}s`, target: vus },
        { duration: '10s', target: 0 },
      ],
      gracefulRampDown: '30s',
      gracefulStop: '30s',
    },
    secretary: {
      executor: 'constant-vus',
      exec: 'secretary',
      vus: 1,
      startTime: `${__ENV.RAMP_SECONDS || 30}s`,
      duration: `${hold}s`,
    },
  },
  thresholds: {
    'http_req_duration{kind:public}': ['p(95)<500'],
    'http_req_duration{kind:secretary}': ['p(95)<1000'],
    http_req_failed: ['rate<0.01'],
    rate_limited_429: ['count==0'],
    checks: ['rate>0.99'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'max'],
};

export function setup() {
  refuseHeavyProductionRun(vus);
  return { ...discoverPublic(), token: loginSecretary() };
}

export function spectators(data) {
  spectatorSession(data);
}

export function secretary(data) {
  secretaryDog(data);
}
