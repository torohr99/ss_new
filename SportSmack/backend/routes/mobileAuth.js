const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('node:crypto');
const prisma = require('../lib/prisma');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

router.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  next();
});
const ACCESS_TTL = '10m';
const REFRESH_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const TOKEN_PATTERN = /^[a-f0-9]{64}$/;

function hashRefreshToken(token) {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

function createAccessToken(user, sessionId) {
  return jwt.sign(
    { id: user.id, username: user.username, typ: 'mobile_access', sid: sessionId },
    process.env.JWT_SECRET,
    { expiresIn: ACCESS_TTL }
  );
}

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    profile_pic: user.profile_pic,
    postPrivacy: user.postPrivacy || 'FRIENDS_ONLY'
  };
}

// Native sign-in is deliberately separate from the web cookie flow.
router.post('/login', async (req, res) => {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const deviceName = typeof req.body.deviceName === 'string'
      ? req.body.deviceName.trim().slice(0, 80)
      : '';

    if (!email || !password || email.length > 254 || password.length > 128) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }

    const user = await prisma.user.findUnique({ where: { email } });
    const matches = !!user && await bcrypt.compare(password, user.password_hash);
    if (!matches) return res.status(401).json({ message: 'Invalid email or password.' });
    if (!user.isVerified) {
      return res.status(403).json({
        message: 'Please verify your email address before logging in.',
        unverified: true
      });
    }

    const refreshToken = crypto.randomBytes(32).toString('hex');
    const session = await prisma.mobileSession.create({
      data: {
        userId: user.id,
        deviceName: deviceName || 'Mobile device',
        refreshTokenHash: hashRefreshToken(refreshToken),
        expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
        lastUsedAt: new Date()
      }
    });

    return res.json({
      user: publicUser(user),
      sessionId: session.id,
      accessToken: createAccessToken(user, session.id),
      accessTokenExpiresIn: 600,
      refreshToken
    });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to sign in.' });
  }
});

router.post('/refresh', async (req, res) => {
  const token = typeof req.body.refreshToken === 'string' ? req.body.refreshToken : '';
  if (!TOKEN_PATTERN.test(token)) {
    return res.status(401).json({ message: 'Invalid or expired session.' });
  }

  const tokenHash = hashRefreshToken(token);
  const now = new Date();
  try {
    const session = await prisma.mobileSession.findFirst({
      where: {
        refreshTokenHash: tokenHash,
        revokedAt: null,
        expiresAt: { gt: now }
      },
      include: { user: true }
    });

    if (!session) {
      // A previously rotated token is evidence of replay. Revoke the
      // entire device session rather than allowing the old token to race.
      const reused = await prisma.mobileSession.findFirst({
        where: {
          usedRefreshTokenHashes: { has: tokenHash },
          revokedAt: null,
          expiresAt: { gt: now }
        }
      });
      if (reused) {
        await prisma.mobileSession.updateMany({
          where: { id: reused.id, revokedAt: null },
          data: { revokedAt: now }
        });
      }
      return res.status(401).json({ message: 'Invalid or expired session.' });
    }

    const nextRefreshToken = crypto.randomBytes(32).toString('hex');
    const nextHash = hashRefreshToken(nextRefreshToken);
    const rotated = await prisma.mobileSession.updateMany({
      where: {
        id: session.id,
        refreshTokenHash: tokenHash,
        revokedAt: null,
        expiresAt: { gt: now }
      },
      data: {
        usedRefreshTokenHashes: { push: tokenHash },
        refreshTokenHash: nextHash,
        lastUsedAt: now
      }
    });

    if (rotated.count !== 1) {
      // A concurrent refresh with the same credential is treated as replay.
      await prisma.mobileSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: now }
      });
      return res.status(401).json({ message: 'Invalid or expired session.' });
    }

    return res.json({
      sessionId: session.id,
      accessToken: createAccessToken(session.user, session.id),
      accessTokenExpiresIn: 600,
      refreshToken: nextRefreshToken
    });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to refresh session.' });
  }
});

router.post('/logout', async (req, res) => {
  const token = typeof req.body.refreshToken === 'string' ? req.body.refreshToken : '';
  try {
    if (TOKEN_PATTERN.test(token)) {
      const tokenHash = hashRefreshToken(token);
      await prisma.mobileSession.updateMany({
        where: {
          OR: [
            { refreshTokenHash: tokenHash },
            { usedRefreshTokenHashes: { has: tokenHash } }
          ],
          revokedAt: null
        },
        data: { revokedAt: new Date() }
      });
    }
    return res.json({ success: true });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to end mobile session.' });
  }
});

// All remaining endpoints require a short-lived mobile access token or
// the existing web cookie. The mobile client uses the bearer token.
router.use(authMiddleware);

router.get('/sessions', async (req, res) => {
  try {
    const sessions = await prisma.mobileSession.findMany({
      where: { userId: req.user.id, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: 'desc' },
      select: { id: true, deviceName: true, createdAt: true, lastUsedAt: true, expiresAt: true }
    });
    return res.json(sessions);
  } catch (error) {
    return res.status(500).json({ message: 'Unable to list mobile sessions.' });
  }
});

router.delete('/sessions/:id', async (req, res) => {
  try {
    const result = await prisma.mobileSession.updateMany({
      where: { id: req.params.id, userId: req.user.id, revokedAt: null },
      data: { revokedAt: new Date() }
    });
    return res.status(result.count ? 200 : 404).json(
      result.count ? { success: true } : { message: 'Session not found.' }
    );
  } catch (error) {
    return res.status(500).json({ message: 'Unable to revoke mobile session.' });
  }
});

module.exports = router;
