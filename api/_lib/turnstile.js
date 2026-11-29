const crypto = require('crypto');
const { FIELD_LIMITS } = require('./validation');

const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/**
 * Verifies a Cloudflare Turnstile token against Cloudflare's Siteverify API.
 * Always fails closed if the secret key is missing, token is empty, or verification fails.
 */
async function verifyTurnstileToken(token, remoteIp, options = {}) {
  const secretKey = (options.secretKey ?? process.env.TURNSTILE_SECRET_KEY ?? '').trim();
  const fetchImpl = options.fetchImpl ?? global.fetch;

  if (!secretKey) {
    console.error('Turnstile secret key missing in environment variables.');
    return {
      ok: false,
      status: 500,
      code: 'missing-secret',
      message: 'Security verification is not configured on the server.'
    };
  }

  if (typeof token !== 'string' || !token.trim()) {
    return {
      ok: false,
      status: 400,
      code: 'missing-token',
      message: 'Please complete the security verification check before submitting.'
    };
  }

  const trimmedToken = token.trim();
  if (trimmedToken.length > FIELD_LIMITS.turnstileTokenMax) {
    return {
      ok: false,
      status: 400,
      code: 'invalid-token-length',
      message: 'Invalid security verification token.'
    };
  }

  if (typeof fetchImpl !== 'function') {
    console.error('Fetch API is unavailable for Turnstile verification.');
    return {
      ok: false,
      status: 500,
      code: 'fetch-unavailable',
      message: 'Security verification service is unavailable.'
    };
  }

  const params = new URLSearchParams();
  params.set('secret', secretKey);
  params.set('response', trimmedToken);
  params.set('idempotency_key', crypto.randomUUID());

  if (remoteIp && remoteIp !== 'unknown') {
    params.set('remoteip', remoteIp);
  }

  try {
    const response = await fetchImpl(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: params.toString(),
      signal: AbortSignal.timeout(8000)
    });

    if (!response.ok) {
      console.error('Turnstile siteverify returned HTTP error:', response.status);
      return {
        ok: false,
        status: 502,
        code: 'siteverify-http-error',
        message: 'Unable to verify security check right now. Please try again.'
      };
    }

    const result = await response.json();
    if (!result || result.success !== true) {
      const errorCodes = Array.isArray(result?.['error-codes']) ? result['error-codes'] : [];
      const isExpiredOrDuplicate = errorCodes.includes('timeout-or-duplicate');
      return {
        ok: false,
        status: 403,
        code: errorCodes[0] || 'verification-failed',
        message: isExpiredOrDuplicate
          ? 'Security verification expired. Please complete the check again.'
          : 'Security verification failed. Please complete the check and try again.'
      };
    }

    return { ok: true };
  } catch (error) {
    console.error('Turnstile verification request failed:', error?.name || 'Error');
    return {
      ok: false,
      status: 502,
      code: 'siteverify-network-error',
      message: 'Unable to reach security verification service. Please try again.'
    };
  }
}

module.exports = {
  TURNSTILE_VERIFY_URL,
  verifyTurnstileToken
};
