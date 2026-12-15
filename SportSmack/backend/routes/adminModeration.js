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
 * GET /api/admin/moderation/history
 * Bounded, cursor-paginated audit view of resolved reports.
 */
router.get('/history', async (req, res) => {
  try {
    const allowedStatuses = ['REVIEWED', 'DISMISSED', 'REMOVED'];
    const requestedStatus = String(req.query.status || 'ALL').toUpperCase();
    if (requestedStatus !== 'ALL' && !allowedStatuses.includes(requestedStatus)) {
      return res.status(400).json({ message: 'Invalid moderation history status.' });
    }

    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 25, 1), 50);
    const cursor = req.query.cursor === undefined
      ? null
      : Number.parseInt(req.query.cursor, 10);
    if (cursor !== null && (!Number.isSafeInteger(cursor) || cursor < 1)) {
      return res.status(400).json({ message: 'Invalid moderation history cursor.' });
    }

    const statuses = requestedStatus === 'ALL' ? allowedStatuses : [requestedStatus];
    const where = { status: { in: statuses } };
    const [total, rows] = await Promise.all([
      prisma.report.count({ where }),
      prisma.report.findMany({
        where,
        orderBy: [{ resolvedAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        include: {
          reporter: { select: { id: true, username: true } },
          resolver: { select: { id: true, username: true } }
        }
      })
    ]);

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const reports = await Promise.all(page.map(async report => ({
      ...report,
      targetPreview: await getTargetPreview(report)
    })));

    res.setHeader('Cache-Control', 'private, no-store');
    return res.json({
      reports,
      total,
      nextCursor: hasMore ? page[page.length - 1].id : null
    });
  } catch (error) {
    console.error('Moderation history error:', safeErrorMetadata(error));
    return res.status(500).json({ message: 'Server error fetching moderation history.' });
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

      let chatCardResult = null;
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
          // Serialize removals for the same author/game across API replicas. The
          // unique discipline row then records one strike per distinct message.
          const message = await tx.gameMessage.findUnique({
            where: { id: targetId },
            select: {
              id: true,
              userId: true,
              league: true,
              gameId: true
            }
          });
          if (!message) throw new Error('MODERATION_TARGET_NOT_FOUND');

          const lockKey = [
            'game-chat-card',
            message.userId,
            String(message.league).toLowerCase(),
            message.gameId
          ].join(':');
          await tx.$queryRawUnsafe(
            'WITH card_lock AS MATERIALIZED (SELECT pg_advisory_xact_lock(hashtextextended($1, 0))) SELECT 1::int AS locked FROM card_lock',
            lockKey
          );

          const normalizedLeague = String(message.league).trim().toLowerCase();
          const strikeScope = {
            userId: message.userId,
            league: normalizedLeague,
            gameId: message.gameId
          };
          // The ledger is keyed by the removed message ID, so multiple reports
          // for one message can never count as multiple offenses. It also keeps
          // automated moderation history out of the moderator-card calculation.
          const offenseNumber =
            await tx.gameChatStrike.count({ where: strikeScope }) + 1;
          const isSecondOffense = offenseNumber >= 2;
          const card = isSecondOffense ? 'RED' : 'YELLOW';
          await tx.gameChatStrike.create({
            data: {
              messageId: message.id,
              ...strikeScope,
              card
            }
          });

          const discipline = await tx.gameChatDiscipline.upsert({
            where: {
              userId_league_gameId: strikeScope
            },
            update: {},
            create: strikeScope
          });
          const updatedDiscipline = await tx.gameChatDiscipline.update({
            where: { id: discipline.id },
            data: {
              yellowCards: 1,
              redCards: isSecondOffense ? 1 : 0,
              banned: isSecondOffense
            }
          });

          await tx.notification.create({
            data: {
              user_id: message.userId,
              type: 'GAME_CHAT_CARD',
              message: isSecondOffense
                ? 'You received a red card and are banned from this game chat after a second removed message.'
                : 'You received a yellow card after a moderator removed one of your game chat messages. A second removed message will result in a red card and a game-chat ban.'
            }
          });

          const result = await tx.gameMessage.deleteMany({
            where: { id: targetId }
          });
          if (result.count !== 1) throw new Error('MODERATION_TARGET_NOT_FOUND');

          chatCardResult = {
            userId: message.userId,
            league: normalizedLeague,
            gameId: message.gameId,
            card,
            yellowCards: updatedDiscipline.yellowCards,
            redCards: updatedDiscipline.redCards,
            banned: updatedDiscipline.banned,
            notice: isSecondOffense
              ? 'A red card has been issued. This user is banned from this game chat.'
              : 'A yellow card has been issued for a removed chat message.'
          };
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

      // Redis-backed Socket.IO adapter delivers the notice to every API replica.
      // The event contains no reporter identity or report details.
      if (chatCardResult) {
        const io = req.app.get('io');
        if (io) {
          io.to(`game_${String(chatCardResult.league).toLowerCase()}_${chatCardResult.gameId}`)
            .emit('chat_moderation_notice', {
              userId: chatCardResult.userId,
              card: chatCardResult.card,
              banned: chatCardResult.banned,
              message: chatCardResult.notice
            });
        }
      }

      return res.json({
        success: true,
        status: 'REMOVED',
        targetType: report.targetType,
        targetId: report.targetId,
        ...(chatCardResult ? {
          chatCard: {
            card: chatCardResult.card,
            yellowCards: chatCardResult.yellowCards,
            redCards: chatCardResult.redCards,
            banned: chatCardResult.banned
          }
        } : {})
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
