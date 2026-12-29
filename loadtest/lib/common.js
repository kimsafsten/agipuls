import http from 'k6/http';
import { Counter } from 'k6/metrics';

// Where the test points. Production is https://agipuls.se (the API lives under /api there).
export const BASE_URL = (__ENV.BASE_URL || 'http://localhost:8080').replace(/\/$/, '');

// Answers the rate limiter turned away (HTTP 429). A spectator behind a shared venue wifi must never see one.
export const rateLimited = new Counter('rate_limited_429');

// Guards production against a typo: the server is shared with other sites.
export function refuseHeavyProductionRun(vus) {
  const maxOnProduction = 250;
  if (BASE_URL.includes('agipuls.se') && vus > maxOnProduction && __ENV.ALLOW_HEAVY !== '1') {
    throw new Error(
      `${vus} virtual users against production is more than the ${maxOnProduction} agreed on. ` +
        'Set ALLOW_HEAVY=1 only after agreeing a time with everyone who shares the server.');
  }
}

// One request. `name` groups URLs that differ only by an id, and `kind` separates public traffic from
// the secretariat's, so each gets its own thresholds.
export function request(method, path, name, kind, body, headers) {
  const params = { tags: { name, kind }, headers: headers || {} };
  let payload = null;
  if (body !== undefined && body !== null) {
    payload = JSON.stringify(body);
    params.headers['Content-Type'] = 'application/json';
  }
  const res = http.request(method, `${BASE_URL}${path}`, payload, params);
  if (res.status === 429) {
    rateLimited.add(1);
  }
  return res;
}

export function getPublic(path, name) {
  return request('GET', path, name, 'public');
}

export function pick(items) {
  return items[Math.floor(Math.random() * items.length)];
}
