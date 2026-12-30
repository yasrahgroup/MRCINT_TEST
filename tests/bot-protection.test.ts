import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import type { Request, Response } from 'express';
import {
  ANTI_INDEX_HEADERS,
  DISCOVERY_PATHS,
  antiIndexMiddleware,
  botProtectionMiddleware,
  buildRobotsTxt,
  createBoundedRateLimiter,
  isBlockedBotUserAgent,
  isCrossOriginRequest,
  publicApiHeadersMiddleware,
} from '../server/botProtection.ts';

function createMockRes() {
  const headers = new Map<string, string>();
  let statusCode = 200;
  let body: unknown;
  let contentType = '';

  const res = {
    setHeader(key: string, val: string) {
      headers.set(key.toLowerCase(), String(val));
      return this;
    },
    getHeader(key: string) {
      return headers.get(key.toLowerCase());
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    type(t: string) {
      contentType = t;
      return this;
    },
    json(payload: unknown) {
      body = payload;
      return this;
    },
    send(payload: unknown) {
      body = payload;
      return this;
    },
  } as unknown as Response;

  return {
    res,
    headers,
    get statusCode() {
      return statusCode;
    },
    get body() {
      return body;
    },
    get contentType() {
      return contentType;
    },
  };
}

describe('robots.txt and indexing directives', () => {
  it('generates disallow-all robots.txt matching public/robots.txt with no sitemap', () => {
    const generated = buildRobotsTxt();
    const staticFile = fs.readFileSync(path.resolve('public/robots.txt'), 'utf8');

    assert.equal(generated, staticFile);
    assert.match(generated, /User-agent: GPTBot\nDisallow: \//);
    assert.match(generated, /User-agent: ClaudeBot\nDisallow: \//);
    assert.match(generated, /User-agent: Google-Extended\nDisallow: \//);
    assert.match(generated, /User-agent: CCBot\nDisallow: \//);
    assert.match(generated, /User-agent: PerplexityBot\nDisallow: \//);
    assert.match(generated, /User-agent: \*\nDisallow: \//);
    assert.equal(/^Sitemap:/im.test(generated), false);
    assert.equal(/^Allow:\s*\//im.test(generated), false);
  });

  it('sets anti-index and TDM-Reservation headers via middleware', () => {
    const mock = createMockRes();
    let nextCalled = false;
    antiIndexMiddleware({} as Request, mock.res, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, true);
    assert.equal(mock.headers.get('x-robots-tag'), ANTI_INDEX_HEADERS['X-Robots-Tag']);
    assert.match(mock.headers.get('x-robots-tag') || '', /noindex/);
    assert.match(mock.headers.get('x-robots-tag') || '', /nofollow/);
    assert.match(mock.headers.get('x-robots-tag') || '', /noai/);
    assert.match(mock.headers.get('x-robots-tag') || '', /noimageai/);
    assert.equal(mock.headers.get('tdm-reservation'), '1');
  });

  it('marks public API responses non-cacheable and same-origin', () => {
    const mock = createMockRes();
    let nextCalled = false;
    publicApiHeadersMiddleware({} as Request, mock.res, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, true);
    assert.match(mock.headers.get('cache-control') || '', /no-store/);
    assert.equal(mock.headers.get('cross-origin-resource-policy'), 'same-origin');
  });

  it('includes sitemap, feeds, and AI discovery files in DISCOVERY_PATHS', () => {
    for (const p of ['/sitemap.xml', '/rss.xml', '/feed.xml', '/atom.xml', '/llms.txt', '/ai.txt']) {
      assert.equal(DISCOVERY_PATHS.has(p), true, `Expected ${p} to be blocked`);
    }
  });
});

describe('AI crawler, scraper UA, and cross-origin protections', () => {
  it('blocks known AI crawlers and scraping libraries while allowing regular browsers', () => {
    const blocked = [
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.0; +https://openai.com/gptbot)',
      'ClaudeBot/1.0 (+mailto:support@anthropic.com)',
      'Google-Extended',
      'CCBot/2.0 (https://commoncrawl.org/faq/)',
      'PerplexityBot/1.0',
      'Bytespider; spider-feedback@bytedance.com',
      'Scrapy/2.11.0 (+https://scrapy.org)',
      'python-requests/2.32.3',
      'Go-http-client/2.0',
    ];
    for (const ua of blocked) {
      assert.equal(isBlockedBotUserAgent(ua), true, `Expected blocked UA: ${ua}`);
    }

    const allowed = [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
      undefined,
    ];
    for (const ua of allowed) {
      assert.equal(isBlockedBotUserAgent(ua), false, `Expected allowed UA: ${ua}`);
    }
  });

  it('always allows /robots.txt even for blocked crawler UAs', () => {
    const mock = createMockRes();
    let nextCalled = false;
    botProtectionMiddleware(
      {
        path: '/robots.txt',
        method: 'GET',
        headers: { 'user-agent': 'GPTBot/1.0' },
      } as unknown as Request,
      mock.res,
      () => {
        nextCalled = true;
      }
    );

    assert.equal(nextCalled, true);
    assert.equal(mock.statusCode, 200);
  });

  it('blocks crawler UAs on pages and public API with 403', () => {
    const apiMock = createMockRes();
    let apiNext = false;
    botProtectionMiddleware(
      {
        path: '/api/public/products',
        method: 'GET',
        headers: { 'user-agent': 'ClaudeBot/1.0' },
      } as unknown as Request,
      apiMock.res,
      () => {
        apiNext = true;
      }
    );
    assert.equal(apiNext, false);
    assert.equal(apiMock.statusCode, 403);
    assert.equal(apiMock.headers.get('cache-control'), 'no-store');

    const pageMock = createMockRes();
    let pageNext = false;
    botProtectionMiddleware(
      {
        path: '/products',
        method: 'GET',
        headers: { 'user-agent': 'CCBot/2.0' },
      } as unknown as Request,
      pageMock.res,
      () => {
        pageNext = true;
      }
    );
    assert.equal(pageNext, false);
    assert.equal(pageMock.statusCode, 403);
  });

  it('detects and blocks mismatched cross-origin requests on /api/public/*', () => {
    assert.equal(
      isCrossOriginRequest({
        headers: {
          host: 'localhost:3000',
          'x-forwarded-host': 'mrc.example.com',
          origin: 'https://mrc.example.com',
        },
      }),
      false
    );
    assert.equal(
      isCrossOriginRequest({
        headers: {
          host: 'localhost:3000',
          'x-forwarded-host': 'mrc.example.com',
          origin: 'https://scraper.evil',
        },
      }),
      true
    );

    const mock = createMockRes();
    let nextCalled = false;
    botProtectionMiddleware(
      {
        path: '/api/public/bootstrap',
        method: 'GET',
        headers: {
          host: 'localhost:3000',
          origin: 'https://scraper.evil',
          'user-agent': 'Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36',
        },
      } as unknown as Request,
      mock.res,
      () => {
        nextCalled = true;
      }
    );
    assert.equal(nextCalled, false);
    assert.equal(mock.statusCode, 403);
  });

  it('passes Bearer-authenticated admin requests past bot UA checks to requireAuth', () => {
    const mock = createMockRes();
    let nextCalled = false;
    botProtectionMiddleware(
      {
        path: '/api/admin/dashboard',
        method: 'GET',
        headers: {
          authorization: 'Bearer some-token-value',
          'user-agent': 'python-requests/2.32.3',
        },
      } as unknown as Request,
      mock.res,
      () => {
        nextCalled = true;
      }
    );
    assert.equal(nextCalled, true);
  });
});

describe('Bounded rate limiter', () => {
  it('enforces maxRequests, sets Retry-After, and resets after windowMs', async () => {
    const limiter = createBoundedRateLimiter({
      keyPrefix: 'test-limit',
      maxRequests: 2,
      windowMs: 80,
      maxBuckets: 4,
    });
    const req = { ip: '10.0.0.1' } as Request;

    let passed = 0;
    const call = () => {
      const mock = createMockRes();
      limiter(req, mock.res, () => {
        passed += 1;
      });
      return mock;
    };

    assert.equal(call().statusCode, 200);
    assert.equal(call().statusCode, 200);
    const blocked = call();
    assert.equal(blocked.statusCode, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
    assert.equal(passed, 2);

    await new Promise((r) => setTimeout(r, 95));
    assert.equal(call().statusCode, 200);
    assert.equal(passed, 3);
  });
});
