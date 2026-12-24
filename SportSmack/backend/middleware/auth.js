const jwt = require('jsonwebtoken');
const logger = require('../lib/logger');
const safeErrorMetadata = require('../lib/safeErrorMetadata');

const authMiddleware = (req, res, next) => {
  const authorization = req.get('authorization') || '';
  const bearerMatch = authorization.match(/^Bearer\s+(.+)$/i);
  const isBearer = Boolean(bearerMatch);
  const token = isBearer
    ? bearerMatch[1]
    : (req.cookies ? req.cookies.smack_auth : null);

  if (!token) {
    return res.status(401).json({ message: 'Not authorized, no token' });
  }

  try {
    if (!process.env.JWT_SECRET) {
      return res.status(500).json({ message: 'Server authentication configuration error' });
    }
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    // Bearer credentials are reserved for short-lived, revocable mobile
    // access tokens. Keep the existing web-cookie JWT behavior unchanged.
    if (isBearer && (decoded.typ !== 'mobile_access' || typeof decoded.sid !== 'string')) {
      return res.status(401).json({ message: 'Not authorized, token failed' });
    }
    req.user = decoded;
    req.authType = isBearer ? 'mobile' : 'web';
    next();
  } catch (error) {
    logger.warn('Token verification failed', { error: safeErrorMetadata(error) });
    return res.status(401).json({ message: 'Not authorized, token failed' });
  }
};

module.exports = authMiddleware;
