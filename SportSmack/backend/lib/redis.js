const safeErrorMetadata = require('./safeErrorMetadata');
const Redis = require('ioredis');

const redisUrl = process.env.REDIS_URL;

if (!redisUrl) {
  throw new Error(
    'REDIS_URL environment variable is required.'
  );
}

const redisOptions = require('./redisOptions');

const redis = new Redis(redisUrl, redisOptions());

redis.on('connect', () => {
  console.log('Redis connection established.');
});

redis.on('ready', () => {
  console.log('Redis connection ready.');
});

redis.on('error', error => {
  console.error('Backend operation failed; details redacted:', safeErrorMetadata(error));
});

redis.on('close', () => {
  console.warn('Redis connection closed.');
});

module.exports = redis;
