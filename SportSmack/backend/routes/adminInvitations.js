const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/auth');
const adminMiddleware = require('../middleware/admin');
const prisma = require('../lib/prisma');
const { generateAuthToken, hashAuthToken } = require('../lib/authTokenSecurity');

const PILOT_INVITATION_CAP = 25;
const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

router.use(authMiddleware);
router.use(adminMiddleware);

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function validEmail(email) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

router.get('/', async (req, res) => {
  try {
    const invitations = await prisma.invitation.findMany({
      orderBy: { createdAt: 'desc' },
      take: PILOT_INVITATION_CAP,
      select: {
        id: true,
        email: true,
        expiresAt: true,
        usedAt: true,
        revokedAt: true,
        createdAt: true,
        createdById: true
      }
    });

    return res.json(invitations.map(invitation => ({
      ...invitation,
      status: invitation.usedAt
        ? 'USED'
        : invitation.revokedAt
          ? 'REVOKED'
          : invitation.expiresAt <= new Date()
            ? 'EXPIRED'
            : 'PENDING'
    })));
  } catch (error) {
    console.error('Pilot invitation list failed:', {
      code: error?.code || 'UNKNOWN'
    });
    return res.status(500).json({ message: 'Unable to fetch pilot invitations.' });
  }
});

router.post('/', async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  if (!validEmail(email)) {
    return res.status(400).json({ message: 'Enter a valid email address.' });
  }

  const rawToken = generateAuthToken();
  const tokenHash = hashAuthToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + INVITATION_TTL_MS);

  try {
    const invitation = await prisma.$transaction(async tx => {
      const occupied = await tx.invitation.count({
        where: {
          OR: [
            { usedAt: { not: null } },
            {
              usedAt: null,
              revokedAt: null,
              expiresAt: { gt: now }
            }
          ]
        }
      });

      if (occupied >= PILOT_INVITATION_CAP) {
        const error = new Error('PILOT_INVITATION_CAP_REACHED');
        error.code = 'PILOT_INVITATION_CAP_REACHED';
        throw error;
      }

      return tx.invitation.create({
        data: {
          email,
          tokenHash,
          expiresAt,
          createdById: req.user.id
        },
        select: {
          id: true,
          email: true,
          expiresAt: true,
          createdAt: true
        }
      });
    }, { isolationLevel: 'Serializable' });

    // The raw token is returned exactly once to an authenticated administrator.
    // Only its SHA-256 hash is persisted. Never log this value.
    return res.status(201).json({
      ...invitation,
      invitationToken: rawToken,
      signupUrl: process.env.FRONTEND_URL
        ? `${process.env.FRONTEND_URL.replace(/\/$/, '')}/signup?invite=${encodeURIComponent(rawToken)}`
        : null
    });
  } catch (error) {
    if (error?.code === 'PILOT_INVITATION_CAP_REACHED') {
      return res.status(409).json({
        message: 'The 25-person pilot invitation capacity has been reached. Revoke or allow an unused invitation to expire before issuing another.'
      });
    }
    if (error?.code === 'P2002') {
      return res.status(409).json({ message: 'Unable to issue this invitation. Please retry.' });
    }
    console.error('Pilot invitation creation failed:', {
      code: error?.code || 'UNKNOWN'
    });
    return res.status(500).json({ message: 'Unable to create pilot invitation.' });
  }
});

router.delete('/:id', async (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isSafeInteger(id) || id < 1) {
    return res.status(400).json({ message: 'Invalid invitation ID.' });
  }

  try {
    const result = await prisma.invitation.updateMany({
      where: {
        id,
        usedAt: null,
        revokedAt: null
      },
      data: { revokedAt: new Date() }
    });

    if (result.count !== 1) {
      return res.status(409).json({
        message: 'Invitation is already used, revoked, expired, or unavailable.'
      });
    }

    return res.json({ success: true, status: 'REVOKED' });
  } catch (error) {
    console.error('Pilot invitation revocation failed:', {
      code: error?.code || 'UNKNOWN'
    });
    return res.status(500).json({ message: 'Unable to revoke pilot invitation.' });
  }
});

module.exports = router;
