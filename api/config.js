/**
 * Public configuration endpoint returning only non-secret client keys.
 * Never expose secret keys (e.g., TURNSTILE_SECRET_KEY, SMTP_PASS, UPSTASH_REDIS_REST_TOKEN) here.
 */
module.exports = async (req, res) => {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET']);
    return res.status(405).json({
      success: false,
      message: 'Method Not Allowed'
    });
  }

  const turnstileSiteKey = (
    process.env.TURNSTILE_SITE_KEY ||
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ||
    ''
  ).trim();

  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    success: true,
    turnstileSiteKey
  });
};
