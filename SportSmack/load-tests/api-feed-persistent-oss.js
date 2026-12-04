import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend } from 'k6/metrics';

const appRequestDuration = new Trend('app_request_duration', true);
const clientMinusAppDuration = new Trend('client_minus_app_duration', true);
const feedWaitingTime = new Trend('feed_waiting_time', true);
const feedConnectingTime = new Trend('feed_connecting_time', true);
const feedTlsHandshakeTime = new Trend('feed_tls_handshake_time', true);
const feedBlockedTime = new Trend('feed_blocked_time', true);
const feedReceivingTime = new Trend('feed_receiving_time', true);

const VUS = Number(__ENV.VUS || 25);
const DURATION = __ENV.DURATION || '5m';
const RAMP = __ENV.RAMP !== 'false';
const RAMP_DURATION = __ENV.RAMP_DURATION || '1m';
const HOLD_DURATION = __ENV.HOLD_DURATION || '2m';

export const options = {
  ...(RAMP
    ? {
        stages: [
          { duration: RAMP_DURATION, target: VUS },
          { duration: HOLD_DURATION, target: VUS },
          { duration: '30s', target: 0 }
        ]
      }
    : { vus: VUS, duration: DURATION }),
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<2000', 'p(99)<5000']
  },
};

const BASE_URL = __ENV.BASE_URL;
const FRONTEND_URL = __ENV.FRONTEND_URL;
const TEST_EMAIL_PREFIX = __ENV.TEST_EMAIL_PREFIX || 'loadtest';
const USER_COUNT = Number(__ENV.USER_COUNT || 25);
const STAGING_API_URL =
  'https://sportsmack-api-staging-production.up.railway.app';
const STAGING_FRONTEND_URL =
  'https://ss-new-backendfromr-git-staging-sport-smack.vercel.app';

if (
  BASE_URL !== STAGING_API_URL ||
  FRONTEND_URL !== STAGING_FRONTEND_URL
) {
  throw new Error(
    'Safety stop: this feed load test is restricted to the exact SportSmack staging API and frontend URLs.'
  );
}

if (!Number.isInteger(VUS) || VUS < 1 || VUS > 5000) {
  throw new Error('VUS must be an integer between 1 and 5000.');
}

if (!Number.isInteger(USER_COUNT) || USER_COUNT < 1 || USER_COUNT > 100) {
  throw new Error('USER_COUNT must be an integer between 1 and 100.');
}

if (!BASE_URL || !FRONTEND_URL) {
  throw new Error('BASE_URL and FRONTEND_URL are required.');
}

function recordAppTiming(response, feedType) {
  const rawDuration = response.headers['X-App-Request-Duration-Ms'] ||
    response.headers['x-app-request-duration-ms'];
  const serverDurationMs = Number(rawDuration);

  feedWaitingTime.add(response.timings.waiting, { feed: feedType });
  feedConnectingTime.add(response.timings.connecting, { feed: feedType });
  feedTlsHandshakeTime.add(response.timings.tls_handshaking, { feed: feedType });
  feedBlockedTime.add(response.timings.blocked, { feed: feedType });
  feedReceivingTime.add(response.timings.receiving, { feed: feedType });

  if (rawDuration !== undefined && Number.isFinite(serverDurationMs)) {
    appRequestDuration.add(serverDurationMs, { feed: feedType });
    const residualMs = response.timings.duration - serverDurationMs;
    if (residualMs >= 0) {
      clientMinusAppDuration.add(residualMs, { feed: feedType });
    }
  } else {
    console.warn(`Missing X-App-Request-Duration-Ms response header for ${feedType} feed (HTTP ${response.status}).`);
  }
}

export async function setup() {
  const testPassword = __ENV.TEST_PASSWORD;
  const loadTestSecret = __ENV.LOAD_TEST_SECRET;

  if (!testPassword || !loadTestSecret) {
    throw new Error('TEST_PASSWORD and LOAD_TEST_SECRET environment variables are required.');
  }

  const users = [];

  for (let i = 1; i <= USER_COUNT; i++) {
    const suffix = String(i).padStart(2, '0');
    const email = `${TEST_EMAIL_PREFIX}${suffix}@sportsmack.local`;

    const login = http.post(
      `${BASE_URL}/api/auth/login`,
      JSON.stringify({
        email,
        password: testPassword
      }),
      {
        headers: {
          'Content-Type': 'application/json',
          Origin: FRONTEND_URL,
          'X-Load-Test-Secret': loadTestSecret
        }
      }
    );

    check(login, {
      'setup login returns 200': (r) => r.status === 200,
      'setup login returns auth cookie': (r) =>
        r.cookies.smack_auth &&
        r.cookies.smack_auth.length > 0
    });

    if (login.status !== 200) {
      throw new Error(
        `Setup login failed for ${email}: HTTP ${login.status}. Check the staging test accounts and environment variables.`
      );
    }

    const authCookies = login.cookies.smack_auth;

    if (
      !authCookies ||
      authCookies.length === 0 ||
      !authCookies[0].value
    ) {
      throw new Error(
        `No smack_auth cookie returned for ${email}.`
      );
    }

    users.push({
      email,
      authCookie: authCookies[0].value
    });

    // Space out setup logins to avoid triggering auth rate limits.
    sleep(1);
  }

  return { users, loadTestSecret };
}

export default function (data) {
  if (!data.users || data.users.length === 0) {
    throw new Error('No authenticated load-test users available.');
  }

  const user = data.users[(__VU - 1) % data.users.length];

  const headers = {
    Cookie: `smack_auth=${user.authCookie}`,
    Origin: FRONTEND_URL,
    'X-Load-Test-Secret': data.loadTestSecret
  };

  // NORMAL FEED
  const feedResponse = http.get(
    `${BASE_URL}/api/posts`,
    { headers }
  );
  recordAppTiming(feedResponse, 'global');

  check(feedResponse, {
    'normal feed returns 200': (r) => r.status === 200,
    'normal feed contains posts array': (r) => {
      try {
        return Array.isArray(r.json('posts'));
      } catch {
        return false;
      }
    }
  });

  if (feedResponse.status !== 200) {
    console.error(`NORMAL FEED FAILURE: HTTP ${feedResponse.status} replica=${feedResponse.headers['X-Replica-ID'] || 'NONE'}`);
  }

  // SOCIAL FEED
  const socialResponse = http.get(
    `${BASE_URL}/api/posts/social`,
    { headers }
  );
  recordAppTiming(socialResponse, 'social');

  check(socialResponse, {
    'social feed returns 200': (r) => r.status === 200,
    'social feed contains posts array': (r) => {
      try {
        return Array.isArray(r.json('posts'));
      } catch {
        return false;
      }
    },
    'social feed contains nextCursor field': (r) => {
      try {
        const body = r.json();
        return Object.prototype.hasOwnProperty.call(
          body,
          'nextCursor'
        );
      } catch {
        return false;
      }
    }
  });

  if (socialResponse.status !== 200) {
    console.error(`SOCIAL FEED FAILURE: HTTP ${socialResponse.status} replica=${socialResponse.headers['X-Replica-ID'] || 'NONE'}`);
  }

  sleep(4);
}
