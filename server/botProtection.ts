import type { NextFunction, Request, Response } from 'express';

export const BLOCKED_AI_USER_AGENTS = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-Web',
  'anthropic-ai',
  'Google-Extended',
  'GoogleOther',
  'Google-CloudVertexBot',
  'CCBot',
  'PerplexityBot',
  'Perplexity-User',
  'Bytespider',
  'Amazonbot',
  'Meta-ExternalAgent',
  'Meta-ExternalFetcher',
  'FacebookBot',
  'Applebot-Extended',
  'cohere-ai',
  'Diffbot',
  'ImagesiftBot',
  'Omgilibot',
  'Omgili',
  'YouBot',
  'MistralAI-User',
  'DuckAssistBot',
  'AI2Bot',
  'Ai2Bot-Dolma',
  'Kangaroo Bot',
  'Timpibot',
  'Webzio-Extended',
  'TurnitinBot',
  'img2dataset',
  'Scrapy',
  'DataForSeoBot',
  'SemrushBot',
  'AhrefsBot',
  'MJ12bot',
  'DotBot',
  'PetalBot',
  'BLEXBot',
  'HTTrack',
  'WebCopier',
  'Offline Explorer',
  'SiteSnagger',
] as const;

const EXTRA_SCRAPER_UA_PATTERNS = [
  /python-requests/i,
  /python-urllib/i,
  /\baiohttp\b/i,
  /\bhttpx\b/i,
  /\bgo-http-client\b/i,
  /\blibwww-perl\b/i,
  /\bapache-httpclient\b/i,
  /\bscrapy\b/i,
  /\bseekr\b/i,
  /\bmeltwater\b/i,
  /\bcohere-training-data-crawler\b/i,
  /\bfirecrawl\b/i,
  /\bcrawl4ai\b/i,
  /\bjina\.ai\b/i,
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const BLOCKED_UA_REGEXES: RegExp[] = [
  ...BLOCKED_AI_USER_AGENTS.map((ua) => new RegExp(escapeRegex(ua), 'i')),
  ...EXTRA_SCRAPER_UA_PATTERNS,
];

export const X_ROBOTS_TAG_VALUE =
  'noindex, nofollow, noarchive, nosnippet, noimageindex, noai, noimageai';

export const ANTI_INDEX_HEADERS: Record<string, string> = {
  'X-Robots-Tag': X_ROBOTS_TAG_VALUE,
  'TDM-Reservation': '1',
};

export const DISCOVERY_PATHS = new Set([
  '/sitemap.xml',
  '/sitemap_index.xml',
  '/rss.xml',
  '/feed.xml',
  '/atom.xml',
  '/llms.txt',
  '/llms-full.txt',
  '/ai.txt',
]);

export function buildRobotsTxt(): string {
  const lines: string[] = [];
  for (const agent of BLOCKED_AI_USER_AGENTS) {
    lines.push(`User-agent: ${agent}`);
    lines.push('Disallow: /');
    lines.push('');
  }
  lines.push('User-agent: *');
  lines.push('Disallow: /');
  return lines.join('\n') + '\n';
}

export function isBlockedBotUserAgent(userAgent: string | undefined): boolean {
  if (!userAgent) return false;
  return BLOCKED_UA_REGEXES.some((pattern) => pattern.test(userAgent));
}

export function isCrossOriginRequest(req: Pick<Request, 'headers'>): boolean {
  const originHeader = req.headers.origin;
  if (!originHeader || typeof originHeader !== 'string' || originHeader === 'null') {
    return false;
  }
  const forwardedHost = req.headers['x-forwarded-host'];
  const rawHost =
    (typeof forwardedHost === 'string' ? forwardedHost.split(',')[0] : req.headers.host) || '';
  const expectedHost = rawHost.trim().toLowerCase();
  if (!expectedHost) return false;
  try {
    const parsedOrigin = new URL(originHeader);
    return parsedOrigin.host.toLowerCase() !== expectedHost;
  } catch {
    return true;
  }
}

export function isBotProtectionEnabled(): boolean {
  return process.env.BOT_PROTECTION_ENABLED !== 'false';
}

export function applyAntiIndexHeaders(res: Response): void {
  for (const [key, value] of Object.entries(ANTI_INDEX_HEADERS)) {
    res.setHeader(key, value);
  }
}

export function antiIndexMiddleware(_req: Request, res: Response, next: NextFunction): void {
  applyAntiIndexHeaders(res);
  next();
}

export interface RateLimiterOptions {
  keyPrefix: string;
  maxRequests: number;
  windowMs: number;
  maxBuckets?: number;
}

export function createBoundedRateLimiter(options: RateLimiterOptions) {
  const { keyPrefix, maxRequests, windowMs, maxBuckets = 5000 } = options;
  const buckets = new Map<string, { count: number; resetAt: number }>();

  const prune = (now: number) => {
    for (const [k, v] of buckets) {
      if (v.resetAt <= now) {
        buckets.delete(k);
      }
    }
    if (buckets.size > maxBuckets) {
      const overflow = buckets.size - maxBuckets;
      let removed = 0;
      for (const k of buckets.keys()) {
        buckets.delete(k);
        removed += 1;
        if (removed >= overflow) break;
      }
    }
  };

  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const existing = buckets.get(key);

    if (buckets.size > Math.floor(maxBuckets * 0.8)) {
      prune(now);
    }

    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (existing.count >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.setHeader('Cache-Control', 'no-store');
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
      });
    }

    existing.count += 1;
    return next();
  };
}

export function botProtectionMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (!isBotProtectionEnabled()) {
    return next();
  }

  const reqPath = (req.path || '/').toLowerCase();

  if (reqPath === '/robots.txt' || req.method === 'OPTIONS') {
    return next();
  }

  const hasBearerAuth =
    typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ');
  if (hasBearerAuth) {
    return next();
  }

  const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
  if (isBlockedBotUserAgent(userAgent)) {
    res.setHeader('Cache-Control', 'no-store');
    if (reqPath.startsWith('/api/')) {
      res.status(403).json({ error: 'Automated access is not permitted.' });
      return;
    }
    res.status(403).type('text/plain').send('Automated access is not permitted.');
    return;
  }

  if (reqPath.startsWith('/api/public/') && isCrossOriginRequest(req)) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(403).json({ error: 'Cross-origin access to this API is not permitted.' });
    return;
  }

  return next();
}

export function publicApiHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  next();
}

export function staticAssetHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  next();
}
