import http from 'k6/http';
import { check, sleep } from 'k6';
import secrets from 'k6/secrets';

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
  gracefulStop: '30s',
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<2000', 'p(99)<5000']
  },
  cloud: {
    name: 'SportSmack Phase 22.5 staging feed capacity'
  }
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

async function getRequiredSecret(secretName, localEnvironmentName) {
  let value;

  // Grafana Cloud resolves these secrets for cloud-executed tests.
  // Local k6 runs can continue using the existing PowerShell env vars.
  try {
    value = await secrets.get(secretName);
  } catch {
    value = undefined;
  }

  if (typeof value !== 'string' || value.length === 0) {
    value = __ENV[localEnvironmentName];
  }

  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(
      `Missing required credential. Configure Grafana secret "${secretName}" or local environment variable "${localEnvironmentName}".`
    );
  }

  return value;
}

export async function setup() {
  const testPassword = await getRequiredSecret(
    'sportsmack.test.password',
    'TEST_PASSWORD'
  );
  const loadTestSecret = await getRequiredSecret(
    'sportsmack.load.test.secret',
    'LOAD_TEST_SECRET'
  );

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
        `Setup login failed for ${email}: HTTP ${login.status}. Check the staging test accounts and configured Grafana secrets.`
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
    console.log(
      `NORMAL FEED FAILURE: ${feedResponse.status} replica=${feedResponse.headers['X-Replica-ID'] || 'NONE'} ${feedResponse.body}`
    );
  }

  // SOCIAL FEED
  const socialResponse = http.get(
    `${BASE_URL}/api/posts/social`,
    { headers }
  );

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
    console.log(
      `SOCIAL FEED FAILURE: ${socialResponse.status} replica=${socialResponse.headers['X-Replica-ID'] || 'NONE'} ${socialResponse.body}`
    );
  }

  sleep(4);
}
