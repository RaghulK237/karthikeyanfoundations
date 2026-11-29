const {
  getClientIp,
  isHoneypotTriggered,
  extractTurnstileToken,
  validateAndSanitizeEnquiry
} = require('./_lib/validation');
const { verifyTurnstileToken } = require('./_lib/turnstile');
const { checkRateLimit } = require('./_lib/rateLimit');
const { sendEnquiryEmails } = require('./_lib/email');

/**
 * Parses request body defensively across Vercel Serverless and Express runtimes.
 */
function parseRequestBody(rawBody) {
  if (typeof rawBody === 'string') {
    try {
      return JSON.parse(rawBody);
    } catch {
      return null;
    }
  }
  return rawBody;
}

/**
 * Factory allowing dependency injection for testing while using production services by default.
 */
function createEnquiryHandler(deps = {}) {
  const rateLimitFn = deps.checkRateLimit ?? checkRateLimit;
  const verifyTurnstileFn = deps.verifyTurnstileToken ?? verifyTurnstileToken;
  const sendEmailsFn = deps.sendEnquiryEmails ?? sendEnquiryEmails;

  return async (req, res) => {
    if (req.method !== 'POST') {
      res.setHeader('Allow', ['POST']);
      return res.status(405).json({
        success: false,
        message: 'Method Not Allowed'
      });
    }

    const body = parseRequestBody(req.body);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid request body.'
      });
    }

    // 1. Serverless-persistent IP rate limiting (max 3 submissions per 10 minutes)
    const clientIp = getClientIp(req);
    const rateResult = await rateLimitFn(clientIp);
    if (typeof rateResult.limit === 'number') {
      res.setHeader('X-RateLimit-Limit', String(rateResult.limit));
      res.setHeader('X-RateLimit-Remaining', String(rateResult.remaining));
      res.setHeader('X-RateLimit-Reset', String(rateResult.reset));
    }

    if (!rateResult.ok) {
      if (rateResult.retryAfterSeconds) {
        res.setHeader('Retry-After', String(rateResult.retryAfterSeconds));
      }
      return res.status(rateResult.status || 429).json({
        success: false,
        message: rateResult.message
      });
    }

    // 2. Honeypot bot trap check
    if (isHoneypotTriggered(body)) {
      return res.status(400).json({
        success: false,
        message: 'Unable to process enquiry submission.'
      });
    }

    // 3. Strict server-side input validation & sanitization
    const validation = validateAndSanitizeEnquiry(body);
    if (!validation.valid) {
      return res.status(400).json({
        success: false,
        field: validation.field,
        message: validation.message
      });
    }

    // 4. Cloudflare Turnstile CAPTCHA token verification
    const turnstileToken = extractTurnstileToken(body);
    const turnstileResult = await verifyTurnstileFn(turnstileToken, clientIp);
    if (!turnstileResult.ok) {
      return res.status(turnstileResult.status || 403).json({
        success: false,
        message: turnstileResult.message
      });
    }

    // 5. Send enquiry emails via existing Nodemailer SMTP service
    try {
      await sendEmailsFn(validation.data);
      return res.status(200).json({
        success: true,
        message: 'Enquiry submitted successfully. Confirmation email sent.'
      });
    } catch (error) {
      if (error?.message === 'SMTP_NOT_CONFIGURED') {
        console.error('SMTP configuration missing in environment variables.');
        return res.status(500).json({
          success: false,
          message: 'SMTP credentials not configured on the deployment server.'
        });
      }

      console.error('Nodemailer Error:', error?.code || error?.name || 'SEND_FAILED');
      return res.status(500).json({
        success: false,
        message: 'Failed to send enquiry email. Please try again later.'
      });
    }
  };
}

const handler = createEnquiryHandler();
handler.createEnquiryHandler = createEnquiryHandler;

module.exports = handler;
