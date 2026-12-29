// One secretary entering results, alone: the baseline for what the same work costs next to the spectators.
//
//   k6 run secretary.js -e BASE_URL=https://agipuls.se -e CLASS_ID=<started class> `
//     -e SECRETARY_USER=... -e SECRETARY_PASSWORD=...
import { loginSecretary } from './lib/setup.js';
import { secretaryDog } from './lib/journeys.js';

export const options = {
  scenarios: {
    secretary: {
      executor: 'constant-vus',
      exec: 'secretary',
      vus: 1,
      duration: `${__ENV.DURATION_SECONDS || 180}s`,
    },
  },
  thresholds: {
    'http_req_duration{kind:secretary}': ['p(95)<1000'],
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'max'],
};

export function setup() {
  return { token: loginSecretary() };
}

export function secretary(data) {
  secretaryDog(data);
}
