import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  SESSION_INACTIVITY_MS,
  SESSION_TOUCH_THROTTLE_MS,
  createSessionExpiry,
  isSessionExpired,
  shouldTouchSession,
  signStatelessSessionToken,
  touchSessionRecord,
  verifyStatelessSessionToken,
} from '../server/auth.ts';
import { DEFAULT_QUICK_CONNECT, resolveQuickConnect } from '../shared/defaults.ts';
import {
  DEFAULT_HEADER_NAV,
  addNavItem,
  isValidNavUrl,
  moveNavItem,
  normalizeHeaderNavigation,
  removeNavItem,
  updateNavItem,
} from '../shared/navigation.ts';
import type { NavigationItem, SessionRecord } from '../shared/types.ts';

describe('Session sliding 1-hour inactivity timeout', () => {
  const baseMs = Date.parse('2026-12-30T10:00:00.000Z');

  it('keeps a freshly created session active within 1 hour', () => {
    const session: SessionRecord = {
      tokenHash: 'hash-1',
      userId: 'user-1',
      createdAt: new Date(baseMs).toISOString(),
      lastActivityAt: new Date(baseMs).toISOString(),
      expiresAt: createSessionExpiry(baseMs),
    };

    assert.equal(SESSION_INACTIVITY_MS, 60 * 60 * 1000);
    assert.equal(isSessionExpired(session, baseMs + 10_000), false);
    assert.equal(isSessionExpired(session, baseMs + SESSION_INACTIVITY_MS - 1), false);
  });

  it('expires an inactive session once 1 hour passes', () => {
    const session: SessionRecord = {
      tokenHash: 'hash-2',
      userId: 'user-1',
      createdAt: new Date(baseMs).toISOString(),
      lastActivityAt: new Date(baseMs).toISOString(),
      expiresAt: createSessionExpiry(baseMs),
    };

    assert.equal(isSessionExpired(session, baseMs + SESSION_INACTIVITY_MS), true);
    assert.equal(isSessionExpired(session, baseMs + SESSION_INACTIVITY_MS + 5_000), true);
  });

  it('slides expiry forward on activity past the throttle window', () => {
    const initial: SessionRecord = {
      tokenHash: 'hash-3',
      userId: 'user-1',
      createdAt: new Date(baseMs).toISOString(),
      lastActivityAt: new Date(baseMs).toISOString(),
      expiresAt: createSessionExpiry(baseMs),
    };

    assert.equal(shouldTouchSession(initial, baseMs + SESSION_TOUCH_THROTTLE_MS - 1), false);

    const activeAt = baseMs + 45 * 60 * 1000;
    assert.equal(shouldTouchSession(initial, activeAt), true);

    const refreshed = touchSessionRecord(initial, activeAt);
    assert.equal(refreshed.lastActivityAt, new Date(activeAt).toISOString());
    assert.equal(refreshed.expiresAt, new Date(activeAt + SESSION_INACTIVITY_MS).toISOString());

    const afterOriginalLoginHour = baseMs + SESSION_INACTIVITY_MS + 15 * 60 * 1000;
    assert.equal(isSessionExpired(refreshed, afterOriginalLoginHour), false);
    assert.equal(isSessionExpired(refreshed, activeAt + SESSION_INACTIVITY_MS), true);
  });

  it('handles legacy sessions missing lastActivityAt and triggers touch', () => {
    const legacy: SessionRecord = {
      tokenHash: 'hash-legacy',
      userId: 'user-1',
      createdAt: new Date(baseMs).toISOString(),
      expiresAt: createSessionExpiry(baseMs),
    };

    assert.equal(isSessionExpired(legacy, baseMs + 5 * 60 * 1000), false);
    assert.equal(shouldTouchSession(legacy, baseMs + 5 * 60 * 1000), true);
    assert.equal(isSessionExpired(legacy, baseMs + SESSION_INACTIVITY_MS), true);
  });

  it('fails closed on missing or malformed session records', () => {
    assert.equal(isSessionExpired(undefined, baseMs), true);
    assert.equal(
      isSessionExpired(
        {
          tokenHash: 'bad-1',
          userId: 'user-1',
          createdAt: new Date(baseMs).toISOString(),
          expiresAt: 'not-a-date',
        },
        baseMs
      ),
      true
    );
    assert.equal(
      isSessionExpired(
        {
          tokenHash: 'bad-2',
          userId: 'user-1',
          createdAt: new Date(baseMs).toISOString(),
          lastActivityAt: 'invalid',
          expiresAt: createSessionExpiry(baseMs),
        },
        baseMs
      ),
      true
    );
  });
});

describe('Navbar CRUD operations and graceful fallback', () => {
  const seedNav = (): NavigationItem[] => [
    { id: 'h-home', label: 'Home', url: '/', location: 'HEADER', displayOrder: 1, visible: true },
    { id: 'h-group', label: 'Offerings', url: '/products', location: 'HEADER', displayOrder: 2, visible: true },
    {
      id: 'h-prod',
      label: 'Products',
      url: '/products',
      location: 'HEADER',
      parentId: 'h-group',
      displayOrder: 3,
      visible: true,
    },
    {
      id: 'h-cta',
      label: "Let's Talk",
      url: '/lets-talk',
      location: 'HEADER',
      displayOrder: 4,
      visible: true,
      isCta: true,
    },
    {
      id: 'f-privacy',
      label: 'Privacy',
      url: '/privacy-policy',
      location: 'FOOTER_LEGAL',
      displayOrder: 1,
      visible: true,
    },
  ];

  it('adds, updates, reorders, and removes navbar items cleanly', () => {
    let items = addNavItem(seedNav(), {
      id: 'h-about',
      label: '  About Us  ',
      url: '  /about  ',
      location: 'HEADER',
      visible: true,
    });

    const added = items.find((i) => i.id === 'h-about');
    assert.ok(added);
    assert.equal(added.label, 'About Us');
    assert.equal(added.url, '/about');
    assert.equal(added.displayOrder, 5);

    items = updateNavItem(items, 'h-about', { label: 'Company', visible: false });
    const updated = items.find((i) => i.id === 'h-about');
    assert.equal(updated?.label, 'Company');
    assert.equal(updated?.visible, false);

    items = moveNavItem(items, 'h-about', 'up');
    const headerAfterUp = items
      .filter((i) => i.location === 'HEADER')
      .sort((a, b) => a.displayOrder - b.displayOrder);
    assert.equal(headerAfterUp[3].id, 'h-about');
    assert.equal(headerAfterUp[4].id, 'h-cta');

    assert.deepEqual(
      items.filter((i) => i.location === 'FOOTER_LEGAL'),
      seedNav().filter((i) => i.location === 'FOOTER_LEGAL')
    );

    const unchanged = moveNavItem(items, 'h-home', 'up');
    assert.equal(
      unchanged.filter((i) => i.location === 'HEADER').sort((a, b) => a.displayOrder - b.displayOrder)[0].id,
      'h-home'
    );

    items = removeNavItem(items, 'h-group');
    assert.equal(items.find((i) => i.id === 'h-group'), undefined);
    const formerChild = items.find((i) => i.id === 'h-prod');
    assert.equal(formerChild?.parentId, undefined);
    const orders = items
      .filter((i) => i.location === 'HEADER')
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((i) => i.displayOrder);
    assert.deepEqual(orders, [1, 2, 3, 4]);
  });

  it('validates allowed URLs and rejects unsafe schemes', () => {
    assert.equal(isValidNavUrl('/products'), true);
    assert.equal(isValidNavUrl('#contact'), true);
    assert.equal(isValidNavUrl('https://mrcint.com'), true);
    assert.equal(isValidNavUrl('mailto:info@mrcint.com'), true);
    assert.equal(isValidNavUrl('tel:+971505508798'), true);
    assert.equal(isValidNavUrl('javascript:alert(1)'), false);
    assert.equal(isValidNavUrl('data:text/html,hi'), false);
    assert.equal(isValidNavUrl('   '), false);
  });

  it('degrades gracefully when CMS navigation data is missing or malformed', () => {
    const fromNull = normalizeHeaderNavigation(null);
    assert.equal(fromNull.primaryItems.length > 0, true);
    assert.equal(fromNull.ctaItems.length, 1);
    assert.equal(fromNull.ctaItems[0].id, DEFAULT_HEADER_NAV[DEFAULT_HEADER_NAV.length - 1].id);

    const fromEmpty = normalizeHeaderNavigation([]);
    assert.equal(fromEmpty.primaryItems.length > 0, true);

    const malformed = [
      null,
      { id: '', label: 'Bad', url: '/', location: 'HEADER', visible: true, displayOrder: 1 },
      { id: 'xss', label: 'Bad Link', url: 'javascript:alert(1)', location: 'HEADER', visible: true, displayOrder: 2 },
      { id: 'hidden', label: 'Hidden', url: '/hidden', location: 'HEADER', visible: false, displayOrder: 3 },
      { id: 'home', label: 'Home', url: '/', location: 'HEADER', visible: true, displayOrder: 1 },
      {
        id: 'legacy-prod',
        label: 'Products',
        url: '/products',
        location: 'HEADER',
        parentId: 'offerings',
        visible: true,
        displayOrder: 2,
      },
    ] as unknown as NavigationItem[];

    const normalized = normalizeHeaderNavigation(malformed);
    assert.equal(normalized.primaryItems.length, 2);
    assert.equal(normalized.primaryItems[0].item.id, 'home');
    assert.equal(normalized.primaryItems[1].item.label, 'Our Offerings');
    assert.equal(normalized.primaryItems[1].children[0].id, 'legacy-prod');
  });

  it('resolves Quick Connect defaults with Chris is Online and sanitized WhatsApp number', () => {
    const defaults = resolveQuickConnect(undefined);
    assert.equal(defaults.statusText, 'Chris is Online');
    assert.equal(defaults.whatsappNumber, DEFAULT_QUICK_CONNECT.whatsappNumber);

    const custom = resolveQuickConnect({
      statusText: '  Chris is Online  ',
      whatsappNumber: '+971 54 779 5472',
      email: 'sales@mrcint.com',
      topics: [{ id: 't1', label: '', text: 'ignored' }],
    });
    assert.equal(custom.statusText, 'Chris is Online');
    assert.equal(custom.whatsappNumber, '971547795472');
    assert.equal(custom.email, 'sales@mrcint.com');
    assert.deepEqual(custom.topics, []);
  });
});

describe('Signed serverless session tokens', () => {
  it('verifies valid tokens and rejects expired, tampered, or wrong-secret tokens', () => {
    const nowMs = Date.parse('2026-12-30T10:00:00.000Z');
    const token = signStatelessSessionToken(
      {
        uid: 'usr-1',
        email: 'admin@mrcint.com',
        name: 'Admin User',
        role: 'SUPER_ADMIN',
        iat: nowMs,
        exp: nowMs + SESSION_INACTIVITY_MS,
      },
      'secret-material-a'
    );

    const valid = verifyStatelessSessionToken(token, 'secret-material-a', nowMs + 60_000);
    assert.ok(valid);
    assert.equal(valid.uid, 'usr-1');
    assert.equal(valid.role, 'SUPER_ADMIN');

    assert.equal(verifyStatelessSessionToken(token, 'secret-material-b', nowMs + 60_000), null);
    assert.equal(verifyStatelessSessionToken(token, 'secret-material-a', nowMs + SESSION_INACTIVITY_MS + 1), null);

    const parts = token.split('.');
    const tampered = `${parts[0]}.${Buffer.from('{"uid":"usr-2","email":"x@y.z","name":"X","role":"SUPER_ADMIN","iat":1,"exp":9999999999999}').toString('base64url')}.${parts[2]}`;
    assert.equal(verifyStatelessSessionToken(tampered, 'secret-material-a', nowMs + 60_000), null);
  });
});
