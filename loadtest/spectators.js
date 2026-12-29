// Many phones polling the public results at once.
//
//   k6 run spectators.js -e BASE_URL=https://agipuls.se -e VUS=200
//
// VUS (default 200) open pages, ramped up over RAMP_SECONDS (30) and held for HOLD_SECONDS (180).
import { BASE_URL, refuseHeavyProductionRun } from './lib/common.js';
import { discoverPublic } from './lib/setup.js';
import { spectatorSession } from './lib/journeys.js';

const vus = Number(__ENV.VUS || 200);

export const options = {
  scenarios: {
    spectators: {
      executor: 'ramping-vus',
      exec: 'spectators',
      stages: [
        { duration: `${__ENV.RAMP_SECONDS || 30}s`, target: vus },
        { duration: `${__ENV.HOLD_SECONDS || 180}s`, target: vus },
        { duration: '10s', target: 0 },
      ],
      gracefulRampDown: '30s',
      gracefulStop: '30s',
    },
  },
  thresholds: {
    'http_req_duration{kind:public}': ['p(95)<500'],
    http_req_failed: ['rate<0.01'],
    rate_limited_429: ['count==0'],
    checks: ['rate>0.99'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'max'],
};

export function setup() {
  refuseHeavyProductionRun(vus);
  console.log(`Target ${BASE_URL}, ${vus} spectators`);
  return discoverPublic();
}

export function spectators(data) {
  spectatorSession(data);
}
