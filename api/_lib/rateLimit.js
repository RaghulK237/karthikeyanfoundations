const { Ratelimit } = require('@upstash/ratelimit');
const { Redis } = require('@upstash/redis');

const RATE_LIMIT_MAX_REQUESTS = 3;
const RATE_LIMIT_WINDOW = '10 m';
const RATE_LIMIT_PREFIX = 'kf_enquiry_rl';

let cachedLimiterKey = '';
let cachedLimiter = null;

/**
 * Returns a cached Upstash Ratelimit instance keyed by environment credentials.
 */
function getRateLimiter() {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '').trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '').trim();

  if (!url || !token) {
    return null;
  }

  const cacheKey = `${url}|${token}`;
  if (cachedLimiter && cachedLimiterKey === cacheKey) {
    return cachedLimiter;
  }

  const redis = new Redis({ url, token });
  cachedLimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(RATE_LIMIT_MAX_REQUESTS, RATE_LIMIT_WINDOW),
    analytics: false,
    prefix: RATE_LIMIT_PREFIX
  });
  cachedLimiterKey = cacheKey;
  return cachedLimiter;
}

/**
 * Applies serverless-persistent IP rate limiting (max 3 submissions per 10 minutes per IP).
 */
async function checkRateLimit(clientIp, options = {}) {
  const limiter = options.limiter ?? getRateLimiter();

  if (!limiter) {
    console.error('Upstash Redis credentials missing in environment variables.');
    return {
      ok: false,
      status: 500,
      message: 'Rate limiting service is not configured on the server.'
    };
  }

  const identifier = `ip:${clientIp || 'unknown'}`;

  try {
    const { success, limit, remaining, reset } = await limiter.limit(identifier);
    const retryAfterSeconds = Math.max(1, Math.ceil((reset - Date.now()) / 1000));

    if (!success) {
      const retryMinutes = Math.ceil(retryAfterSeconds / 60);
      return {
        ok: false,
        status: 429,
        limit,
        remaining: 0,
        reset,
        retryAfterSeconds,
        message: `Too many enquiry submissions from your network. Please try again in ${retryMinutes} minute${retryMinutes === 1 ? '' : 's'}.`
      };
    }

    return {
      ok: true,
      limit,
      remaining,
      reset
    };
  } catch (error) {
    console.error('Upstash rate limit check failed:', error?.name || 'Error');
    return {
      ok: false,
      status: 503,
      message: 'Service temporarily unavailable. Please try again shortly.'
    };
  }
}

module.exports = {
  RATE_LIMIT_MAX_REQUESTS,
  RATE_LIMIT_WINDOW,
  checkRateLimit
};
