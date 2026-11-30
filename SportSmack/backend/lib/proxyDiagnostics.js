const crypto = require('node:crypto');

const STAGING_PROJECT_NAME = 'SportSmack-Staging';
const MIN_DIAGNOSTIC_KEY_BYTES = 32;

function isProxyDiagnosticsEnabled(env = process.env) {
  return (
    env.PROXY_DIAGNOSTICS_ENABLED === 'true' &&
    env.RAILWAY_PROJECT_NAME === STAGING_PROJECT_NAME &&
    typeof env.PROXY_DIAGNOSTICS_KEY === 'string' &&
    Buffer.byteLength(env.PROXY_DIAGNOSTICS_KEY, 'utf8') >= MIN_DIAGNOSTIC_KEY_BYTES
  );
}

function hasValidDiagnosticKey(providedKey, expectedKey) {
  if (typeof providedKey !== 'string' || typeof expectedKey !== 'string') {
    return false;
  }

  const provided = Buffer.from(providedKey, 'utf8');
  const expected = Buffer.from(expectedKey, 'utf8');

  return (
    provided.length === expected.length &&
    crypto.timingSafeEqual(provided, expected)
  );
}

function safeHeader(value) {
  if (Array.isArray(value)) {
    return value.map(item => String(item).slice(0, 512)).slice(0, 10);
  }

  return typeof value === 'string' ? value.slice(0, 2048) : null;
}

function createProxyDiagnosticsHandler(env = process.env) {
  return (req, res) => {
    if (!isProxyDiagnosticsEnabled(env)) {
      return res.status(404).json({ error: 'Not found' });
    }

    const providedKey = req.get
      ? req.get('x-proxy-diagnostics-key')
      : req.headers && req.headers['x-proxy-diagnostics-key'];

    if (!hasValidDiagnosticKey(providedKey, env.PROXY_DIAGNOSTICS_KEY)) {
      return res.status(404).json({ error: 'Not found' });
    }

    res.set('Cache-Control', 'private, no-store');

    return res.status(200).json({
      remoteAddress: req.socket && req.socket.remoteAddress
        ? String(req.socket.remoteAddress).slice(0, 128)
        : null,
      xRealIp: safeHeader(req.headers && req.headers['x-real-ip']),
      xForwardedFor: safeHeader(req.headers && req.headers['x-forwarded-for']),
      expressIp: typeof req.ip === 'string' ? req.ip.slice(0, 128) : null,
      expressIps: Array.isArray(req.ips)
        ? req.ips.slice(0, 10).map(value => String(value).slice(0, 128))
        : []
    });
  };
}

module.exports = {
  createProxyDiagnosticsHandler,
  hasValidDiagnosticKey,
  isProxyDiagnosticsEnabled
};
