// Lightweight security guards for Vercel Serverless API functions
const rateBuckets = new Map();

export function applySecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cache-Control', 'no-store');
}

export function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

/**
 * Verifies same-origin / allowed-origin browser requests in production to deter cross-site abuse.
 */
export function isAllowedOrigin(req) {
  const origin = req.headers.origin;
  const host = req.headers.host;

  // In production, require Origin on POST requests to block raw non-browser scripts
  if (!origin) {
    if (req.method === 'POST' && process.env.VERCEL_ENV === 'production') {
      return false;
    }
    return true;
  }

  try {
    const originHost = new URL(origin).host;
    if (host && originHost === host) return true;

    const extraOrigins = (process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (extraOrigins.includes(origin)) return true;

    // Allow local dev & official Vercel deployment
    if (
      originHost.startsWith('localhost:') ||
      originHost.startsWith('127.0.0.1:') ||
      originHost === 'library-barcode-system.vercel.app'
    ) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

/**
 * Sliding-window rate limiter per IP + route bucket.
 */
export function checkRateLimit(ip, bucketKey, maxRequests = 20, windowMs = 10000) {
  const key = `${bucketKey}:${ip}`;
  const now = Date.now();
  const cutoff = now - windowMs;

  const hits = (rateBuckets.get(key) || []).filter((t) => t > cutoff);
  if (hits.length >= maxRequests) {
    rateBuckets.set(key, hits);
    return false;
  }

  hits.push(now);
  rateBuckets.set(key, hits);

  if (rateBuckets.size > 512) {
    for (const [k, arr] of rateBuckets.entries()) {
      if (!arr.length || arr[arr.length - 1] <= cutoff) {
        rateBuckets.delete(k);
      }
    }
  }

  return true;
}

/**
 * Reads server-side Google Apps Script Webhook URL & optional shared secret (never exposed to browser).
 */
export function getGasConfig() {
  return {
    webhookUrl: (process.env.GAS_WEBHOOK_URL || '').trim(),
    apiSecret: (process.env.GAS_API_SECRET || '').trim(),
  };
}
