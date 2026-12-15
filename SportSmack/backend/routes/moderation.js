const express = require('express');
const safeErrorMetadata = require('../lib/safeErrorMetadata');
const router = express.Router();

const authMiddleware = require('../middleware/auth');
const prisma = require('../lib/prisma');
const { socialLimiter, reportLimiter } = require('../middleware/rateLimits');

router.use(authMiddleware);

router.post('/block/:userId', socialLimiter, async (req, res) => {
  try {
    const blockedId = Number.parseInt(req.params.userId, 10);
    if (!Number.isSafeInteger(blockedId) || blockedId < 1 || blockedId === req.user.id) {
      return res.status(400).json({ message: 'Invalid user.' });
    }

    const user = await prisma.user.findUnique({
      where: { id: blockedId },
      select: { id: true }
    });
    if (!user) return res.status(404).json({ message: 'User not found.' });

    await prisma.block.upsert({
      where: { blockerId_blockedId: { blockerId: req.user.id, blockedId } },
      update: {},
      create: { blockerId: req.user.id, blockedId }
    });

    await prisma.friendship.deleteMany({
      where: {
        OR: [
          { user_id: req.user.id, friend_id: blockedId },
          { user_id: blockedId, friend_id: req.user.id }
        ]
      }
    });

    return res.json({ success: true, message: 'User blocked.' });
  } catch (error) {
    console.error('Block user error:', safeErrorMetadata(error));
    return res.status(500).json({ message: 'Server error blocking user.' });
  }
});

router.delete('/block/:userId', socialLimiter, async (req, res) => {
  try {
    const blockedId = Number.parseInt(req.params.userId, 10);
    if (!Number.isSafeInteger(blockedId) || blockedId < 1) {
      return res.status(400).json({ message: 'Invalid user.' });
    }

    await prisma.block.deleteMany({
      where: { blockerId: req.user.id, blockedId }
    });

    return res.json({ success: true, message: 'User unblocked.' });
  } catch (error) {
    console.error('Unblock user error:', safeErrorMetadata(error));
    return res.status(500).json({ message: 'Server error unblocking user.' });
  }
});

router.get('/blocks', async (req, res) => {
  try {
    const blocks = await prisma.block.findMany({
      where: { blockerId: req.user.id },
      orderBy: { createdAt: 'desc' },
      include: {
        blocked: {
          select: { id: true, username: true, profile_pic: true }
        }
      }
    });
    return res.json(blocks);
  } catch (error) {
    console.error('Get blocks error:', safeErrorMetadata(error));
    return res.status(500).json({ message: 'Server error fetching blocked users.' });
  }
});

router.post('/report', reportLimiter, async (req, res) => {
  try {
    const { targetType, targetId, reason, details } = req.body || {};
    const allowedTypes = ['USER', 'POST', 'COMMENT', 'GAME_MESSAGE'];
    const allowedReasons = [
      'SPAM',
      'HARASSMENT',
      'HATE',
      'THREATS',
      'SEXUAL_CONTENT',
      'VIOLENCE',
      'MISINFORMATION',
      'OTHER'
    ];

    if (!allowedTypes.includes(targetType)) {
      return res.status(400).json({ message: 'Invalid report target.' });
    }
    if (!allowedReasons.includes(reason)) {
      return res.status(400).json({ message: 'Invalid report reason.' });
    }

    const parsedTargetId = Number.parseInt(String(targetId), 10);
    if (
      !Number.isSafeInteger(parsedTargetId) ||
      parsedTargetId < 1 ||
      String(parsedTargetId) !== String(targetId).trim()
    ) {
      return res.status(400).json({ message: 'Invalid report target ID.' });
    }

    if (targetType === 'USER' && parsedTargetId === req.user.id) {
      return res.status(400).json({ message: 'You cannot report your own account.' });
    }

    const targetModels = {
      USER: prisma.user,
      POST: prisma.post,
      COMMENT: prisma.comment,
      GAME_MESSAGE: prisma.gameMessage
    };
    const target = await targetModels[targetType].findUnique({
      where: { id: parsedTargetId },
      select: { id: true }
    });
    if (!target) {
      return res.status(404).json({ message: 'The reported content or user could not be found.' });
    }

    const normalizedDetails =
      typeof details === 'string' ? details.trim().slice(0, 1000) : '';

    // Serialize submissions for this reporter/target across API replicas.
    // A transaction-scoped PostgreSQL advisory lock closes the race in which
    // simultaneous requests both pass a check-then-insert duplicate lookup.
    const reportLockKey = [
      req.user.id,
      targetType,
      parsedTargetId
    ].join(':');

    const report = await prisma.$transaction(async tx => {
      // Prisma's queryRaw must receive a serializable result column.
      // Keep the advisory-lock call inside a materialized CTE, but return an
      // integer instead of PostgreSQL's void result from pg_advisory_xact_lock.
      await tx.$queryRawUnsafe(
        'WITH report_lock AS MATERIALIZED (SELECT pg_advisory_xact_lock(hashtextextended($1, 0))) SELECT 1::int AS locked FROM report_lock',
        reportLockKey
      );

      const existing = await tx.report.findFirst({
        where: {
          reporterId: req.user.id,
          targetType,
          targetId: String(parsedTargetId),
          status: 'PENDING'
        }
      });

      if (existing) return null;

      return tx.report.create({
        data: {
          reporterId: req.user.id,
          targetType,
          targetId: String(parsedTargetId),
          reason,
          details: normalizedDetails || null
        }
      });
    });

    if (!report) {
      return res.status(409).json({ message: 'You have already reported this.' });
    }

    return res.status(201).json({ success: true, reportId: report.id });
  } catch (error) {
    console.error('Report error:', safeErrorMetadata(error));
    return res.status(500).json({ message: 'Server error submitting report.' });
  }
});

module.exports = router;
