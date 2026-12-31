import assert from 'node:assert/strict';
import http from 'node:http';
import { before, describe, it } from 'node:test';
import type { AdminUserRecord, DatabaseState } from '../shared/types.ts';

const browserHeaders = {
  'user-agent': 'Mozilla/5.0 Chrome/130.0.0.0',
  'content-type': 'application/json',
};

let createApiApp: (typeof import('../server/apiApp.ts'))['createApiApp'];
let signStatelessSessionToken: (typeof import('../server/auth.ts'))['signStatelessSessionToken'];
let store: (typeof import('../server/store.ts'))['store'];
let generateId: (typeof import('../server/store.ts'))['generateId'];
let hashPassword: (typeof import('../server/store.ts'))['hashPassword'];
let hashToken: (typeof import('../server/store.ts'))['hashToken'];
let verifyPassword: (typeof import('../server/store.ts'))['verifyPassword'];

before(async () => {
  process.env.DATABASE_URL = '';
  const [apiAppModule, authModule, storeModule] = await Promise.all([
    import('../server/apiApp.ts'),
    import('../server/auth.ts'),
    import('../server/store.ts'),
  ]);
  createApiApp = apiAppModule.createApiApp;
  signStatelessSessionToken = authModule.signStatelessSessionToken;
  store = storeModule.store;
  generateId = storeModule.generateId;
  hashPassword = storeModule.hashPassword;
  hashToken = storeModule.hashToken;
  verifyPassword = storeModule.verifyPassword;
});

function startTestServer() {
  const app = createApiApp();
  const server = http.createServer(app);
  return new Promise<{ server: http.Server; baseUrl: string }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

async function closeServer(server: http.Server) {
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

async function postJson(
  baseUrl: string,
  path: string,
  body: unknown,
  headers: Record<string, string> = {}
): Promise<{ status: number; data: Record<string, unknown> }> {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { ...browserHeaders, ...headers },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, data };
}

type StoreSnapshot = Pick<
  DatabaseState,
  'users' | 'sessions' | 'passwordResetTokens' | 'auditLogs' | 'emailSettings' | 'emailLogs'
>;

function snapshotCmsState(): StoreSnapshot {
  const state = store.getState();
  return structuredClone({
    users: state.users,
    sessions: state.sessions,
    passwordResetTokens: state.passwordResetTokens,
    auditLogs: state.auditLogs,
    emailSettings: state.emailSettings,
    emailLogs: state.emailLogs,
  });
}

async function restoreCmsState(snapshot: StoreSnapshot) {
  await store.mutate((draft) => {
    draft.users = snapshot.users;
    draft.sessions = snapshot.sessions;
    draft.passwordResetTokens = snapshot.passwordResetTokens;
    draft.auditLogs = snapshot.auditLogs;
    draft.emailSettings = snapshot.emailSettings;
    draft.emailLogs = snapshot.emailLogs;
  });
}

async function addUser(email: string, password: string): Promise<AdminUserRecord> {
  const { hash, salt } = hashPassword(password);
  const now = new Date().toISOString();
  const user: AdminUserRecord = {
    id: generateId('usr'),
    name: 'Password Test User',
    email: email.toLowerCase(),
    role: 'CONTENT_ADMIN',
    active: true,
    passwordHash: hash,
    passwordSalt: salt,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now,
  };

  await store.mutate((draft) => {
    draft.users = draft.users.filter((u) => u.email.toLowerCase() !== user.email);
    draft.users.push(user);
    draft.sessions = draft.sessions.filter((s) => s.userId !== user.id);
    draft.passwordResetTokens = draft.passwordResetTokens.filter((t) => t.userId !== user.id);
  });
  return user;
}

describe('CMS password reset flow', () => {
  it('emails a single-use reset link, resets the password, revokes sessions, and rejects reuse or expiry', async () => {
    const prevResendKey = process.env.RESEND_API_KEY;
    const prevEmailProvider = process.env.EMAIL_PROVIDER;
    const prevSmtpHost = process.env.SMTP_HOST;
    const originalFetch = globalThis.fetch;
    const snapshot = snapshotCmsState();
    const captured: Array<{ url: string; init?: RequestInit }> = [];

    process.env.RESEND_API_KEY = 'test-resend-key';
    delete process.env.EMAIL_PROVIDER;
    delete process.env.SMTP_HOST;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (!url.includes('api.resend.com')) {
        return originalFetch(input, init);
      }
      captured.push({ url, init });
      return new Response(JSON.stringify({ id: 'resend-message-1' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const { server, baseUrl } = await startTestServer();
    try {
      await store.mutate((draft) => {
        draft.emailSettings = {
          ...draft.emailSettings,
          provider: 'resend',
          fromName: 'MRC CMS',
          fromEmail: 'cms@example.com',
        };
      });

      const user = await addUser('reset.user@example.com', 'OldPassword123!');

      const forgot = await postJson(baseUrl, '/api/auth/forgot-password', {
        email: 'RESET.USER@example.com',
      });
      assert.equal(forgot.status, 200);
      assert.equal(forgot.data.ok, true);
      assert.equal(typeof forgot.data.message, 'string');
      assert.equal(captured.length, 1);
      assert.match(captured[0].url, /api\.resend\.com\/emails/);

      const emailPayload = JSON.parse(String(captured[0].init?.body)) as {
        to: string[];
        subject: string;
        html: string;
      };
      assert.ok(emailPayload.to.includes(user.email));
      assert.match(emailPayload.subject, /Password Reset/i);
      assert.match(emailPayload.html, /Reset Password/);

      const tokenMatch = emailPayload.html.match(/\/reset-password\?token=([A-Za-z0-9_-]+)/);
      assert.ok(tokenMatch, 'reset email should contain a tokenized reset URL');
      const resetToken = tokenMatch[1];

      const storedToken = store
        .getState()
        .passwordResetTokens.find((t) => t.userId === user.id && t.tokenHash === hashToken(resetToken));
      assert.ok(storedToken);
      assert.equal(storedToken.usedAt, undefined);
      assert.ok(new Date(storedToken.expiresAt).getTime() > Date.now());
      assert.ok(store.getState().auditLogs.some((a) => a.action === 'PASSWORD_RESET_REQUESTED' && a.entityId === user.id));

      const resetLog = store
        .getState()
        .emailLogs.find((l) => l.relatedType === 'PASSWORD_RESET' && l.to.includes(user.email));
      assert.ok(resetLog, 'password reset email should be recorded in the email outbox');
      assert.equal(resetLog.status, 'SENT');
      assert.equal(resetLog.providerUsed, 'resend');

      const loginBefore = await postJson(baseUrl, '/api/auth/login', {
        email: user.email,
        password: 'OldPassword123!',
      });
      assert.equal(loginBefore.status, 200);
      const oldSessionToken = String(loginBefore.data.token || '');
      assert.ok(oldSessionToken.length >= 20);

      const meBefore = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { ...browserHeaders, authorization: `Bearer ${oldSessionToken}` },
      });
      assert.equal(meBefore.status, 200);

      const reset = await postJson(baseUrl, '/api/auth/reset-password', {
        token: resetToken,
        password: 'NewPassword123!',
      });
      assert.equal(reset.status, 200);
      assert.equal(reset.data.ok, true);
      assert.ok(reset.data.token, 'reset should return a session token for automatic sign-in');
      assert.equal((reset.data as { user?: { email?: string } }).user?.email, user.email);

      const autoSessionToken = String(reset.data.token || '');
      const meAuto = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { ...browserHeaders, authorization: `Bearer ${autoSessionToken}` },
      });
      assert.equal(meAuto.status, 200, 'auto-issued session should authenticate immediately');

      const userAfterReset = store.getState().users.find((u) => u.id === user.id);
      assert.ok(userAfterReset);
      assert.equal(verifyPassword('NewPassword123!', userAfterReset.passwordHash, userAfterReset.passwordSalt), true);
      assert.equal(verifyPassword('OldPassword123!', userAfterReset.passwordHash, userAfterReset.passwordSalt), false);

      const usedToken = store.getState().passwordResetTokens.find((t) => t.id === storedToken.id);
      assert.ok(usedToken?.usedAt);
      assert.equal(
        store.getState().sessions.filter((s) => s.userId === user.id).length,
        1,
        'reset should revoke prior sessions and issue exactly one new auto-login session'
      );
      assert.ok(store.getState().auditLogs.some((a) => a.action === 'PASSWORD_RESET' && a.entityId === user.id));

      const meAfterReset = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { ...browserHeaders, authorization: `Bearer ${oldSessionToken}` },
      });
      assert.equal(meAfterReset.status, 401);

      const reused = await postJson(baseUrl, '/api/auth/reset-password', {
        token: resetToken,
        password: 'AnotherPassword123!',
      });
      assert.equal(reused.status, 400);

      const expiredToken = 'expired-reset-token-1234567890';
      await store.mutate((draft) => {
        draft.passwordResetTokens.push({
          id: generateId('prt'),
          userId: user.id,
          email: user.email,
          tokenHash: hashToken(expiredToken),
          createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
          expiresAt: new Date(Date.now() - 60 * 1000).toISOString(),
        });
      });
      const expired = await postJson(baseUrl, '/api/auth/reset-password', {
        token: expiredToken,
        password: 'AnotherPassword123!',
      });
      assert.equal(expired.status, 400);

      const unknown = await postJson(baseUrl, '/api/auth/forgot-password', {
        email: 'missing.user@example.com',
      });
      assert.equal(unknown.status, 200);
      assert.equal(unknown.data.ok, true);
      assert.equal(captured.length, 1, 'unknown accounts should not trigger reset email delivery');

      const loginAfter = await postJson(baseUrl, '/api/auth/login', {
        email: user.email,
        password: 'NewPassword123!',
      });
      assert.equal(loginAfter.status, 200);
      assert.equal(typeof loginAfter.data.token, 'string');
    } finally {
      await closeServer(server);
      globalThis.fetch = originalFetch;
      if (prevResendKey === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = prevResendKey;
      if (prevEmailProvider === undefined) delete process.env.EMAIL_PROVIDER;
      else process.env.EMAIL_PROVIDER = prevEmailProvider;
      if (prevSmtpHost === undefined) delete process.env.SMTP_HOST;
      else process.env.SMTP_HOST = prevSmtpHost;
      await restoreCmsState(snapshot);
    }
  });
});

describe('CMS authenticated password change', () => {
  it('requires the current password and rotates the session after a successful change', async () => {
    const prevSessionSecret = process.env.SESSION_SECRET;
    const prevVercel = process.env.VERCEL;
    const prevVercelEnv = process.env.VERCEL_ENV;
    const snapshot = snapshotCmsState();

    process.env.SESSION_SECRET = 'test-change-password-secret-123456';
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;

    const { server, baseUrl } = await startTestServer();
    try {
      const user = await addUser('change.user@example.com', 'CurrentPassw0rd!');
      const nowMs = Date.now();
      const oldToken = signStatelessSessionToken(
        {
          uid: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          iat: nowMs,
          exp: nowMs + 60 * 60 * 1000,
        },
        process.env.SESSION_SECRET
      );
      await store.mutate((draft) => {
        draft.sessions.push({
          tokenHash: hashToken(oldToken),
          userId: user.id,
          createdAt: new Date(nowMs).toISOString(),
          lastActivityAt: new Date(nowMs).toISOString(),
          expiresAt: new Date(nowMs + 60 * 60 * 1000).toISOString(),
        });
      });

      const authHeaders = { authorization: `Bearer ${oldToken}` };

      const unauthenticated = await postJson(baseUrl, '/api/auth/change-password', {
        currentPassword: 'CurrentPassw0rd!',
        newPassword: 'NewPassw0rd123!',
      });
      assert.equal(unauthenticated.status, 401);

      const wrongCurrent = await postJson(
        baseUrl,
        '/api/auth/change-password',
        { currentPassword: 'WrongPassw0rd!', newPassword: 'NewPassw0rd123!' },
        authHeaders
      );
      assert.equal(wrongCurrent.status, 400);
      assert.match(String(wrongCurrent.data.error || ''), /Current password is incorrect/i);

      const tooShort = await postJson(
        baseUrl,
        '/api/auth/change-password',
        { currentPassword: 'CurrentPassw0rd!', newPassword: 'short' },
        authHeaders
      );
      assert.equal(tooShort.status, 400);

      const changed = await postJson(
        baseUrl,
        '/api/auth/change-password',
        { currentPassword: 'CurrentPassw0rd!', newPassword: 'NewPassw0rd123!' },
        authHeaders
      );
      assert.equal(changed.status, 200);
      assert.equal(changed.data.ok, true);
      const newToken = String(changed.data.token || '');
      assert.ok(newToken.startsWith('v1.'));
      assert.notEqual(newToken, oldToken);
      assert.equal((changed.data.user as { id?: string } | undefined)?.id, user.id);
      assert.equal(typeof changed.data.expiresAt, 'string');

      const meWithNewToken = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { ...browserHeaders, authorization: `Bearer ${newToken}` },
      });
      assert.equal(meWithNewToken.status, 200);
      const mePayload = (await meWithNewToken.json()) as { user?: { id?: string } };
      assert.equal(mePayload.user?.id, user.id);

      const meWithOldToken = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { ...browserHeaders, authorization: `Bearer ${oldToken}` },
      });
      assert.equal(meWithOldToken.status, 401);

      const userAfterChange = store.getState().users.find((u) => u.id === user.id);
      assert.ok(userAfterChange);
      assert.equal(verifyPassword('NewPassw0rd123!', userAfterChange.passwordHash, userAfterChange.passwordSalt), true);
      assert.equal(verifyPassword('CurrentPassw0rd!', userAfterChange.passwordHash, userAfterChange.passwordSalt), false);

      const userSessions = store.getState().sessions.filter((s) => s.userId === user.id);
      assert.equal(userSessions.length, 1);
      assert.equal(userSessions[0].tokenHash, hashToken(newToken));
      assert.ok(store.getState().auditLogs.some((a) => a.action === 'PASSWORD_CHANGE' && a.entityId === user.id));
    } finally {
      await closeServer(server);
      if (prevSessionSecret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = prevSessionSecret;
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
      if (prevVercelEnv === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = prevVercelEnv;
      await restoreCmsState(snapshot);
    }
  });
});
