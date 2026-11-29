const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const nodemailer = require('nodemailer');

const configHandler = require('../api/config');
const enquiryHandler = require('../api/enquiry');
const { createEnquiryHandler } = require('../api/enquiry');
const {
  getClientIp,
  isHoneypotTriggered,
  validateAndSanitizeEnquiry
} = require('../api/_lib/validation');
const { verifyTurnstileToken } = require('../api/_lib/turnstile');
const { checkRateLimit } = require('../api/_lib/rateLimit');
const { sendEnquiryEmails } = require('../api/_lib/email');
const { validateGmailAddress, validatePhoneNumber } = require('../js/main');

function makeValidPayload(overrides = {}) {
  return {
    name: 'Arjun Karthik',
    phone: '9445098790',
    email: 'arjun.karthik@gmail.com',
    interest: 'KF Vaishnavi',
    message: 'Interested in 3 BHK flat availability and floor plan details.',
    website_url: '',
    turnstileToken: 'valid-turnstile-token',
    ...overrides
  };
}

function createMemorySlidingLimiter(maxRequests = 3, windowMs = 10 * 60 * 1000) {
  const hits = new Map();
  return {
    async limit(identifier) {
      const now = Date.now();
      const recent = (hits.get(identifier) || []).filter((ts) => now - ts < windowMs);
      if (recent.length >= maxRequests) {
        const oldest = recent[0];
        hits.set(identifier, recent);
        return {
          success: false,
          limit: maxRequests,
          remaining: 0,
          reset: oldest + windowMs
        };
      }
      recent.push(now);
      hits.set(identifier, recent);
      return {
        success: true,
        limit: maxRequests,
        remaining: maxRequests - recent.length,
        reset: recent[0] + windowMs
      };
    }
  };
}

async function startTestServer(handler) {
  const app = express();
  app.use(express.json());
  app.all('/api/config', configHandler);
  app.all('/api/enquiry', handler);

  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        close: () => new Promise((res) => server.close(res))
      });
    });
  });
}

test('Scenario 1 & 8: Genuine enquiry with valid CAPTCHA succeeds and formats recipient + confirmation emails safely', async () => {
  const sentEmails = [];
  const jsonTransport = nodemailer.createTransport({ jsonTransport: true });
  const spyTransporter = {
    async sendMail(mailOptions) {
      const result = await jsonTransport.sendMail(mailOptions);
      sentEmails.push(JSON.parse(result.message));
      return result;
    }
  };

  const limiter = createMemorySlidingLimiter(3, 600_000);
  const handler = createEnquiryHandler({
    checkRateLimit: (ip) => checkRateLimit(ip, { limiter }),
    verifyTurnstileToken: (token, ip) =>
      verifyTurnstileToken(token, ip, {
        secretKey: 'test-secret',
        fetchImpl: async () => ({
          ok: true,
          json: async () => ({ success: true })
        })
      }),
    sendEnquiryEmails: (data) => sendEnquiryEmails(data, { transporter: spyTransporter })
  });

  const server = await startTestServer(handler);
  try {
    const response = await fetch(`${server.baseUrl}/api/enquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        makeValidPayload({
          name: "Priya & Ramesh O'Connor",
          message: "Looking for 3 BHK flat at KF Vaishnavi <3.\nCall after 5 PM."
        })
      )
    });

    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.success, true);
    assert.equal(sentEmails.length, 2);

    // Check admin recipient email
    const adminMail = sentEmails[0];
    assert.equal(adminMail.to[0].address, process.env.RECEIVER_EMAIL || 'raghulk966@gmail.com');
    assert.equal(adminMail.subject, 'New Enquiry Received - KF Vaishnavi');
    assert.ok(adminMail.html.includes('Priya &amp; Ramesh O&#39;Connor'), 'Admin HTML must escape & and apostrophe');
    assert.ok(adminMail.html.includes('&lt;3.'), 'Admin HTML must escape < in message');
    assert.ok(adminMail.text.includes('9445098790'), 'Entered 10-digit phone number must be preserved');

    // Check customer confirmation email
    const customerMail = sentEmails[1];
    assert.equal(customerMail.to[0].address, 'arjun.karthik@gmail.com');
    assert.equal(customerMail.subject, 'Thank You for Contacting Karthikeyan Foundations');
    assert.ok(customerMail.html.includes('Karthikeyan Foundations'));
    assert.ok(customerMail.html.includes('Priya &amp; Ramesh O&#39;Connor'));
  } finally {
    await server.close();
  }
});

test('Scenario 2: Submission without CAPTCHA token fails and sends no email', async () => {
  let emailAttempted = false;
  let turnstileApiCalled = false;
  const limiter = createMemorySlidingLimiter(3, 600_000);

  const handler = createEnquiryHandler({
    checkRateLimit: (ip) => checkRateLimit(ip, { limiter }),
    verifyTurnstileToken: (token, ip) =>
      verifyTurnstileToken(token, ip, {
        secretKey: 'test-secret',
        fetchImpl: async () => {
          turnstileApiCalled = true;
          return { ok: true, json: async () => ({ success: true }) };
        }
      }),
    sendEnquiryEmails: async () => {
      emailAttempted = true;
    }
  });

  const server = await startTestServer(handler);
  try {
    const resMissing = await fetch(`${server.baseUrl}/api/enquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(makeValidPayload({ turnstileToken: '' }))
    });
    const body = await resMissing.json();
    assert.equal(resMissing.status, 400);
    assert.equal(body.success, false);
    assert.equal(turnstileApiCalled, false);
    assert.equal(emailAttempted, false);
  } finally {
    await server.close();
  }
});

test('Scenario 3: Invalid or expired CAPTCHA token fails and sends no email', async () => {
  let emailAttempted = false;
  const limiter = createMemorySlidingLimiter(3, 600_000);

  const handler = createEnquiryHandler({
    checkRateLimit: (ip) => checkRateLimit(ip, { limiter }),
    verifyTurnstileToken: (token, ip) =>
      verifyTurnstileToken(token, ip, {
        secretKey: 'test-secret',
        fetchImpl: async () => ({
          ok: true,
          json: async () => ({
            success: false,
            'error-codes': token === 'expired-token' ? ['timeout-or-duplicate'] : ['invalid-input-response']
          })
        })
      }),
    sendEnquiryEmails: async () => {
      emailAttempted = true;
    }
  });

  const server = await startTestServer(handler);
  try {
    const resInvalid = await fetch(`${server.baseUrl}/api/enquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(makeValidPayload({ turnstileToken: 'bad-token' }))
    });
    const bodyInvalid = await resInvalid.json();
    assert.equal(resInvalid.status, 403);
    assert.equal(bodyInvalid.success, false);
    assert.match(bodyInvalid.message, /verification failed/i);

    const resExpired = await fetch(`${server.baseUrl}/api/enquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(makeValidPayload({ turnstileToken: 'expired-token' }))
    });
    const bodyExpired = await resExpired.json();
    assert.equal(resExpired.status, 403);
    assert.equal(bodyExpired.success, false);
    assert.match(bodyExpired.message, /expired/i);

    assert.equal(emailAttempted, false);
  } finally {
    await server.close();
  }
});

test('Scenario 4: Filled honeypot field is rejected before Turnstile or email', async () => {
  let turnstileCalled = false;
  let emailAttempted = false;
  const limiter = createMemorySlidingLimiter(3, 600_000);

  const handler = createEnquiryHandler({
    checkRateLimit: (ip) => checkRateLimit(ip, { limiter }),
    verifyTurnstileToken: async () => {
      turnstileCalled = true;
      return { ok: true };
    },
    sendEnquiryEmails: async () => {
      emailAttempted = true;
    }
  });

  const server = await startTestServer(handler);
  try {
    const response = await fetch(`${server.baseUrl}/api/enquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(makeValidPayload({ website_url: 'http://spam-site.example' }))
    });
    const body = await response.json();
    assert.equal(response.status, 400);
    assert.equal(body.success, false);
    assert.equal(turnstileCalled, false);
    assert.equal(emailAttempted, false);
    assert.equal(isHoneypotTriggered({ website_url: 'bot' }), true);
    assert.equal(isHoneypotTriggered({ website_url: '' }), false);
  } finally {
    await server.close();
  }
});

test('Scenario 5: More than 3 submissions within 10 minutes from same IP is rate-limited (HTTP 429)', async () => {
  let emailCount = 0;
  const limiter = createMemorySlidingLimiter(3, 10 * 60 * 1000);

  const handler = createEnquiryHandler({
    checkRateLimit: (ip) => checkRateLimit(ip, { limiter }),
    verifyTurnstileToken: async () => ({ ok: true }),
    sendEnquiryEmails: async () => {
      emailCount += 1;
    }
  });

  const server = await startTestServer(handler);
  try {
    // Submissions 1, 2, 3 succeed for IP 203.0.113.10
    for (let i = 1; i <= 3; i += 1) {
      const res = await fetch(`${server.baseUrl}/api/enquiry`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-vercel-forwarded-for': '203.0.113.10'
        },
        body: JSON.stringify(makeValidPayload())
      });
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('x-ratelimit-remaining'), String(3 - i));
    }

    // Submission 4 within 10 minutes is rejected with 429
    const blockedRes = await fetch(`${server.baseUrl}/api/enquiry`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-vercel-forwarded-for': '203.0.113.10'
      },
      body: JSON.stringify(makeValidPayload())
    });
    const blockedBody = await blockedRes.json();
    assert.equal(blockedRes.status, 429);
    assert.equal(blockedBody.success, false);
    assert.ok(Number(blockedRes.headers.get('retry-after')) > 0);
    assert.equal(emailCount, 3);

    // Different IP is still allowed
    const otherIpRes = await fetch(`${server.baseUrl}/api/enquiry`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-vercel-forwarded-for': '203.0.113.99'
      },
      body: JSON.stringify(makeValidPayload())
    });
    assert.equal(otherIpRes.status, 200);
    assert.equal(emailCount, 4);
  } finally {
    await server.close();
  }
});

test('Scenario 6: Strict Gmail-only email validation (frontend + backend)', async () => {
  const sentEmails = [];
  const limiter = createMemorySlidingLimiter(30, 600_000);

  const handler = createEnquiryHandler({
    checkRateLimit: (ip) => checkRateLimit(ip, { limiter }),
    verifyTurnstileToken: async () => ({ ok: true }),
    sendEnquiryEmails: async (data) => {
      sentEmails.push(data);
    }
  });

  const expectedError = 'Please enter a valid Gmail address ending in @gmail.com.';

  // 1-3: Accepted Gmail cases
  const validEmails = [
    ['example@gmail.com', 'example@gmail.com'],
    ['  User.Name@GMAIL.COM  ', 'User.Name@gmail.com'],
    ['example+enquiry@gmail.com', 'example+enquiry@gmail.com']
  ];

  // 4-8: Rejected non-Gmail, missing, and malformed cases
  const invalidEmails = [
    'user@yahoo.com',
    'user@outlook.com',
    'user@hotmail.com',
    'student@annauniv.edu',
    'student@college.ac.in',
    '',
    '   ',
    '@gmail.com',
    'bad..user@gmail.com',
    '.user@gmail.com',
    'user.@gmail.com',
    'user+@gmail.com',
    'user@gmail.com.evil.com',
    'user@googlemail.com',
    'user name@gmail.com',
    'user@gmail.com\r\nBcc:evil@gmail.com'
  ];

  const server = await startTestServer(handler);
  try {
    for (const [inputEmail, expectedNormalized] of validEmails) {
      const fe = validateGmailAddress(inputEmail);
      assert.equal(fe.valid, true, `Frontend must accept "${inputEmail}"`);
      assert.equal(fe.email, expectedNormalized);

      const res = await fetch(`${server.baseUrl}/api/enquiry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(makeValidPayload({ email: inputEmail }))
      });
      const body = await res.json();
      assert.equal(res.status, 200, `Backend must accept "${inputEmail}"`);
      assert.equal(body.success, true);
    }
    assert.equal(sentEmails.length, validEmails.length);
    assert.equal(sentEmails[2].email, 'example+enquiry@gmail.com');

    for (const badEmail of invalidEmails) {
      const fe = validateGmailAddress(badEmail);
      assert.equal(fe.valid, false, `Frontend must reject "${badEmail}"`);
      assert.equal(fe.message, expectedError);

      const res = await fetch(`${server.baseUrl}/api/enquiry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(makeValidPayload({ email: badEmail }))
      });
      const body = await res.json();
      assert.equal(res.status, 400, `Backend must reject "${badEmail}" with 400`);
      assert.equal(body.success, false);
      if (!/[\r\n]/.test(badEmail)) {
        assert.equal(body.field, 'email');
        assert.equal(body.message, expectedError);
      }
    }

    // Also reject omitted email field
    const missingRes = await fetch(`${server.baseUrl}/api/enquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Arjun Karthik',
        phone: '9445098790',
        interest: 'KF Vaishnavi',
        message: 'Enquiry message',
        website_url: '',
        turnstileToken: 'valid-turnstile-token'
      })
    });
    const missingBody = await missingRes.json();
    assert.equal(missingRes.status, 400);
    assert.equal(missingBody.field, 'email');
    assert.equal(missingBody.message, expectedError);

    assert.equal(sentEmails.length, validEmails.length, 'No invalid emails may trigger email delivery');
  } finally {
    await server.close();
  }
});

test('Scenario 6b: Strict 10-digit phone number validation (frontend + backend)', async () => {
  const sentEmails = [];
  const limiter = createMemorySlidingLimiter(30, 600_000);

  const handler = createEnquiryHandler({
    checkRateLimit: (ip) => checkRateLimit(ip, { limiter }),
    verifyTurnstileToken: async () => ({ ok: true }),
    sendEnquiryEmails: async (data) => {
      sentEmails.push(data);
    }
  });

  const expectedError = 'Please enter a valid 10-digit phone number.';
  const validPhones = ['9445098790', '9876543210'];
  const invalidPhones = [
    '944509879',
    '94450987901',
    '+919445098790',
    '94450ABCDE',
    '94450-98790',
    '94450 98790',
    ' 9445098790',
    '9445098790 ',
    '(944)5098790',
    ''
  ];

  const server = await startTestServer(handler);
  try {
    for (const goodPhone of validPhones) {
      const fe = validatePhoneNumber(goodPhone);
      assert.equal(fe.valid, true, `Frontend must accept "${goodPhone}"`);
      assert.equal(fe.phone, goodPhone);

      const res = await fetch(`${server.baseUrl}/api/enquiry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(makeValidPayload({ phone: goodPhone }))
      });
      const body = await res.json();
      assert.equal(res.status, 200, `Backend must accept "${goodPhone}"`);
      assert.equal(body.success, true);
    }
    assert.equal(sentEmails.length, validPhones.length);
    assert.equal(sentEmails[0].phone, '9445098790');
    assert.equal(sentEmails[1].phone, '9876543210');

    for (const badPhone of invalidPhones) {
      const fe = validatePhoneNumber(badPhone);
      assert.equal(fe.valid, false, `Frontend must reject "${badPhone}"`);
      assert.equal(fe.message, expectedError);

      const res = await fetch(`${server.baseUrl}/api/enquiry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(makeValidPayload({ phone: badPhone }))
      });
      const body = await res.json();
      assert.equal(res.status, 400, `Backend must reject "${badPhone}" with 400`);
      assert.equal(body.success, false);
      assert.equal(body.field, 'phone');
      assert.equal(body.message, expectedError);
    }

    assert.equal(sentEmails.length, validPhones.length, 'No invalid phones may trigger email delivery');
  } finally {
    await server.close();
  }
});

test('Scenario 7: Empty required fields, disallowed options, oversized inputs, and XSS/spam payloads fail', async () => {
  let emailAttempted = false;
  const limiter = createMemorySlidingLimiter(30, 600_000);

  const handler = createEnquiryHandler({
    checkRateLimit: (ip) => checkRateLimit(ip, { limiter }),
    verifyTurnstileToken: async () => ({ ok: true }),
    sendEnquiryEmails: async () => {
      emailAttempted = true;
    }
  });

  const invalidPayloads = [
    makeValidPayload({ name: '' }),
    makeValidPayload({ name: '   ' }),
    makeValidPayload({ name: 'A' }),
    makeValidPayload({ name: 'http://spam.example' }),
    makeValidPayload({ name: '123456' }),
    makeValidPayload({ interest: '' }),
    makeValidPayload({ interest: 'Arbitrary Subject\r\nBcc:evil@gmail.com' }),
    makeValidPayload({ message: '' }),
    makeValidPayload({ message: '   ' }),
    makeValidPayload({ message: 'a'.repeat(2001) }),
    makeValidPayload({ message: '<script>alert(1)</script>' }),
    makeValidPayload({ message: 'Visit https://spam1.example and https://spam2.example' }),
    makeValidPayload({ name: { $ne: '' } })
  ];

  const server = await startTestServer(handler);
  try {
    for (const badPayload of invalidPayloads) {
      const res = await fetch(`${server.baseUrl}/api/enquiry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(badPayload)
      });
      const body = await res.json();
      assert.equal(res.status, 400, `Expected 400 for payload: ${JSON.stringify(badPayload)}`);
      assert.equal(body.success, false);
    }
    assert.equal(emailAttempted, false);
  } finally {
    await server.close();
  }
});

test('Security checks: fails closed without Upstash/Turnstile secrets, trusts only Vercel IP headers, and never leaks secrets in /api/config', async () => {
  const prevSite = process.env.TURNSTILE_SITE_KEY;
  const prevSecret = process.env.TURNSTILE_SECRET_KEY;
  const prevRedisUrl = process.env.UPSTASH_REDIS_REST_URL;
  const prevRedisTok = process.env.UPSTASH_REDIS_REST_TOKEN;

  try {
    process.env.TURNSTILE_SITE_KEY = 'public-site-key';
    process.env.TURNSTILE_SECRET_KEY = 'super-secret-turnstile';
    process.env.UPSTASH_REDIS_REST_URL = '';
    process.env.UPSTASH_REDIS_REST_TOKEN = '';

    // Rate limit must fail closed (no in-memory fallback) when Upstash is missing
    const rlMissing = await checkRateLimit('127.0.0.1');
    assert.equal(rlMissing.ok, false);
    assert.equal(rlMissing.status, 500);

    // Turnstile must fail closed when secret is missing
    const tsMissing = await verifyTurnstileToken('token', '127.0.0.1', { secretKey: '' });
    assert.equal(tsMissing.ok, false);
    assert.equal(tsMissing.status, 500);

    // Client IP extraction must ignore spoofed x-forwarded-for outside Vercel
    delete process.env.VERCEL;
    const spoofedLocalReq = {
      headers: { 'x-forwarded-for': '1.2.3.4' },
      socket: { remoteAddress: '::ffff:127.0.0.1' }
    };
    assert.equal(getClientIp(spoofedLocalReq), '127.0.0.1');

    // Public /api/config returns only turnstileSiteKey and never secret keys
    const server = await startTestServer(enquiryHandler);
    try {
      const cfgRes = await fetch(`${server.baseUrl}/api/config`);
      const cfgText = await cfgRes.text();
      const cfgJson = JSON.parse(cfgText);
      assert.equal(cfgRes.status, 200);
      assert.equal(cfgJson.turnstileSiteKey, 'public-site-key');
      assert.ok(!cfgText.includes('super-secret-turnstile'));
      assert.equal('turnstileSecretKey' in cfgJson, false);

      const postCfg = await fetch(`${server.baseUrl}/api/config`, { method: 'POST' });
      assert.equal(postCfg.status, 405);
    } finally {
      await server.close();
    }
  } finally {
    process.env.TURNSTILE_SITE_KEY = prevSite;
    process.env.TURNSTILE_SECRET_KEY = prevSecret;
    process.env.UPSTASH_REDIS_REST_URL = prevRedisUrl;
    process.env.UPSTASH_REDIS_REST_TOKEN = prevRedisTok;
  }
});

test('Regex stateful guard: repeated name validation with URLs consistently fails', () => {
  for (let i = 0; i < 4; i += 1) {
    const res = validateAndSanitizeEnquiry(makeValidPayload({ name: 'http://evil.example' }));
    assert.equal(res.valid, false);
  }
});

test('Live Cloudflare Siteverify API works with official Always-Passes and Always-Fails test secret keys', async (t) => {
  try {
    const passRes = await verifyTurnstileToken('XXXX.DUMMY.TOKEN.XXXX', '127.0.0.1', {
      secretKey: '1x0000000000000000000000000000000AA'
    });
    if (passRes.code === 'siteverify-network-error') {
      t.skip('Outbound network unavailable for live Cloudflare siteverify test');
      return;
    }
    assert.equal(passRes.ok, true);

    const failRes = await verifyTurnstileToken('XXXX.DUMMY.TOKEN.XXXX', '127.0.0.1', {
      secretKey: '2x0000000000000000000000000000000AA'
    });
    assert.equal(failRes.ok, false);
    assert.equal(failRes.status, 403);
  } catch (err) {
    t.skip(`Cloudflare network check skipped: ${err.message}`);
  }
});

test('Express app mounts /api/config, /api/enquiry, static assets, and rejects malformed JSON cleanly', async () => {
  const app = require('../server');
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const htmlRes = await fetch(`${baseUrl}/`);
    const html = await htmlRes.text();
    assert.equal(htmlRes.status, 200);
    assert.ok(html.includes('id="enquiry-form"'));
    assert.ok(html.includes('name="website_url"'));
    assert.ok(html.includes('id="turnstile-widget"'));
    assert.ok(html.includes('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'));

    const badJsonRes = await fetch(`${baseUrl}/api/enquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"broken": '
    });
    const badJsonBody = await badJsonRes.json();
    assert.equal(badJsonRes.status, 400);
    assert.equal(badJsonBody.success, false);
  } finally {
    await new Promise((res) => server.close(res));
  }
});

test('Real @upstash/ratelimit + @upstash/redis integration against Upstash REST /pipeline protocol', async () => {
  const prevUrl = process.env.UPSTASH_REDIS_REST_URL;
  const prevTok = process.env.UPSTASH_REDIS_REST_TOKEN;
  const buckets = new Map();

  const mockUpstash = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      const commands = JSON.parse(body);
      const responses = commands.map((cmd) => {
        // Expect ["evalsha", sha, 2, currentKey, previousKey, limit, now, windowMs, increment]
        const currentKey = cmd[3];
        const limit = Number(cmd[5]);
        const currentCount = buckets.get(currentKey) || 0;
        if (currentCount >= limit) {
          return { result: [-1, limit] };
        }
        const nextCount = currentCount + 1;
        buckets.set(currentKey, nextCount);
        return { result: [limit - nextCount, limit] };
      });
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(responses));
    });
  });

  await new Promise((resolve) => mockUpstash.listen(0, '127.0.0.1', resolve));
  const { port } = mockUpstash.address();

  try {
    process.env.UPSTASH_REDIS_REST_URL = `http://127.0.0.1:${port}`;
    process.env.UPSTASH_REDIS_REST_TOKEN = 'test-upstash-token';

    const r1 = await checkRateLimit('198.51.100.7');
    const r2 = await checkRateLimit('198.51.100.7');
    const r3 = await checkRateLimit('198.51.100.7');
    const r4 = await checkRateLimit('198.51.100.7');

    assert.equal(r1.ok, true);
    assert.equal(r1.remaining, 2);
    assert.equal(r2.ok, true);
    assert.equal(r2.remaining, 1);
    assert.equal(r3.ok, true);
    assert.equal(r3.remaining, 0);
    assert.equal(r4.ok, false);
    assert.equal(r4.status, 429);
    assert.match(r4.message, /too many enquiry submissions/i);
  } finally {
    process.env.UPSTASH_REDIS_REST_URL = prevUrl;
    process.env.UPSTASH_REDIS_REST_TOKEN = prevTok;
    await new Promise((res) => mockUpstash.close(res));
  }
});
