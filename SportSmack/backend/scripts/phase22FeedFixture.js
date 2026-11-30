'use strict';

require('dotenv').config();

const FIXTURE_USERNAME_PREFIX = 'ss22fixture_';
const FIXTURE_EMAIL_SUFFIX = '@sportsmack.invalid';
const BATCH_SIZE = 1000;
const CHILD_DELETE_BATCH_SIZE = 5000;

function validateTarget({ env = process.env, args = process.argv.slice(2) } = {}) {
  if (!args.includes('--confirm-staging')) {
    throw new Error('Refusing to run: add --confirm-staging only after verifying DATABASE_URL points to the STAGING PostgreSQL service.');
  }
  if (env.SPORTSMACK_FIXTURE_TARGET !== 'staging') {
    throw new Error('Refusing to run: set SPORTSMACK_FIXTURE_TARGET=staging explicitly.');
  }
  if (!env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required and must be copied from the staging PostgreSQL service.');
  }
  if (String(env.NODE_ENV || '').toLowerCase() === 'production') {
    throw new Error('Refusing to run with NODE_ENV=production.');
  }

  const railwayProject = String(env.RAILWAY_PROJECT_NAME || '');
  if (railwayProject && !/staging/i.test(railwayProject)) {
    throw new Error('Refusing to run: RAILWAY_PROJECT_NAME is present but does not identify a staging project.');
  }
  const railwayEnvironment = String(env.RAILWAY_ENVIRONMENT_NAME || '');
  if (railwayEnvironment && /prod/i.test(railwayEnvironment) && !/staging/i.test(railwayProject)) {
    throw new Error('Refusing to run in a Railway production environment.');
  }

  let parsed;
  try {
    parsed = new URL(env.DATABASE_URL);
  } catch {
    throw new Error('DATABASE_URL is not a valid URL.');
  }
  if (!env.SPORTSMACK_FIXTURE_STAGING_DB_HOST || env.SPORTSMACK_FIXTURE_STAGING_DB_HOST !== parsed.hostname) {
    throw new Error('Refusing to run: set SPORTSMACK_FIXTURE_STAGING_DB_HOST to the exact hostname copied from the staging DATABASE_URL.');
  }
  if (/ssnew-production/i.test(parsed.hostname)) {
    throw new Error('Refusing to run against the known production API hostname.');
  }

  return {
    host: parsed.hostname,
    database: parsed.pathname.replace(/^\//, '') || '(default)',
    project: railwayProject || '(not supplied)',
    environment: railwayEnvironment || '(not supplied)'
  };
}

function chunk(items, size) {
  const result = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}

async function findFixtureUsers(prisma) {
  return prisma.user.findMany({
    where: {
      username: { startsWith: FIXTURE_USERNAME_PREFIX },
      email: { endsWith: FIXTURE_EMAIL_SUFFIX }
    },
    select: { id: true }
  });
}

async function cleanupFixture(prisma) {
  const users = await findFixtureUsers(prisma);
  const userIds = users.map(user => user.id);
  if (!userIds.length) {
    return { usersDeleted: 0, postsDeleted: 0, likesDeleted: 0, commentsDeleted: 0, friendshipsDeleted: 0, blocksDeleted: 0 };
  }

  const posts = await prisma.post.findMany({
    where: { user_id: { in: userIds } },
    select: { id: true }
  });
  const postIds = posts.map(post => post.id);
  let likesDeleted = 0;
  let commentsDeleted = 0;

  for (const ids of chunk(postIds, CHILD_DELETE_BATCH_SIZE)) {
    const likes = await prisma.like.deleteMany({ where: { post_id: { in: ids } } });
    const comments = await prisma.comment.deleteMany({ where: { post_id: { in: ids } } });
    likesDeleted += likes.count;
    commentsDeleted += comments.count;
  }

  const friendships = await prisma.friendship.deleteMany({
    where: { OR: [{ user_id: { in: userIds } }, { friend_id: { in: userIds } }] }
  });
  const blocks = await prisma.block.deleteMany({
    where: { OR: [{ blockerId: { in: userIds } }, { blockedId: { in: userIds } }] }
  });
  const deletedPosts = await prisma.post.deleteMany({ where: { user_id: { in: userIds } } });
  const deletedUsers = await prisma.user.deleteMany({ where: { id: { in: userIds } } });

  return {
    usersDeleted: deletedUsers.count,
    postsDeleted: deletedPosts.count,
    likesDeleted,
    commentsDeleted,
    friendshipsDeleted: friendships.count,
    blocksDeleted: blocks.count
  };
}

async function createManyInBatches(delegate, rows, size = BATCH_SIZE) {
  let created = 0;
  for (const batch of chunk(rows, size)) {
    const result = await delegate.createMany({ data: batch });
    created += result.count;
  }
  return created;
}

async function seedFixture(prisma) {
  // Re-running --seed replaces only records in this script's dedicated namespace.
  const priorCleanup = await cleanupFixture(prisma);
  const userCount = 1000;
  const postCount = 50000;
  const friendshipCount = 10000;
  const blockCount = 500;
  const likesPerPost = 5;
  const commentCount = 50000;

  const users = Array.from({ length: userCount }, (_, i) => ({
    username: FIXTURE_USERNAME_PREFIX + String(i).padStart(4, '0'),
    email: FIXTURE_USERNAME_PREFIX + String(i).padStart(4, '0') + FIXTURE_EMAIL_SUFFIX,
    password_hash: 'NON_AUTHENTICATABLE_PHASE22_FIXTURE_ACCOUNT',
    postPrivacy: i % 5 === 0 ? 'FRIENDS_ONLY' : 'PUBLIC',
    isVerified: false
  }));
  await createManyInBatches(prisma.user, users);

  const createdUsers = await findFixtureUsers(prisma);
  const userIds = createdUsers.map(user => user.id).sort((a, b) => a - b);
  if (userIds.length !== userCount) {
    throw new Error('Expected ' + userCount + ' fixture users; found ' + userIds.length + '. Cleanup and retry.');
  }

  const posts = Array.from({ length: postCount }, (_, i) => ({
    content: 'SportSmack Phase 22 synthetic feed fixture post ' + (i + 1),
    user_id: userIds[i % userIds.length],
    created_at: new Date(Date.now() - (i % 30) * 86400000)
  }));
  await createManyInBatches(prisma.post, posts);

  const createdPosts = await prisma.post.findMany({
    where: { user_id: { in: userIds } },
    orderBy: { id: 'asc' },
    select: { id: true }
  });
  if (createdPosts.length !== postCount) {
    throw new Error('Expected ' + postCount + ' fixture posts; found ' + createdPosts.length + '. Cleanup and retry.');
  }

  const friendships = [];
  for (let i = 0; i < userCount; i++) {
    for (let offset = 1; offset <= 10; offset++) {
      friendships.push({
        user_id: userIds[i],
        friend_id: userIds[(i + offset) % userCount],
        status: 'ACCEPTED'
      });
    }
  }
  if (friendships.length !== friendshipCount) throw new Error('Unexpected friendship fixture count.');
  await createManyInBatches(prisma.friendship, friendships);

  const blocks = Array.from({ length: blockCount }, (_, i) => ({
    blockerId: userIds[i],
    blockedId: userIds[(i + 501) % userCount]
  }));
  await createManyInBatches(prisma.block, blocks);

  let likes = [];
  let comments = [];
  for (let i = 0; i < createdPosts.length; i++) {
    const postId = createdPosts[i].id;
    for (let offset = 0; offset < likesPerPost; offset++) {
      likes.push({
        post_id: postId,
        user_id: userIds[(i * 7 + offset * 137 + 1) % userCount]
      });
    }
    comments.push({
      post_id: postId,
      user_id: userIds[(i * 13 + 17) % userCount],
      content: 'Synthetic Phase 22 fixture comment ' + (i + 1)
    });
    if (likes.length >= BATCH_SIZE * 5) {
      await createManyInBatches(prisma.like, likes, BATCH_SIZE * 5);
      likes = [];
    }
    if (comments.length >= BATCH_SIZE) {
      await createManyInBatches(prisma.comment, comments, BATCH_SIZE);
      comments = [];
    }
  }
  if (likes.length) await createManyInBatches(prisma.like, likes, BATCH_SIZE * 5);
  if (comments.length) await createManyInBatches(prisma.comment, comments, BATCH_SIZE);

  return {
    priorCleanup,
    created: {
      users: userIds.length,
      posts: createdPosts.length,
      acceptedFriendships: friendships.length,
      blocks: blocks.length,
      likes: postCount * likesPerPost,
      comments: commentCount
    },
    sample: {
      userId: userIds[0],
      postId: createdPosts[createdPosts.length - 1].id
    },
    namespace: FIXTURE_USERNAME_PREFIX + '* / ' + FIXTURE_USERNAME_PREFIX + '*' + FIXTURE_EMAIL_SUFFIX
  };
}

async function main() {
  const target = validateTarget();
  const mode = process.argv.includes('--seed') ? 'seed' : process.argv.includes('--cleanup') ? 'cleanup' : null;
  if (!mode || (process.argv.includes('--seed') && process.argv.includes('--cleanup'))) {
    throw new Error('Choose exactly one operation: --seed OR --cleanup.');
  }

  console.log('Phase 22 fixture target confirmation:', JSON.stringify(target));
  console.log('Fixture namespace:', FIXTURE_USERNAME_PREFIX, 'and', '*' + FIXTURE_EMAIL_SUFFIX);

  const prisma = require('../lib/prisma');
  try {
    const result = mode === 'seed' ? await seedFixture(prisma) : await cleanupFixture(prisma);
    console.log(JSON.stringify({ mode, result }, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error('Phase 22 feed fixture failed:', error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  FIXTURE_USERNAME_PREFIX,
  validateTarget,
  chunk,
  cleanupFixture,
  seedFixture
};
