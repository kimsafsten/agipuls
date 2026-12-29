// The first requests after a long pause: the hosting and the database may have gone to sleep.
// Run it after the site has been left alone for the time you want to measure (10, 30, 60 minutes),
// and write down the pause next to the result. Every call is a single, sequential request.
import { Trend } from 'k6/metrics';
import { BASE_URL, getPublic } from './lib/common.js';

export const options = {
  vus: 1,
  iterations: 1,
  summaryTrendStats: ['avg', 'max'],
};

const first = new Trend('cold_first_request_ms', true);
const second = new Trend('cold_second_request_ms', true);
const page = new Trend('cold_frontend_page_ms', true);

export default function () {
  // The page first: it reaches the frontend container and the browser would wait for it before any API call.
  const html = getPublic('/', 'frontend-start-page');
  page.add(html.timings.duration);

  // The API and the database: the first call opens the connection to Neon.
  const a = getPublic('/api/public/competitions/today', 'today');
  first.add(a.timings.duration);
  const b = getPublic('/api/public/results', 'results-list');
  second.add(b.timings.duration);

  console.log(
    `${BASE_URL}: page ${Math.round(html.timings.duration)} ms (${html.status}), ` +
      `first API call ${Math.round(a.timings.duration)} ms (${a.status}), ` +
      `second ${Math.round(b.timings.duration)} ms (${b.status})`);
}
