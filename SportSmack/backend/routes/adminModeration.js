const express = require('express');
const safeErrorMetadata = require('../lib/safeErrorMetadata');

const router = express.Router();
const authMiddleware = require('../middleware/auth');
const adminMiddleware = require('../middleware/admin');
const prisma = require('../lib/prisma');

router.use(authMiddleware);
router.use(adminMiddleware);

async function getTargetPreview(report) {
  const id = Number.parseInt(report.targetId, 10);
  if (!Number.isSafeInteger(id) || id < 1) return null;

  const userSelect = { id: true, username: true };
  try {
    if (report.targetType === 'USER') {
      return await prisma.user.findUnique({
        where: { id },
        select: userSelect
      });
    }

    if (report.targetType === 'POST') {
      const post = await prisma.post.findUnique({
        where: { id },
        select: {
          id: true,
          content: true,
          created_at: true,
          user: { select: userSelect }
        }
      });
      return post ? { ...post, content: post.content.slice(0, 500) } : null;
    }

    if (report.targetType === 'COMMENT') {
      const comment = await prisma.comment.findUnique({
        where: { id },
        select: {
          id: true,
          content: true,
          created_at: true,
          user: { select: userSelect },
          post: { select: { id: true } }
        }
      });
      return comment ? { ...comment, content: comment.content.slice(0, 500) } : null;
    }

    if (report.targetType === 'GAME_MESSAGE') {
      const message = await prisma.gameMessage.findUnique({
        where: { id },
        select: {
          id: true,
          content: true,
          createdAt: true,
          gameId: true,
          league: true,
          user: { select: userSelect }
        }
      });
      return message ? { ...message, content: message.content.slice(0, 500) } : null;
    }
  } catch (error) {
    console.error('Moderation target lookup failed:', safeErrorMetadata(error));
  }

  return null;
}

/*
 * GET /api/admin/moderation/reports
 * Includes a bounded preview so moderators can review the report in context.
 */
router.get('/reports', async (req, res) => {
  try {
    const [pendingCount, reports] = await Promise.all([
      prisma.report.count({
        where: { status: 'PENDING' }
      }),
      prisma.report.findMany({
        where: { status: 'PENDING' },
        // Keep the newest reports visible when the bounded queue is full.
        orderBy: [
          { createdAt: 'desc' },
          { id: 'desc' }
        ],
        take: 100,
        include: {
          reporter: { select: { id: true, username: true } }
        }
      })
    ]);

    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Pending-Report-Count', String(pendingCount));
    res.setHeader('Access-Control-Expose-Headers', 'X-Pending-Report-Count');

    const reportsWithTargets = await Promise.all(
      reports.map(async report => ({
        ...report,
        targetPreview: await getTargetPreview(report)
      }))
    );

    return res.json(reportsWithTargets);
  } catch (error) {
    console.error('Moderation reports error:', safeErrorMetadata(error));
    return res.status(500).json({ message: 'Server error fetching reports.' });
  }
});

/*
 * PUT /api/admin/moderation/reports/:id
 * status: REVIEWED | DISMISSED | REMOVED
 * REMOVED is limited to a reported post, comment, or game message.
 * User accounts are never deleted by a report action.
 */
router.put('/reports/:id', async (req, res) => {
  try {
    const reportId = Number.parseInt(req.params.id, 10);
    const { status } = req.body || {};
    const allowedStatuses = ['REVIEWED', 'DISMISSED', 'REMOVED'];

    if (!Number.isSafeInteger(reportId) || reportId < 1 || !allowedStatuses.includes(status)) {
      return res.status(400).json({ message: 'Invalid moderation action.' });
    }

    const report = await prisma.report.findUnique({ where: { id: reportId } });
    if (!report || report.status !== 'PENDING') {
      return res.status(404).json({ message: 'Pending report not found.' });
    }

    const resolvedAt = new Date();

    if (status === 'REMOVED') {
      if (!['POST', 'COMMENT', 'GAME_MESSAGE'].includes(report.targetType)) {
        return res.status(400).json({
          message: 'This target type cannot be removed with this action.'
        });
      }

      const targetId = Number.parseInt(report.targetId, 10);
      if (!Number.isSafeInteger(targetId) || targetId < 1) {
        return res.status(400).json({ message: 'Invalid reported content ID.' });
      }

      await prisma.$transaction(async tx => {
        if (report.targetType === 'POST') {
          const target = await tx.post.findUnique({
            where: { id: targetId },
            select: { id: true }
          });
          if (!target) throw new Error('MODERATION_TARGET_NOT_FOUND');
          await tx.comment.deleteMany({ where: { post_id: targetId } });
          await tx.like.deleteMany({ where: { post_id: targetId } });
          await tx.post.delete({ where: { id: targetId } });
        } else if (report.targetType === 'COMMENT') {
          const result = await tx.comment.deleteMany({ where: { id: targetId } });
          if (result.count !== 1) throw new Error('MODERATION_TARGET_NOT_FOUND');
        } else {
          const result = await tx.gameMessage.deleteMany({ where: { id: targetId } });
          if (result.count !== 1) throw new Error('MODERATION_TARGET_NOT_FOUND');
        }

        await tx.report.updateMany({
          where: {
            targetType: report.targetType,
            targetId: report.targetId,
            status: 'PENDING'
          },
          data: {
            status: 'REMOVED',
            resolvedAt,
            resolvedBy: req.user.id
          }
        });
      });

      return res.json({
        success: true,
        status: 'REMOVED',
        targetType: report.targetType,
        targetId: report.targetId
      });
    }

    const updated = await prisma.report.update({
      where: { id: reportId },
      data: {
        status,
        resolvedAt,
        resolvedBy: req.user.id
      }
    });

    return res.json(updated);
  } catch (error) {
    if (error && error.message === 'MODERATION_TARGET_NOT_FOUND') {
      return res.status(404).json({ message: 'Reported content no longer exists.' });
    }
    console.error('Resolve report error:', safeErrorMetadata(error));
    return res.status(500).json({ message: 'Server error resolving report.' });
  }
});

module.exports = router;
