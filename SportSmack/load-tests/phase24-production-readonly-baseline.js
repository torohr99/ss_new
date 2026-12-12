import http from 'k6/http';
import { check } from 'k6';

// This is a deliberately narrow, read-only production dependency baseline.
// It exercises only GET /api/status (PostgreSQL SELECT 1 + Redis PING).
// It does not authenticate, create data, or call user-facing write routes.

const PRODUCTION_API_URL = 'https://ssnew-production.up.railway.app';

export const options = {
  scenarios: {
    production_readonly_baseline: {
      executor: 'ramping-arrival-rate',
      startRate: 1,
      timeUnit: '1s',
      preAllocatedVUs: 2,
      maxVUs: 10,
      stages: [
        { duration: '2m', target: 1 },
        { duration: '2m', target: 2 },
        { duration: '2m', target: 3 },
        { duration: '2m', target: 4 },
        { duration: '2m', target: 5 }
      ],
      gracefulStop: '30s'
    }
  },
  thresholds: {
    http_req_failed: [{
      threshold: 'rate<0.01',
      abortOnFail: true,
      delayAbortEval: '30s'
    }],
    http_req_duration: [
      {
        threshold: 'p(95)<1000',
        abortOnFail: true,
        delayAbortEval: '30s'
      },
      {
        threshold: 'p(99)<2500',
        abortOnFail: true,
        delayAbortEval: '30s'
      }
    ],
    dropped_iterations: ['count==0'],
    checks: [{
      threshold: 'rate>0.99',
      abortOnFail: true,
      delayAbortEval: '30s'
    }]
  }
};

export default function () {
  const response = http.get(`${PRODUCTION_API_URL}/api/status`, {
    tags: { workload: 'phase24-production-readonly-health' },
    timeout: '5s'
  });

  let body = null;
  try {
    body = response.json();
  } catch {
    // The checks below will fail safely if the endpoint returns non-JSON.
  }

  check(response, {
    'production dependency status returns HTTP 200': r => r.status === 200,
    'PostgreSQL dependency reports OK': () => body?.database === 'OK',
    'Redis dependency reports OK': () => body?.redis === 'OK',
    'API status reports OK': () => body?.status === 'OK'
  });
}
