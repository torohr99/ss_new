function shouldSkipStandardRateLimit(req, env = process.env) {
  if (req.path === '/status') return true;

  const loadTestSecret = env.LOAD_TEST_SECRET;
  const requestSecret = req.headers?.['x-load-test-secret'];

  const stagingLoadTestBypass =
    env.NODE_ENV === 'production' &&
    env.RAILWAY_PROJECT_NAME === 'SportSmack-Staging' &&
    env.STAGING_LOAD_TEST_BYPASS === 'true' &&
    typeof loadTestSecret === 'string' &&
    loadTestSecret.length >= 32 &&
    requestSecret === loadTestSecret;

  if (stagingLoadTestBypass) return true;

  if (env.NODE_ENV !== 'development' && env.NODE_ENV !== 'test') {
    return false;
  }

  return Boolean(loadTestSecret && requestSecret === loadTestSecret);
}

module.exports = { shouldSkipStandardRateLimit };
