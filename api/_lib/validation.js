/**
 * Input validation, sanitization, honeypot detection, and trusted client IP extraction
 * for the Karthikeyan Foundations enquiry endpoint.
 */

const HONEYPOT_FIELD = 'website_url';

const ALLOWED_INTERESTS = [
  'KF Vaishnavi',
  'Joint Venture',
  'Individual Construction',
  'General Enquiry'
];

const FIELD_LIMITS = {
  nameMin: 2,
  nameMax: 100,
  phoneLength: 10,
  phoneMaxInput: 30,
  emailMin: 11, // minimum e.g. a@gmail.com
  emailMax: 254,
  interestMax: 100,
  messageMin: 1,
  messageMax: 2000,
  turnstileTokenMax: 4096
};

const CONTROL_CHARS_EXCEPT_NEWLINE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const HEADER_BREAK_CHARS = /[\r\n]/;
const URL_TEST_PATTERN = /(?:https?:\/\/|www\.)\S+/i;
const URL_MATCH_PATTERN = /(?:https?:\/\/|www\.)\S+/gi;
const SCRIPT_INJECTION_PATTERN = /<\s*script\b|javascript\s*:|on(?:error|load|click|mouseover)\s*=/i;
const GMAIL_LOCAL_PART_PATTERN = /^(?:[a-zA-Z0-9][a-zA-Z0-9.+_-]*[a-zA-Z0-9]|[a-zA-Z0-9])$/;
const PHONE_10_DIGIT_PATTERN = /^\d{10}$/;
const LETTER_PATTERN = /[a-zA-Z\u00C0-\u024F\u0B80-\u0BFF]/;

/**
 * Normalizes a single IP string (extracts first entry if comma-separated and strips IPv6-mapped prefix).
 */
function normalizeIp(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let ip = raw.split(',')[0].trim();
  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  return ip;
}

/**
 * Extracts client IP preferring platform-verified headers on Vercel and socket address locally.
 */
function getClientIp(req) {
  if (!req) return 'unknown';
  const headers = req.headers || {};

  // Vercel overwrites x-vercel-forwarded-for and x-real-ip at the edge
  const vercelForwarded = normalizeIp(headers['x-vercel-forwarded-for']);
  if (vercelForwarded) return vercelForwarded;

  if (process.env.VERCEL) {
    const realIp = normalizeIp(headers['x-real-ip']);
    if (realIp) return realIp;

    const forwarded = normalizeIp(headers['x-forwarded-for']);
    if (forwarded) return forwarded;
  }

  const socketIp = normalizeIp(req.socket?.remoteAddress || req.connection?.remoteAddress || req.ip);
  return socketIp || 'unknown';
}

/**
 * Escapes HTML special characters for safe interpolation into HTML emails.
 */
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Strips carriage returns and newlines from single-line strings to prevent email header injection.
 */
function sanitizeSingleLine(value) {
  return String(value)
    .replace(CONTROL_CHARS_EXCEPT_NEWLINE, '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Normalizes multi-line message text while stripping disallowed control characters.
 */
function sanitizeMessage(value) {
  return String(value)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(CONTROL_CHARS_EXCEPT_NEWLINE, '')
    .trim();
}

/**
 * Checks whether the hidden honeypot field was populated (indicating automated bot activity).
 */
function isHoneypotTriggered(body) {
  if (!body || typeof body !== 'object') return false;
  const val = body[HONEYPOT_FIELD];
  if (val === undefined || val === null) return false;
  if (typeof val !== 'string') return true;
  return val.length > 0;
}

/**
 * Extracts the Turnstile response token from supported request body keys.
 */
function extractTurnstileToken(body) {
  if (!body || typeof body !== 'object') return '';
  const raw = body.turnstileToken ?? body['cf-turnstile-response'] ?? '';
  return typeof raw === 'string' ? raw.trim() : '';
}

/**
 * Validates and sanitizes all enquiry form inputs strictly on the server.
 */
function validateAndSanitizeEnquiry(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { valid: false, message: 'Invalid request payload.' };
  }

  const rawFields = ['name', 'phone', 'email', 'interest', 'message'];
  for (const key of rawFields) {
    if (body[key] !== undefined && body[key] !== null && typeof body[key] !== 'string') {
      return { valid: false, field: key, message: `Invalid data format for ${key}.` };
    }
  }

  const rawName = body.name || '';
  const rawPhone = body.phone || '';
  const rawEmail = body.email || '';
  const rawInterest = body.interest || '';
  const rawMessage = body.message || '';

  // Reject overt header-injection attempts in single-line inputs
  if (
    HEADER_BREAK_CHARS.test(rawName) ||
    HEADER_BREAK_CHARS.test(rawPhone) ||
    HEADER_BREAK_CHARS.test(rawEmail) ||
    HEADER_BREAK_CHARS.test(rawInterest)
  ) {
    return { valid: false, message: 'Malformed input characters detected.' };
  }

  const name = sanitizeSingleLine(rawName);
  const email = rawEmail.replace(CONTROL_CHARS_EXCEPT_NEWLINE, '').trim();
  const interest = sanitizeSingleLine(rawInterest);
  const message = sanitizeMessage(rawMessage);

  // 1. Validate Name
  if (!name) {
    return { valid: false, field: 'name', message: 'Full Name is required.' };
  }
  if (name.length < FIELD_LIMITS.nameMin || name.length > FIELD_LIMITS.nameMax) {
    return {
      valid: false,
      field: 'name',
      message: `Full Name must be between ${FIELD_LIMITS.nameMin} and ${FIELD_LIMITS.nameMax} characters.`
    };
  }
  if (!LETTER_PATTERN.test(name) || /[<>]/.test(name) || URL_TEST_PATTERN.test(name)) {
    return { valid: false, field: 'name', message: 'Please enter a valid Full Name.' };
  }

  // 2. Validate Phone (strictly 10 digits 0-9, no spaces, hyphens, or country codes; never truncate)
  if (!rawPhone || rawPhone.length > FIELD_LIMITS.phoneMaxInput || !PHONE_10_DIGIT_PATTERN.test(rawPhone)) {
    return {
      valid: false,
      field: 'phone',
      message: 'Please enter a valid 10-digit phone number.'
    };
  }
  const phone = rawPhone;

  // 3. Validate Email (strictly Gmail ending in @gmail.com, case-insensitive domain, preserving +aliases)
  const emailParts = email.split('@');
  const localPart = emailParts.length === 2 ? emailParts[0] : '';
  const domainPart = emailParts.length === 2 ? emailParts[1] : '';
  if (
    !email ||
    email.length < FIELD_LIMITS.emailMin ||
    email.length > FIELD_LIMITS.emailMax ||
    emailParts.length !== 2 ||
    domainPart.toLowerCase() !== 'gmail.com' ||
    localPart.length < 1 ||
    localPart.length > 64 ||
    localPart.includes('..') ||
    !GMAIL_LOCAL_PART_PATTERN.test(localPart)
  ) {
    return {
      valid: false,
      field: 'email',
      message: 'Please enter a valid Gmail address ending in @gmail.com.'
    };
  }
  const normalizedEmail = `${localPart}@gmail.com`;

  // 4. Validate Interest
  if (!interest) {
    return { valid: false, field: 'interest', message: 'Please select what you are Interested In.' };
  }
  if (interest.length > FIELD_LIMITS.interestMax || !ALLOWED_INTERESTS.includes(interest)) {
    return { valid: false, field: 'interest', message: 'Please select a valid project or service option.' };
  }

  // 5. Validate Message
  if (!message || message.length < FIELD_LIMITS.messageMin) {
    return { valid: false, field: 'message', message: 'Message is required.' };
  }
  if (message.length > FIELD_LIMITS.messageMax) {
    return {
      valid: false,
      field: 'message',
      message: `Message must not exceed ${FIELD_LIMITS.messageMax} characters.`
    };
  }
  const urlMatches = message.match(URL_MATCH_PATTERN) || [];
  if (SCRIPT_INJECTION_PATTERN.test(message) || urlMatches.length >= 2) {
    return {
      valid: false,
      field: 'message',
      message: 'Your message contains unsupported links or disallowed formatting.'
    };
  }

  return {
    valid: true,
    data: {
      name,
      phone,
      email: normalizedEmail,
      interest,
      message
    }
  };
}

module.exports = {
  HONEYPOT_FIELD,
  ALLOWED_INTERESTS,
  FIELD_LIMITS,
  getClientIp,
  escapeHtml,
  isHoneypotTriggered,
  extractTurnstileToken,
  validateAndSanitizeEnquiry
};
