import nodemailer from 'nodemailer';
import type {
  EmailDeliveryLog,
  EmailSettings,
  EnquiryRecord,
  QuotationRequest,
  ThemeSettings,
} from '../shared/types.ts';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function stripCrLf(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function renderTemplate(template: string, vars: Record<string, string>): string {
  return stripCrLf(template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => vars[key] ?? ''));
}

export function buildEmailDedupeKey(
  relatedType: 'ENQUIRY' | 'QUOTATION' | 'TEST',
  relatedId: string,
  recipientRole: 'INTERNAL' | 'CUSTOMER' | 'TEST'
): string | undefined {
  if (relatedType === 'TEST') return undefined;
  return `${relatedType}:${relatedId}:${recipientRole}`;
}

export function isGmailSmtpHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  return normalized === 'smtp.gmail.com' || normalized.endsWith('.gmail.com');
}

export interface ResolvedSmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  requireTLS: boolean;
  user: string;
  pass: string;
  isGmail: boolean;
}

export function resolveSmtpConfig(env: NodeJS.ProcessEnv = process.env): ResolvedSmtpConfig | null {
  const host = (env.SMTP_HOST || '').trim();
  if (!host) return null;

  const port = Number((env.SMTP_PORT || '587').trim()) || 587;
  const rawSecure = (env.SMTP_SECURE || '').trim().toLowerCase();
  const secure = rawSecure === 'true' ? true : rawSecure === 'false' ? false : port === 465;
  const isGmail = isGmailSmtpHost(host);
  const requireTLS = !secure && isGmail;
  const user = (env.SMTP_USER || '').trim();
  const rawPass = (env.SMTP_PASS || '').trim();
  // Google displays 16-character App Passwords in four groups separated by spaces
  const pass = isGmail ? rawPass.replace(/\s+/g, '') : rawPass;

  return { host, port, secure, requireTLS, user, pass, isGmail };
}

function redactSecret(text: string, secret?: string): string {
  if (!secret || secret.length < 4) return text;
  return text.split(secret).join('[redacted]');
}

function isTransientEmailError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const rec = err as { code?: unknown; responseCode?: unknown; message?: unknown };
  const code = String(rec.code || '').toUpperCase();
  const responseCode = Number(rec.responseCode || 0);
  const msg = String(rec.message || '').toLowerCase();

  // Never retry authentication, permanent recipient, or configuration failures
  if (
    code === 'EAUTH' ||
    responseCode === 535 ||
    responseCode === 534 ||
    responseCode === 530 ||
    responseCode === 550 ||
    responseCode === 553 ||
    responseCode === 554 ||
    msg.includes('invalid login') ||
    msg.includes('badcredentials') ||
    msg.includes('username and password not accepted')
  ) {
    return false;
  }

  if (
    code === 'ETIMEDOUT' ||
    code === 'ESOCKET' ||
    code === 'ECONNECTION' ||
    code === 'ECONNRESET' ||
    code === 'EAI_AGAIN' ||
    code === 'ENOTFOUND' ||
    (responseCode >= 400 && responseCode < 500) ||
    msg.includes('timeout') ||
    msg.includes('temporar') ||
    msg.includes('try again')
  ) {
    return true;
  }
  return false;
}

function formatSmtpError(err: unknown, config: ResolvedSmtpConfig): string {
  const raw = err instanceof Error ? err.message : 'Unknown SMTP error';
  const redacted = redactSecret(raw, config.pass);
  const rec = err as { code?: unknown; responseCode?: unknown };
  const code = String(rec?.code || '').toUpperCase();
  const responseCode = Number(rec?.responseCode || 0);

  if (code === 'EAUTH' || responseCode === 535 || responseCode === 534) {
    return config.isGmail
      ? 'Gmail SMTP authentication failed (535). Verify SMTP_USER and use a valid 16-character Google App Password in SMTP_PASS (2-Step Verification must be enabled).'
      : 'SMTP authentication failed. Verify SMTP_USER and SMTP_PASS in server environment variables.';
  }
  if (code === 'ETIMEDOUT' || code === 'ECONNECTION' || code === 'ESOCKET') {
    return `Unable to reach SMTP server ${config.host}:${config.port}. Verify network connectivity, port, and TLS/SSL settings.`;
  }
  return `SMTP error${responseCode ? ` (${responseCode})` : ''}: ${redacted.slice(0, 260)}`;
}

export interface EmailColors {
  primary: string;
  accent: string;
  text: string;
  muted: string;
  background: string;
  surface: string;
  border: string;
}

const DEFAULT_EMAIL_COLORS: EmailColors = {
  primary: '#C0392B',
  accent: '#C5A36A',
  text: '#282421',
  muted: '#645C54',
  background: '#FAF7F0',
  surface: '#FFFEFA',
  border: '#DED3C4',
};

export function themeToEmailColors(theme: ThemeSettings): EmailColors {
  return {
    primary: theme.primaryRed || DEFAULT_EMAIL_COLORS.primary,
    accent: theme.champagneGold || DEFAULT_EMAIL_COLORS.accent,
    text: '#282421',
    muted: '#645C54',
    background: theme.ivoryBg || DEFAULT_EMAIL_COLORS.background,
    surface: '#FFFEFA',
    border: theme.sandBg || DEFAULT_EMAIL_COLORS.border,
  };
}

export function defaultMailboxAddress(mailbox = 'info'): string {
  const local = stripCrLf(mailbox).toLowerCase() || 'info';
  return `${local}@mrcint.com`;
}

function resolveEmailColors(colors?: EmailColors): EmailColors {
  return { ...DEFAULT_EMAIL_COLORS, ...(colors || {}) };
}

export function buildBrandedEmailHtml(params: {
  eyebrow?: string;
  heading: string;
  referenceNumber: string;
  submittedAt: string;
  intro: string;
  nextSteps?: string;
  rows: Array<{ label: string; value: string }>;
  items?: Array<{ productName: string; modelLabel?: string; sku?: string; quantity: number }>;
  messageLabel?: string;
  messageBody?: string;
  companyName?: string;
  companyAddress?: string;
  colors?: EmailColors;
}): string {
  const c = resolveEmailColors(params.colors);
  const companyName = params.companyName?.trim() || 'MRC International';
  const companyAddress =
    params.companyAddress?.trim() || 'Suite 208, Ajman Freezone, Ajman – UAE';
  const detailsRows = params.rows
    .filter((r) => r.value.trim().length > 0)
    .map(
      (r) => `
      <tr>
        <td style="padding:10px 14px;border-bottom:1px solid #DED3C4;color:#645C54;font-size:13px;font-weight:600;width:34%;vertical-align:top;">${escapeHtml(r.label)}</td>
        <td style="padding:10px 14px;border-bottom:1px solid #DED3C4;color:#282421;font-size:14px;vertical-align:top;">${escapeHtml(r.value)}</td>
      </tr>`
    )
    .join('');

  const itemsTable =
    params.items && params.items.length > 0
      ? `
      <div style="margin-top:24px;">
        <h3 style="margin:0 0 10px;font-family:Georgia,serif;font-size:18px;color:#282421;">Requested Products</h3>
        <table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;border:1px solid #DED3C4;background:#FFFEFA;">
          <thead>
            <tr style="background:#F3EBDE;">
              <th align="left" style="padding:10px 12px;font-size:12px;color:#282421;border-bottom:1px solid #DED3C4;">Product</th>
              <th align="left" style="padding:10px 12px;font-size:12px;color:#282421;border-bottom:1px solid #DED3C4;">Model / SKU</th>
              <th align="right" style="padding:10px 12px;font-size:12px;color:#282421;border-bottom:1px solid #DED3C4;">Quantity</th>
            </tr>
          </thead>
          <tbody>
            ${params.items
              .map(
                (item) => `
              <tr>
                <td style="padding:10px 12px;font-size:14px;color:#282421;border-bottom:1px solid #EDE2D0;">${escapeHtml(item.productName)}</td>
                <td style="padding:10px 12px;font-size:13px;color:#645C54;border-bottom:1px solid #EDE2D0;">${escapeHtml(item.modelLabel || item.sku || 'Standard family')}</td>
                <td align="right" style="padding:10px 12px;font-size:14px;font-weight:600;color:#282421;border-bottom:1px solid #EDE2D0;">${escapeHtml(item.quantity)}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>`
      : '';

  const messageSection = params.messageBody
    ? `
      <div style="margin-top:24px;padding:16px 18px;background:#FFFDF8;border:1px solid #DED3C4;border-radius:8px;">
        <div style="font-size:12px;font-weight:600;color:#96744A;margin-bottom:6px;">${escapeHtml(params.messageLabel || 'Additional Requirements')}</div>
        <div style="font-size:14px;line-height:1.6;color:#282421;white-space:pre-line;">${escapeHtml(params.messageBody)}</div>
      </div>`
    : '';

  const nextStepsSection = params.nextSteps
    ? `
      <div style="margin-top:24px;padding:14px 18px;background:#F3EBDE;border-left:3px solid #C5A36A;border-radius:4px;font-size:13px;line-height:1.6;color:#282421;">
        ${escapeHtml(params.nextSteps)}
      </div>`
    : '';

  return `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:${c.background};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:${c.text};">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;margin:0 auto;background:${c.surface};border:1px solid ${c.border};border-radius:10px;overflow:hidden;">
    <tr>
      <td style="padding:26px 28px;background:#EDE2D0;border-bottom:2px solid ${c.accent};">
        <div style="font-family:Georgia,serif;font-size:22px;color:${c.text};font-weight:600;">${escapeHtml(companyName)}</div>
        <div style="font-size:12px;color:${c.muted};margin-top:4px;">${escapeHtml(companyAddress)}</div>
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        ${params.eyebrow ? `<div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:${c.accent};margin-bottom:8px;">${escapeHtml(params.eyebrow)}</div>` : ''}
        <h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:${c.text};">${escapeHtml(params.heading)}</h2>
        <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:${c.muted};">${escapeHtml(params.intro)}</p>
        <div style="display:inline-block;padding:8px 14px;background:#FCE3E1;border:1px solid #F28B88;border-radius:6px;font-size:13px;font-weight:600;color:#282421;margin-bottom:20px;">
          Reference: ${escapeHtml(params.referenceNumber)}
        </div>
        <table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;border-top:1px solid #DED3C4;">
          ${detailsRows}
          <tr>
            <td style="padding:10px 14px;border-bottom:1px solid #DED3C4;color:#645C54;font-size:13px;font-weight:600;">Submitted</td>
            <td style="padding:10px 14px;border-bottom:1px solid #DED3C4;color:#282421;font-size:14px;">${escapeHtml(params.submittedAt)}</td>
          </tr>
        </table>
        ${itemsTable}
        ${messageSection}
        ${nextStepsSection}
      </td>
    </tr>
    <tr>
      <td style="padding:18px 28px;background:#F3EBDE;border-top:1px solid ${c.border};font-size:12px;color:${c.muted};line-height:1.5;">
        This message was generated by the ${escapeHtml(companyName)} web platform. Quotation submissions do not create a payment obligation.
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function resolveSenderEmail(settings: EmailSettings, smtpConfig?: ResolvedSmtpConfig | null): string {
  const envFrom = (process.env.EMAIL_FROM || '').trim();
  const configured = (settings.fromEmail || '').trim();
  if (smtpConfig?.isGmail && smtpConfig.user) {
    // Gmail requires From to match the authenticated account or a configured Gmail alias
    if (envFrom && !envFrom.includes('your-gmail-address@gmail.com')) {
      return envFrom;
    }
    return smtpConfig.user;
  }
  if (envFrom && (!configured || configured === 'no-reply@mrcint.com')) {
    return envFrom;
  }
  return configured || envFrom || smtpConfig?.user || 'no-reply@mrcint.com';
}

function formatFromHeader(settings: EmailSettings, smtpConfig?: ResolvedSmtpConfig | null): string {
  const sender = stripCrLf(resolveSenderEmail(settings, smtpConfig));
  if (sender.includes('<') && sender.includes('>')) {
    return sender;
  }
  const safeName = stripCrLf(settings.fromName || '');
  return safeName ? `${safeName} <${sender}>` : sender;
}

export interface EmailAttachmentPayload {
  filename: string;
  content: Buffer;
  contentType?: string;
}

export interface SmtpSenderLike {
  sendMail(options: {
    from: string;
    to: string;
    cc?: string;
    replyTo?: string;
    subject: string;
    html: string;
    attachments?: Array<{ filename: string; content: Buffer; contentType?: string }>;
  }): Promise<{ messageId?: string }>;
  close?: () => void;
}

export interface DispatchEmailResult {
  status: 'SENT' | 'QUEUED' | 'FAILED';
  providerUsed: string;
  providerMessageId?: string;
  errorMessage?: string;
  attemptsUsed: number;
}

const DEFAULT_MAX_ATTEMPTS = 3;
const BASE_RETRY_DELAY_MS = 500;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function computeBackoffMs(attempt: number, baseMs: number): number {
  const exp = baseMs * Math.pow(2, Math.max(0, attempt - 1));
  const jitter = Math.floor(Math.random() * Math.min(250, exp * 0.25));
  return exp + jitter;
}

export async function dispatchEmail(params: {
  settings: EmailSettings;
  to: string[];
  cc?: string[];
  replyTo?: string;
  subject: string;
  htmlBody: string;
  attachments?: EmailAttachmentPayload[];
  maxAttempts?: number;
  baseRetryDelayMs?: number;
  _smtpTransportFactory?: (config: ResolvedSmtpConfig) => SmtpSenderLike;
  _sleep?: (ms: number) => Promise<void>;
}): Promise<DispatchEmailResult> {
  const resolution = resolveActiveProvider(params.settings.provider);

  if (resolution.provider === 'none') {
    return {
      status: 'QUEUED',
      providerUsed: resolution.providerUsed,
      errorMessage: resolution.reason,
      attemptsUsed: 1,
    };
  }

  const maxAttempts = Math.min(Math.max(params.maxAttempts ?? DEFAULT_MAX_ATTEMPTS, 1), 3);
  const baseDelayMs = params.baseRetryDelayMs ?? BASE_RETRY_DELAY_MS;
  const sleep = params._sleep ?? defaultSleep;
  const safeSubject = stripCrLf(params.subject);
  const safeTo = params.to.map((addr) => stripCrLf(addr)).filter(Boolean);
  const safeCc = (params.cc || []).map((addr) => stripCrLf(addr)).filter(Boolean);
  const safeReplyTo = params.replyTo ? stripCrLf(params.replyTo) : undefined;
  const attachments = params.attachments && params.attachments.length > 0 ? params.attachments : undefined;

  if (safeTo.length === 0) {
    return {
      status: 'FAILED',
      providerUsed: resolution.providerUsed,
      errorMessage: 'No recipient email address configured for this notification.',
      attemptsUsed: 1,
    };
  }

  if (resolution.provider === 'resend') {
    const apiKey = (process.env.RESEND_API_KEY || '').trim();
    if (!apiKey) {
      return {
        status: 'QUEUED',
        providerUsed: 'resend',
        errorMessage: 'RESEND_API_KEY is missing in server environment variables.',
        attemptsUsed: 1,
      };
    }
    const fromHeader = formatFromHeader(params.settings);
    let lastError = 'Unknown email dispatch error';

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: fromHeader,
            to: safeTo,
            cc: safeCc.length > 0 ? safeCc : undefined,
            reply_to: safeReplyTo,
            subject: safeSubject,
            html: params.htmlBody,
            attachments: attachments
              ? attachments.map((a) => ({
                  filename: stripCrLf(a.filename),
                  content: a.content.toString('base64'),
                }))
              : undefined,
          }),
        });
        if (!res.ok) {
          const errText = await res.text();
          let detail = errText.slice(0, 240);
          try {
            const parsed = JSON.parse(errText) as { message?: string };
            if (parsed?.message) detail = parsed.message;
          } catch {
            // keep raw truncated detail
          }
          const hint =
            res.status === 401
              ? ' Verify RESEND_API_KEY in server environment variables.'
              : res.status === 403
              ? ' Verify your sender domain/address in Resend or set EMAIL_FROM to a verified address.'
              : '';
          lastError = `Resend HTTP ${res.status}: ${redactSecret(detail, apiKey)}${hint}`;
          const retryable = res.status === 429 || res.status >= 500;
          if (!retryable || attempt === maxAttempts) {
            return {
              status: 'FAILED',
              providerUsed: 'resend',
              errorMessage: lastError,
              attemptsUsed: attempt,
            };
          }
          await sleep(computeBackoffMs(attempt, baseDelayMs));
          continue;
        }
        let messageId: string | undefined;
        try {
          const data = (await res.json()) as { id?: string };
          if (data?.id) messageId = String(data.id);
        } catch {
          // ignore body parse failure on 2xx
        }
        return {
          status: 'SENT',
          providerUsed: 'resend',
          providerMessageId: messageId,
          attemptsUsed: attempt,
        };
      } catch (err) {
        lastError = redactSecret(
          err instanceof Error ? err.message : 'Unknown email dispatch error',
          apiKey
        );
        if (attempt === maxAttempts) {
          return {
            status: 'FAILED',
            providerUsed: 'resend',
            errorMessage: lastError,
            attemptsUsed: attempt,
          };
        }
        await sleep(computeBackoffMs(attempt, baseDelayMs));
      }
    }
    return {
      status: 'FAILED',
      providerUsed: 'resend',
      errorMessage: lastError,
      attemptsUsed: maxAttempts,
    };
  }

  // SMTP (including Gmail SMTP via smtp.gmail.com)
  const smtpConfig = resolveSmtpConfig();
  if (!smtpConfig) {
    return {
      status: 'QUEUED',
      providerUsed: 'smtp',
      errorMessage: 'SMTP_HOST is missing in server environment variables.',
      attemptsUsed: 1,
    };
  }
  if (smtpConfig.user && !smtpConfig.pass) {
    return {
      status: 'QUEUED',
      providerUsed: smtpConfig.isGmail ? 'gmail-smtp' : 'smtp',
      errorMessage: smtpConfig.isGmail
        ? 'Gmail SMTP requires both SMTP_USER and SMTP_PASS (16-character Google App Password) in server environment variables.'
        : 'SMTP_USER is set, but SMTP_PASS is missing in server environment variables.',
      attemptsUsed: 1,
    };
  }

  const fromHeader = formatFromHeader(params.settings, smtpConfig);
  const providerLabel = smtpConfig.isGmail ? 'gmail-smtp' : 'smtp';
  const createTransport =
    params._smtpTransportFactory ??
    ((cfg: ResolvedSmtpConfig) =>
      nodemailer.createTransport({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.secure,
        requireTLS: cfg.requireTLS,
        auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      }) as SmtpSenderLike);

  let lastError = 'Unknown SMTP dispatch error';
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const transporter = createTransport(smtpConfig);
    try {
      const info = await transporter.sendMail({
        from: fromHeader,
        to: safeTo.join(', '),
        cc: safeCc.length > 0 ? safeCc.join(', ') : undefined,
        replyTo: safeReplyTo,
        subject: safeSubject,
        html: params.htmlBody,
        attachments: attachments
          ? attachments.map((a) => ({
              filename: stripCrLf(a.filename),
              content: a.content,
              contentType: a.contentType,
            }))
          : undefined,
      });
      return {
        status: 'SENT',
        providerUsed: providerLabel,
        providerMessageId: info?.messageId ? String(info.messageId) : undefined,
        attemptsUsed: attempt,
      };
    } catch (err) {
      lastError = formatSmtpError(err, smtpConfig);
      if (!isTransientEmailError(err) || attempt === maxAttempts) {
        return {
          status: 'FAILED',
          providerUsed: providerLabel,
          errorMessage: lastError,
          attemptsUsed: attempt,
        };
      }
      await sleep(computeBackoffMs(attempt, baseDelayMs));
    } finally {
      try {
        transporter.close?.();
      } catch {
        // ignore close failure
      }
    }
  }

  return {
    status: 'FAILED',
    providerUsed: providerLabel,
    errorMessage: lastError,
    attemptsUsed: maxAttempts,
  };
}

export function resolveActiveProvider(configured: EmailSettings['provider']): {
  provider: 'none' | 'smtp' | 'resend';
  providerUsed: string;
  reason?: string;
} {
  const hasResend = Boolean((process.env.RESEND_API_KEY || '').trim());
  const smtpConfig = resolveSmtpConfig();
  const hasSmtp = Boolean(smtpConfig);
  const envProvider = (process.env.EMAIL_PROVIDER || '').trim().toLowerCase();

  if (configured === 'resend') {
    if (hasResend) return { provider: 'resend', providerUsed: 'resend' };
    return {
      provider: 'none',
      providerUsed: 'resend',
      reason: 'Resend is selected in CMS settings, but RESEND_API_KEY is missing in server environment variables.',
    };
  }

  if (configured === 'smtp') {
    if (hasSmtp) return { provider: 'smtp', providerUsed: smtpConfig!.isGmail ? 'gmail-smtp' : 'smtp' };
    return {
      provider: 'none',
      providerUsed: 'smtp',
      reason: 'SMTP is selected in CMS settings, but SMTP_HOST is missing in server environment variables.',
    };
  }

  // When CMS provider is 'none', respect explicit EMAIL_PROVIDER env var first, then auto-detect
  if (envProvider === 'none') {
    return {
      provider: 'none',
      providerUsed: 'disabled',
      reason: 'EMAIL_PROVIDER is explicitly set to "none". Notification stored in outbox for manual review or later delivery.',
    };
  }
  if (envProvider === 'smtp' && hasSmtp) {
    return { provider: 'smtp', providerUsed: smtpConfig!.isGmail ? 'gmail-smtp' : 'smtp' };
  }
  if (envProvider === 'resend' && hasResend) {
    return { provider: 'resend', providerUsed: 'resend' };
  }
  if (hasSmtp && (smtpConfig!.isGmail || !hasResend)) {
    return { provider: 'smtp', providerUsed: smtpConfig!.isGmail ? 'gmail-smtp' : 'smtp' };
  }
  if (hasResend) return { provider: 'resend', providerUsed: 'resend' };
  if (hasSmtp) return { provider: 'smtp', providerUsed: 'smtp' };
  return {
    provider: 'none',
    providerUsed: 'unconfigured',
    reason:
      'Email provider credentials are not configured in server environment variables. Notification stored in outbox for delivery once SMTP or Resend is configured.',
  };
}

export function resolveRuntimeEmailSettings(
  base: EmailSettings,
  env: NodeJS.ProcessEnv = process.env
): EmailSettings {
  const envDefaultTo = (env.EMAIL_DEFAULT_TO || '').trim();
  if (!envDefaultTo) return base;

  const recipients = envDefaultTo
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.includes('@'));
  if (recipients.length === 0) return base;

  const resolveRuleTo = (current: string[]) => {
    const normalized = current.map((s) => s.trim()).filter(Boolean);
    if (normalized.length === 0) return recipients;
    const isSeedDefaultOnly =
      normalized.length === 1 && normalized[0].toLowerCase() === 'info@mrcint.com';
    return isSeedDefaultOnly ? recipients : normalized;
  };

  return {
    ...base,
    routing: {
      GENERAL: { ...base.routing.GENERAL, to: resolveRuleTo(base.routing.GENERAL.to) },
      PRODUCT: { ...base.routing.PRODUCT, to: resolveRuleTo(base.routing.PRODUCT.to) },
      SERVICE: { ...base.routing.SERVICE, to: resolveRuleTo(base.routing.SERVICE.to) },
      QUOTATION: { ...base.routing.QUOTATION, to: resolveRuleTo(base.routing.QUOTATION.to) },
    },
  };
}

export function buildQuotationEmailLog(
  quotation: QuotationRequest,
  settings: EmailSettings,
  branding?: EmailBranding
): Omit<EmailDeliveryLog, 'id' | 'status' | 'providerUsed' | 'attempts' | 'createdAt' | 'lastAttemptAt'> {
  const rule = settings.routing.QUOTATION;
  const companyOrName = quotation.companyName?.trim() || quotation.fullName;
  const subject = renderTemplate(rule.subjectTemplate, {
    referenceNumber: quotation.referenceNumber,
    companyOrName,
  });

  const htmlBody = buildBrandedEmailHtml({
    eyebrow: 'Internal RFQ Alert',
    heading: 'New Quotation Request',
    referenceNumber: quotation.referenceNumber,
    submittedAt: new Date(quotation.createdAt).toUTCString(),
    intro: 'A new multi-product quotation request has been submitted through the MRC International website.',
    rows: [
      { label: 'Full Name', value: quotation.fullName },
      { label: 'Company', value: quotation.companyName || '' },
      { label: 'Email Address', value: quotation.email },
      { label: 'Phone Number', value: quotation.phone || '' },
      { label: 'Country', value: quotation.country || '' },
      {
        label: 'Attachments',
        value: quotation.attachments?.length
          ? quotation.attachments.map((a) => a.fileName).join(', ')
          : '',
      },
    ],
    items: quotation.items.map((item) => ({
      productName: item.productName,
      modelLabel: item.modelLabel || item.modelNumber,
      sku: item.sku,
      quantity: item.quantity,
    })),
    messageLabel: 'Additional Requirements',
    messageBody: quotation.additionalRequirements,
    nextSteps: `Reply directly to this email to respond to ${quotation.fullName} (${quotation.email}).`,
    ...(branding || {}),
  });

  return {
    relatedType: 'QUOTATION',
    relatedId: quotation.id,
    referenceNumber: quotation.referenceNumber,
    recipientRole: 'INTERNAL',
    dedupeKey: buildEmailDedupeKey('QUOTATION', quotation.id, 'INTERNAL'),
    to: rule.to.length > 0 ? rule.to : [process.env.EMAIL_DEFAULT_TO || 'info@mrcint.com'],
    cc: rule.cc || [],
    replyTo: quotation.email,
    subject,
    htmlBody,
  };
}

export function buildQuotationAcknowledgementEmailLog(
  quotation: QuotationRequest,
  settings: EmailSettings,
  branding?: EmailBranding
): Omit<EmailDeliveryLog, 'id' | 'status' | 'providerUsed' | 'attempts' | 'createdAt' | 'lastAttemptAt'> | null {
  const rule = settings.routing.QUOTATION;
  if (!rule.sendAcknowledgement) return null;

  const companyOrName = quotation.companyName?.trim() || quotation.fullName;
  const subject = renderTemplate(
    rule.acknowledgementSubject || 'Quotation Request Received | {{referenceNumber}}',
    {
      referenceNumber: quotation.referenceNumber,
      companyOrName,
    }
  );
  const replyTo = rule.to[0] || process.env.EMAIL_DEFAULT_TO || 'info@mrcint.com';

  const htmlBody = buildBrandedEmailHtml({
    eyebrow: 'Thank You',
    heading: 'We Received Your Quotation Request',
    referenceNumber: quotation.referenceNumber,
    submittedAt: new Date(quotation.createdAt).toUTCString(),
    intro: `Dear ${quotation.fullName}, thank you for contacting MRC International. Your Request for Quotation has been successfully recorded and our team will contact you shortly.`,
    rows: [
      { label: 'Submitted By', value: quotation.fullName },
      { label: 'Company', value: quotation.companyName || '' },
      { label: 'Phone Number', value: quotation.phone || '' },
      { label: 'Country', value: quotation.country || '' },
      {
        label: 'Attachments',
        value: quotation.attachments?.length
          ? quotation.attachments.map((a) => a.fileName).join(', ')
          : '',
      },
    ],
    items: quotation.items.map((item) => ({
      productName: item.productName,
      modelLabel: item.modelLabel || item.modelNumber,
      sku: item.sku,
      quantity: item.quantity,
    })),
    messageLabel: 'Your Additional Requirements',
    messageBody: quotation.additionalRequirements,
    nextSteps: `Please quote reference ${quotation.referenceNumber} if you need to follow up. Our commercial team in Ajman, UAE will review your requirements and contact you shortly.`,
    ...(branding || {}),
  });

  return {
    relatedType: 'QUOTATION',
    relatedId: quotation.id,
    referenceNumber: quotation.referenceNumber,
    recipientRole: 'CUSTOMER',
    dedupeKey: buildEmailDedupeKey('QUOTATION', quotation.id, 'CUSTOMER'),
    to: [quotation.email],
    cc: [],
    replyTo,
    subject,
    htmlBody,
  };
}

export function buildEnquiryEmailLog(
  enquiry: EnquiryRecord,
  settings: EmailSettings,
  branding?: EmailBranding
): Omit<EmailDeliveryLog, 'id' | 'status' | 'providerUsed' | 'attempts' | 'createdAt' | 'lastAttemptAt'> {
  const ruleKey =
    enquiry.enquiryType === 'PRODUCT'
      ? 'PRODUCT'
      : enquiry.enquiryType === 'SERVICE'
      ? 'SERVICE'
      : enquiry.enquiryType === 'QUOTATION'
      ? 'QUOTATION'
      : 'GENERAL';
  const rule = settings.routing[ruleKey];
  const companyOrName = enquiry.companyName?.trim() || enquiry.fullName;

  const subject = renderTemplate(rule.subjectTemplate, {
    referenceNumber: enquiry.referenceNumber,
    companyOrName,
    productName: enquiry.productName || 'Product',
    serviceName: enquiry.serviceName || 'Service',
  });

  const htmlBody = buildBrandedEmailHtml({
    eyebrow: 'Internal Enquiry Alert',
    heading: `${enquiry.enquiryType === 'PRODUCT' ? 'Product' : enquiry.enquiryType === 'SERVICE' ? 'Service' : 'Customer'} Enquiry`,
    referenceNumber: enquiry.referenceNumber,
    submittedAt: new Date(enquiry.createdAt).toUTCString(),
    intro: 'A new enquiry was submitted via the MRC International website.',
    rows: [
      { label: 'Full Name', value: enquiry.fullName },
      { label: 'Company', value: enquiry.companyName || '' },
      { label: 'Email Address', value: enquiry.email },
      { label: 'Phone Number', value: enquiry.phone || '' },
      { label: 'Country', value: enquiry.country || '' },
      { label: 'Enquiry Type', value: enquiry.enquiryType },
      { label: 'Product Category', value: enquiry.categoryName || '' },
      { label: 'Selected Product', value: enquiry.productName || '' },
      { label: 'Selected Service', value: enquiry.serviceName || '' },
      { label: 'Search Term', value: enquiry.searchTerm || '' },
      {
        label: 'Attachments',
        value: enquiry.attachments?.length
          ? enquiry.attachments.map((a) => a.fileName).join(', ')
          : '',
      },
    ],
    messageLabel: 'Message',
    messageBody: enquiry.message,
    nextSteps: `Reply directly to this email to respond to ${enquiry.fullName} (${enquiry.email}).`,
    ...(branding || {}),
  });

  return {
    relatedType: 'ENQUIRY',
    relatedId: enquiry.id,
    referenceNumber: enquiry.referenceNumber,
    recipientRole: 'INTERNAL',
    dedupeKey: buildEmailDedupeKey('ENQUIRY', enquiry.id, 'INTERNAL'),
    to: rule.to.length > 0 ? rule.to : [process.env.EMAIL_DEFAULT_TO || 'info@mrcint.com'],
    cc: rule.cc || [],
    replyTo: enquiry.email,
    subject,
    htmlBody,
  };
}

export function buildEnquiryAcknowledgementEmailLog(
  enquiry: EnquiryRecord,
  settings: EmailSettings,
  branding?: EmailBranding
): Omit<EmailDeliveryLog, 'id' | 'status' | 'providerUsed' | 'attempts' | 'createdAt' | 'lastAttemptAt'> | null {
  const ruleKey =
    enquiry.enquiryType === 'PRODUCT'
      ? 'PRODUCT'
      : enquiry.enquiryType === 'SERVICE'
      ? 'SERVICE'
      : enquiry.enquiryType === 'QUOTATION'
      ? 'QUOTATION'
      : 'GENERAL';
  const rule = settings.routing[ruleKey];
  if (!rule.sendAcknowledgement) return null;

  const companyOrName = enquiry.companyName?.trim() || enquiry.fullName;
  const subject = renderTemplate(
    rule.acknowledgementSubject || 'We Received Your Enquiry | {{referenceNumber}}',
    {
      referenceNumber: enquiry.referenceNumber,
      companyOrName,
      productName: enquiry.productName || 'Product',
      serviceName: enquiry.serviceName || 'Service',
    }
  );
  const replyTo = rule.to[0] || process.env.EMAIL_DEFAULT_TO || 'info@mrcint.com';

  const htmlBody = buildBrandedEmailHtml({
    eyebrow: 'Thank You',
    heading: 'We Received Your Enquiry',
    referenceNumber: enquiry.referenceNumber,
    submittedAt: new Date(enquiry.createdAt).toUTCString(),
    intro: `Dear ${enquiry.fullName}, thank you for contacting MRC International. Your enquiry has been safely recorded and our team will contact you shortly.`,
    rows: [
      { label: 'Submitted By', value: enquiry.fullName },
      { label: 'Enquiry Type', value: enquiry.enquiryType },
      { label: 'Company', value: enquiry.companyName || '' },
      { label: 'Phone Number', value: enquiry.phone || '' },
      { label: 'Country', value: enquiry.country || '' },
      { label: 'Product Category', value: enquiry.categoryName || '' },
      { label: 'Selected Product', value: enquiry.productName || '' },
      { label: 'Selected Service', value: enquiry.serviceName || '' },
      {
        label: 'Attachments',
        value: enquiry.attachments?.length
          ? enquiry.attachments.map((a) => a.fileName).join(', ')
          : '',
      },
    ],
    messageLabel: 'Your Message',
    messageBody: enquiry.message,
    nextSteps: `Please quote reference ${enquiry.referenceNumber} if you need to follow up. Our team in Ajman, United Arab Emirates will get back to you shortly.`,
    ...(branding || {}),
  });

  return {
    relatedType: 'ENQUIRY',
    relatedId: enquiry.id,
    referenceNumber: enquiry.referenceNumber,
    recipientRole: 'CUSTOMER',
    dedupeKey: buildEmailDedupeKey('ENQUIRY', enquiry.id, 'CUSTOMER'),
    to: [enquiry.email],
    cc: [],
    replyTo,
    subject,
    htmlBody,
  };
}

export interface EmailBranding {
  companyName?: string;
  companyAddress?: string;
  colors?: EmailColors;
}

export function buildPasswordResetEmailHtml(params: {
  resetUrl: string;
  expiresAt: string;
  userName?: string;
  companyName?: string;
  companyAddress?: string;
  colors?: EmailColors;
}): string {
  const c = resolveEmailColors(params.colors);
  const companyName = params.companyName?.trim() || 'MRC International';
  const companyAddress =
    params.companyAddress?.trim() || 'Suite 208, Ajman Freezone, Ajman – UAE';
  const safeUrl = stripCrLf(params.resetUrl);
  const greeting = params.userName?.trim() ? `Dear ${escapeHtml(params.userName.trim())},` : 'Hello,';

  return `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:${c.background};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:${c.text};">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;margin:0 auto;background:${c.surface};border:1px solid ${c.border};border-radius:10px;overflow:hidden;">
    <tr>
      <td style="padding:26px 28px;background:#EDE2D0;border-bottom:2px solid ${c.accent};">
        <div style="font-family:Georgia,serif;font-size:22px;color:${c.text};font-weight:600;">${escapeHtml(companyName)}</div>
        <div style="font-size:12px;color:${c.muted};margin-top:4px;">${escapeHtml(companyAddress)}</div>
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:${c.accent};margin-bottom:8px;">Account Security</div>
        <h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:${c.text};">Reset Your Password</h2>
        <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:${c.muted};">${greeting} we received a request to reset the password for your ${escapeHtml(companyName)} CMS account. Click the button below to choose a new password.</p>
        <div style="margin:24px 0;text-align:center;">
          <a href="${escapeHtml(safeUrl)}" style="display:inline-block;padding:12px 28px;background:${c.primary};color:#FFFEFA;text-decoration:none;font-size:14px;font-weight:600;border-radius:6px;">Reset Password</a>
        </div>
        <p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:${c.muted};">This link expires on <strong style="color:${c.text};">${escapeHtml(params.expiresAt)}</strong>. If the button does not work, copy and paste this URL into your browser:</p>
        <p style="margin:0 0 20px;font-size:12px;line-height:1.6;color:${c.accent};word-break:break-all;">${escapeHtml(safeUrl)}</p>
        <div style="padding:14px 18px;background:#F3EBDE;border-left:3px solid ${c.accent};border-radius:4px;font-size:13px;line-height:1.6;color:${c.text};">
          If you did not request a password reset, you can safely ignore this email. Your password will remain unchanged.
        </div>
      </td>
    </tr>
    <tr>
      <td style="padding:18px 28px;background:#F3EBDE;border-top:1px solid ${c.border};font-size:12px;color:${c.muted};line-height:1.5;">
        This message was generated by the ${escapeHtml(companyName)} web platform.
      </td>
    </tr>
  </table>
</body>
</html>`;
}
