// server/vercelApp.ts
import "dotenv/config";
import express from "express";
import path3 from "path";

// shared/defaults.ts
var DEFAULT_LOGO_URL = "/assets/aistudio/Logo_cd10f2ea.png";
var DEFAULT_QUICK_CONNECT = {
  enabled: true,
  title: "Quick Connect",
  statusText: "Chris is Online",
  greeting: "Need pricing or a quick technical answer? Send a note below to speak directly with our team.",
  whatsappNumber: "971547795472",
  whatsappDisplay: "+971 54 779 5472",
  email: "info@mrcint.com",
  mobile: "+971 50 550 8798",
  mobileHref: "tel:+971505508798",
  defaultMessage: "Hello, I would like to connect with MRC International FZE.",
  topics: [
    {
      id: "topic-quote",
      label: "Request a Quote",
      text: "Hello, I would like to request a product quotation from MRC International."
    },
    {
      id: "topic-tech",
      label: "Technical Support",
      text: "Hello, I would like technical assistance from the MRC International team."
    },
    {
      id: "topic-general",
      label: "General Enquiry",
      text: "Hello, I have a general enquiry about your products and services."
    }
  ]
};
var DEFAULT_FOOTER_CREDIT = "Digital Experience by Azaroth Tech-Hive";
var DEFAULT_PARTNERS_COPY = {
  eyebrow: "Leading Supply Partners",
  headline: "Trusted by 200+ world-class industrial brands and organizations of all sizes.",
  description: "We proudly supply products from leading names in semiconductors, personal safety equipment, and industrial motors \u2014 ensuring dependable quality across every order."
};
var DEFAULT_WHY_CHOOSE_COPY = {
  eyebrow: "Why Choose Us",
  headline: "Real People. Real Work. Real Rewards.",
  description: "Empowering real individuals through hard work and dedication, leading to meaningful and tangible rewards."
};
function resolveQuickConnect(input) {
  if (!input || typeof input !== "object") {
    return DEFAULT_QUICK_CONNECT;
  }
  const topics = Array.isArray(input.topics) ? input.topics.filter(
    (t) => t && typeof t.label === "string" && t.label.trim().length > 0 && typeof t.text === "string" && t.text.trim().length > 0
  ) : DEFAULT_QUICK_CONNECT.topics;
  return {
    enabled: typeof input.enabled === "boolean" ? input.enabled : DEFAULT_QUICK_CONNECT.enabled,
    title: typeof input.title === "string" && input.title.trim() ? input.title.trim() : DEFAULT_QUICK_CONNECT.title,
    statusText: typeof input.statusText === "string" && input.statusText.trim() ? input.statusText.trim() : DEFAULT_QUICK_CONNECT.statusText,
    greeting: typeof input.greeting === "string" && input.greeting.trim() ? input.greeting.trim() : DEFAULT_QUICK_CONNECT.greeting,
    whatsappNumber: typeof input.whatsappNumber === "string" ? input.whatsappNumber.replace(/[^\d]/g, "") : DEFAULT_QUICK_CONNECT.whatsappNumber,
    whatsappDisplay: typeof input.whatsappDisplay === "string" ? input.whatsappDisplay.trim() : DEFAULT_QUICK_CONNECT.whatsappDisplay,
    email: typeof input.email === "string" ? input.email.trim() : DEFAULT_QUICK_CONNECT.email,
    mobile: typeof input.mobile === "string" ? input.mobile.trim() : DEFAULT_QUICK_CONNECT.mobile,
    mobileHref: typeof input.mobileHref === "string" && input.mobileHref.trim() ? input.mobileHref.trim() : DEFAULT_QUICK_CONNECT.mobileHref,
    defaultMessage: typeof input.defaultMessage === "string" && input.defaultMessage.trim() ? input.defaultMessage.trim() : DEFAULT_QUICK_CONNECT.defaultMessage,
    topics: topics.length > 0 ? topics : []
  };
}

// server/botProtection.ts
var BLOCKED_AI_USER_AGENTS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-Web",
  "anthropic-ai",
  "Google-Extended",
  "GoogleOther",
  "Google-CloudVertexBot",
  "CCBot",
  "PerplexityBot",
  "Perplexity-User",
  "Bytespider",
  "Amazonbot",
  "Meta-ExternalAgent",
  "Meta-ExternalFetcher",
  "FacebookBot",
  "Applebot-Extended",
  "cohere-ai",
  "Diffbot",
  "ImagesiftBot",
  "Omgilibot",
  "Omgili",
  "YouBot",
  "MistralAI-User",
  "DuckAssistBot",
  "AI2Bot",
  "Ai2Bot-Dolma",
  "Kangaroo Bot",
  "Timpibot",
  "Webzio-Extended",
  "TurnitinBot",
  "img2dataset",
  "Scrapy",
  "DataForSeoBot",
  "SemrushBot",
  "AhrefsBot",
  "MJ12bot",
  "DotBot",
  "PetalBot",
  "BLEXBot",
  "HTTrack",
  "WebCopier",
  "Offline Explorer",
  "SiteSnagger"
];
var EXTRA_SCRAPER_UA_PATTERNS = [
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
  /\bjina\.ai\b/i
];
function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
var BLOCKED_UA_REGEXES = [
  ...BLOCKED_AI_USER_AGENTS.map((ua) => new RegExp(escapeRegex(ua), "i")),
  ...EXTRA_SCRAPER_UA_PATTERNS
];
var X_ROBOTS_TAG_VALUE = "noindex, nofollow, noarchive, nosnippet, noimageindex, noai, noimageai";
var ANTI_INDEX_HEADERS = {
  "X-Robots-Tag": X_ROBOTS_TAG_VALUE,
  "TDM-Reservation": "1"
};
function isBlockedBotUserAgent(userAgent) {
  if (!userAgent) return false;
  return BLOCKED_UA_REGEXES.some((pattern) => pattern.test(userAgent));
}
function isCrossOriginRequest(req) {
  const originHeader = req.headers.origin;
  if (!originHeader || typeof originHeader !== "string" || originHeader === "null") {
    return false;
  }
  const forwardedHost = req.headers["x-forwarded-host"];
  const rawHost = (typeof forwardedHost === "string" ? forwardedHost.split(",")[0] : req.headers.host) || "";
  const expectedHost = rawHost.trim().toLowerCase();
  if (!expectedHost) return false;
  try {
    const parsedOrigin = new URL(originHeader);
    return parsedOrigin.host.toLowerCase() !== expectedHost;
  } catch {
    return true;
  }
}
function isBotProtectionEnabled() {
  return process.env.BOT_PROTECTION_ENABLED !== "false";
}
function applyAntiIndexHeaders(res) {
  for (const [key, value] of Object.entries(ANTI_INDEX_HEADERS)) {
    res.setHeader(key, value);
  }
}
function antiIndexMiddleware(_req, res, next) {
  applyAntiIndexHeaders(res);
  next();
}
function createBoundedRateLimiter(options) {
  const { keyPrefix, maxRequests, windowMs, maxBuckets = 5e3 } = options;
  const buckets = /* @__PURE__ */ new Map();
  const prune = (now) => {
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
  return (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || "unknown";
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
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1e3));
      res.setHeader("Retry-After", String(retryAfterSec));
      res.setHeader("Cache-Control", "no-store");
      return res.status(429).json({
        error: "Too many requests. Please wait a moment and try again."
      });
    }
    existing.count += 1;
    return next();
  };
}
function botProtectionMiddleware(req, res, next) {
  if (!isBotProtectionEnabled()) {
    return next();
  }
  const reqPath = (req.path || "/").toLowerCase();
  if (reqPath === "/robots.txt" || req.method === "OPTIONS") {
    return next();
  }
  const hasBearerAuth = typeof req.headers.authorization === "string" && req.headers.authorization.startsWith("Bearer ");
  if (hasBearerAuth) {
    return next();
  }
  const userAgent = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : "";
  if (isBlockedBotUserAgent(userAgent)) {
    res.setHeader("Cache-Control", "no-store");
    if (reqPath.startsWith("/api/")) {
      res.status(403).json({ error: "Automated access is not permitted." });
      return;
    }
    res.status(403).type("text/plain").send("Automated access is not permitted.");
    return;
  }
  if (reqPath.startsWith("/api/public/") && isCrossOriginRequest(req)) {
    res.setHeader("Cache-Control", "no-store");
    res.status(403).json({ error: "Cross-origin access to this API is not permitted." });
    return;
  }
  return next();
}
function publicApiHeadersMiddleware(_req, res, next) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  next();
}

// server/email.ts
import nodemailer from "nodemailer";
function escapeHtml(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}
function stripCrLf(value) {
  return value.replace(/[\r\n]+/g, " ").trim();
}
function renderTemplate(template, vars) {
  return stripCrLf(template.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? ""));
}
function buildEmailDedupeKey(relatedType, relatedId, recipientRole) {
  if (relatedType === "TEST") return void 0;
  return `${relatedType}:${relatedId}:${recipientRole}`;
}
function isGmailSmtpHost(host) {
  const normalized = host.trim().toLowerCase();
  return normalized === "smtp.gmail.com" || normalized.endsWith(".gmail.com");
}
function resolveSmtpConfig(env = process.env) {
  const host = (env.SMTP_HOST || "").trim();
  if (!host) return null;
  const port = Number((env.SMTP_PORT || "587").trim()) || 587;
  const rawSecure = (env.SMTP_SECURE || "").trim().toLowerCase();
  const secure = rawSecure === "true" ? true : rawSecure === "false" ? false : port === 465;
  const isGmail = isGmailSmtpHost(host);
  const requireTLS = !secure && isGmail;
  const user = (env.SMTP_USER || "").trim();
  const rawPass = (env.SMTP_PASS || "").trim();
  const pass = isGmail ? rawPass.replace(/\s+/g, "") : rawPass;
  return { host, port, secure, requireTLS, user, pass, isGmail };
}
function redactSecret(text, secret) {
  if (!secret || secret.length < 4) return text;
  return text.split(secret).join("[redacted]");
}
function isTransientEmailError(err) {
  if (!err || typeof err !== "object") return false;
  const rec = err;
  const code = String(rec.code || "").toUpperCase();
  const responseCode = Number(rec.responseCode || 0);
  const msg = String(rec.message || "").toLowerCase();
  if (code === "EAUTH" || responseCode === 535 || responseCode === 534 || responseCode === 530 || responseCode === 550 || responseCode === 553 || responseCode === 554 || msg.includes("invalid login") || msg.includes("badcredentials") || msg.includes("username and password not accepted")) {
    return false;
  }
  if (code === "ETIMEDOUT" || code === "ESOCKET" || code === "ECONNECTION" || code === "ECONNRESET" || code === "EAI_AGAIN" || code === "ENOTFOUND" || responseCode >= 400 && responseCode < 500 || msg.includes("timeout") || msg.includes("temporar") || msg.includes("try again")) {
    return true;
  }
  return false;
}
function formatSmtpError(err, config) {
  const raw = err instanceof Error ? err.message : "Unknown SMTP error";
  const redacted = redactSecret(raw, config.pass);
  const rec = err;
  const code = String(rec?.code || "").toUpperCase();
  const responseCode = Number(rec?.responseCode || 0);
  if (code === "EAUTH" || responseCode === 535 || responseCode === 534) {
    return config.isGmail ? "Gmail SMTP authentication failed (535). Verify SMTP_USER and use a valid 16-character Google App Password in SMTP_PASS (2-Step Verification must be enabled)." : "SMTP authentication failed. Verify SMTP_USER and SMTP_PASS in server environment variables.";
  }
  if (code === "ETIMEDOUT" || code === "ECONNECTION" || code === "ESOCKET") {
    return `Unable to reach SMTP server ${config.host}:${config.port}. Verify network connectivity, port, and TLS/SSL settings.`;
  }
  return `SMTP error${responseCode ? ` (${responseCode})` : ""}: ${redacted.slice(0, 260)}`;
}
function buildBrandedEmailHtml(params) {
  const detailsRows = params.rows.filter((r) => r.value.trim().length > 0).map(
    (r) => `
      <tr>
        <td style="padding:10px 14px;border-bottom:1px solid #DED3C4;color:#645C54;font-size:13px;font-weight:600;width:34%;vertical-align:top;">${escapeHtml(r.label)}</td>
        <td style="padding:10px 14px;border-bottom:1px solid #DED3C4;color:#282421;font-size:14px;vertical-align:top;">${escapeHtml(r.value)}</td>
      </tr>`
  ).join("");
  const itemsTable = params.items && params.items.length > 0 ? `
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
            ${params.items.map(
    (item) => `
              <tr>
                <td style="padding:10px 12px;font-size:14px;color:#282421;border-bottom:1px solid #EDE2D0;">${escapeHtml(item.productName)}</td>
                <td style="padding:10px 12px;font-size:13px;color:#645C54;border-bottom:1px solid #EDE2D0;">${escapeHtml(item.modelLabel || item.sku || "Standard family")}</td>
                <td align="right" style="padding:10px 12px;font-size:14px;font-weight:600;color:#282421;border-bottom:1px solid #EDE2D0;">${escapeHtml(item.quantity)}</td>
              </tr>`
  ).join("")}
          </tbody>
        </table>
      </div>` : "";
  const messageSection = params.messageBody ? `
      <div style="margin-top:24px;padding:16px 18px;background:#FFFDF8;border:1px solid #DED3C4;border-radius:8px;">
        <div style="font-size:12px;font-weight:600;color:#96744A;margin-bottom:6px;">${escapeHtml(params.messageLabel || "Additional Requirements")}</div>
        <div style="font-size:14px;line-height:1.6;color:#282421;white-space:pre-line;">${escapeHtml(params.messageBody)}</div>
      </div>` : "";
  const nextStepsSection = params.nextSteps ? `
      <div style="margin-top:24px;padding:14px 18px;background:#F3EBDE;border-left:3px solid #C5A36A;border-radius:4px;font-size:13px;line-height:1.6;color:#282421;">
        ${escapeHtml(params.nextSteps)}
      </div>` : "";
  return `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#FAF7F0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#282421;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;margin:0 auto;background:#FFFEFA;border:1px solid #DED3C4;border-radius:10px;overflow:hidden;">
    <tr>
      <td style="padding:26px 28px;background:#EDE2D0;border-bottom:2px solid #C5A36A;">
        <div style="font-family:Georgia,serif;font-size:22px;color:#282421;font-weight:600;">MRC International</div>
        <div style="font-size:12px;color:#645C54;margin-top:4px;">Suite 208, Ajman Freezone, Ajman \u2013 UAE</div>
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        ${params.eyebrow ? `<div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#96744A;margin-bottom:8px;">${escapeHtml(params.eyebrow)}</div>` : ""}
        <h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#282421;">${escapeHtml(params.heading)}</h2>
        <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#645C54;">${escapeHtml(params.intro)}</p>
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
      <td style="padding:18px 28px;background:#F3EBDE;border-top:1px solid #DED3C4;font-size:12px;color:#645C54;line-height:1.5;">
        This message was generated by the MRC International web platform. Quotation submissions do not create a payment obligation.
      </td>
    </tr>
  </table>
</body>
</html>`;
}
function resolveSenderEmail(settings, smtpConfig) {
  const envFrom = (process.env.EMAIL_FROM || "").trim();
  const configured = (settings.fromEmail || "").trim();
  if (smtpConfig?.isGmail && smtpConfig.user) {
    if (envFrom && !envFrom.includes("your-gmail-address@gmail.com")) {
      return envFrom;
    }
    return smtpConfig.user;
  }
  if (envFrom && (!configured || configured === "no-reply@mrcint.com")) {
    return envFrom;
  }
  return configured || envFrom || smtpConfig?.user || "no-reply@mrcint.com";
}
function formatFromHeader(settings, smtpConfig) {
  const sender = stripCrLf(resolveSenderEmail(settings, smtpConfig));
  if (sender.includes("<") && sender.includes(">")) {
    return sender;
  }
  const safeName = stripCrLf(settings.fromName || "");
  return safeName ? `${safeName} <${sender}>` : sender;
}
var DEFAULT_MAX_ATTEMPTS = 3;
var BASE_RETRY_DELAY_MS = 500;
function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function computeBackoffMs(attempt, baseMs) {
  const exp = baseMs * Math.pow(2, Math.max(0, attempt - 1));
  const jitter = Math.floor(Math.random() * Math.min(250, exp * 0.25));
  return exp + jitter;
}
async function dispatchEmail(params) {
  const resolution = resolveActiveProvider(params.settings.provider);
  if (resolution.provider === "none") {
    return {
      status: "QUEUED",
      providerUsed: resolution.providerUsed,
      errorMessage: resolution.reason,
      attemptsUsed: 1
    };
  }
  const maxAttempts = Math.min(Math.max(params.maxAttempts ?? DEFAULT_MAX_ATTEMPTS, 1), 3);
  const baseDelayMs = params.baseRetryDelayMs ?? BASE_RETRY_DELAY_MS;
  const sleep = params._sleep ?? defaultSleep;
  const safeSubject = stripCrLf(params.subject);
  const safeTo = params.to.map((addr) => stripCrLf(addr)).filter(Boolean);
  const safeCc = (params.cc || []).map((addr) => stripCrLf(addr)).filter(Boolean);
  const safeReplyTo = params.replyTo ? stripCrLf(params.replyTo) : void 0;
  const attachments = params.attachments && params.attachments.length > 0 ? params.attachments : void 0;
  if (safeTo.length === 0) {
    return {
      status: "FAILED",
      providerUsed: resolution.providerUsed,
      errorMessage: "No recipient email address configured for this notification.",
      attemptsUsed: 1
    };
  }
  if (resolution.provider === "resend") {
    const apiKey = (process.env.RESEND_API_KEY || "").trim();
    if (!apiKey) {
      return {
        status: "QUEUED",
        providerUsed: "resend",
        errorMessage: "RESEND_API_KEY is missing in server environment variables.",
        attemptsUsed: 1
      };
    }
    const fromHeader2 = formatFromHeader(params.settings);
    let lastError2 = "Unknown email dispatch error";
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            from: fromHeader2,
            to: safeTo,
            cc: safeCc.length > 0 ? safeCc : void 0,
            reply_to: safeReplyTo,
            subject: safeSubject,
            html: params.htmlBody,
            attachments: attachments ? attachments.map((a) => ({
              filename: stripCrLf(a.filename),
              content: a.content.toString("base64")
            })) : void 0
          })
        });
        if (!res.ok) {
          const errText = await res.text();
          let detail = errText.slice(0, 240);
          try {
            const parsed = JSON.parse(errText);
            if (parsed?.message) detail = parsed.message;
          } catch {
          }
          const hint = res.status === 401 ? " Verify RESEND_API_KEY in server environment variables." : res.status === 403 ? " Verify your sender domain/address in Resend or set EMAIL_FROM to a verified address." : "";
          lastError2 = `Resend HTTP ${res.status}: ${redactSecret(detail, apiKey)}${hint}`;
          const retryable = res.status === 429 || res.status >= 500;
          if (!retryable || attempt === maxAttempts) {
            return {
              status: "FAILED",
              providerUsed: "resend",
              errorMessage: lastError2,
              attemptsUsed: attempt
            };
          }
          await sleep(computeBackoffMs(attempt, baseDelayMs));
          continue;
        }
        let messageId;
        try {
          const data = await res.json();
          if (data?.id) messageId = String(data.id);
        } catch {
        }
        return {
          status: "SENT",
          providerUsed: "resend",
          providerMessageId: messageId,
          attemptsUsed: attempt
        };
      } catch (err) {
        lastError2 = redactSecret(
          err instanceof Error ? err.message : "Unknown email dispatch error",
          apiKey
        );
        if (attempt === maxAttempts) {
          return {
            status: "FAILED",
            providerUsed: "resend",
            errorMessage: lastError2,
            attemptsUsed: attempt
          };
        }
        await sleep(computeBackoffMs(attempt, baseDelayMs));
      }
    }
    return {
      status: "FAILED",
      providerUsed: "resend",
      errorMessage: lastError2,
      attemptsUsed: maxAttempts
    };
  }
  const smtpConfig = resolveSmtpConfig();
  if (!smtpConfig) {
    return {
      status: "QUEUED",
      providerUsed: "smtp",
      errorMessage: "SMTP_HOST is missing in server environment variables.",
      attemptsUsed: 1
    };
  }
  if (smtpConfig.user && !smtpConfig.pass) {
    return {
      status: "QUEUED",
      providerUsed: smtpConfig.isGmail ? "gmail-smtp" : "smtp",
      errorMessage: smtpConfig.isGmail ? "Gmail SMTP requires both SMTP_USER and SMTP_PASS (16-character Google App Password) in server environment variables." : "SMTP_USER is set, but SMTP_PASS is missing in server environment variables.",
      attemptsUsed: 1
    };
  }
  const fromHeader = formatFromHeader(params.settings, smtpConfig);
  const providerLabel = smtpConfig.isGmail ? "gmail-smtp" : "smtp";
  const createTransport = params._smtpTransportFactory ?? ((cfg) => nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    requireTLS: cfg.requireTLS,
    auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : void 0,
    connectionTimeout: 1e4,
    greetingTimeout: 1e4,
    socketTimeout: 15e3
  }));
  let lastError = "Unknown SMTP dispatch error";
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const transporter = createTransport(smtpConfig);
    try {
      const info = await transporter.sendMail({
        from: fromHeader,
        to: safeTo.join(", "),
        cc: safeCc.length > 0 ? safeCc.join(", ") : void 0,
        replyTo: safeReplyTo,
        subject: safeSubject,
        html: params.htmlBody,
        attachments: attachments ? attachments.map((a) => ({
          filename: stripCrLf(a.filename),
          content: a.content,
          contentType: a.contentType
        })) : void 0
      });
      return {
        status: "SENT",
        providerUsed: providerLabel,
        providerMessageId: info?.messageId ? String(info.messageId) : void 0,
        attemptsUsed: attempt
      };
    } catch (err) {
      lastError = formatSmtpError(err, smtpConfig);
      if (!isTransientEmailError(err) || attempt === maxAttempts) {
        return {
          status: "FAILED",
          providerUsed: providerLabel,
          errorMessage: lastError,
          attemptsUsed: attempt
        };
      }
      await sleep(computeBackoffMs(attempt, baseDelayMs));
    } finally {
      try {
        transporter.close?.();
      } catch {
      }
    }
  }
  return {
    status: "FAILED",
    providerUsed: providerLabel,
    errorMessage: lastError,
    attemptsUsed: maxAttempts
  };
}
function resolveActiveProvider(configured) {
  const hasResend = Boolean((process.env.RESEND_API_KEY || "").trim());
  const smtpConfig = resolveSmtpConfig();
  const hasSmtp = Boolean(smtpConfig);
  const envProvider = (process.env.EMAIL_PROVIDER || "").trim().toLowerCase();
  if (configured === "resend") {
    if (hasResend) return { provider: "resend", providerUsed: "resend" };
    return {
      provider: "none",
      providerUsed: "resend",
      reason: "Resend is selected in CMS settings, but RESEND_API_KEY is missing in server environment variables."
    };
  }
  if (configured === "smtp") {
    if (hasSmtp) return { provider: "smtp", providerUsed: smtpConfig.isGmail ? "gmail-smtp" : "smtp" };
    return {
      provider: "none",
      providerUsed: "smtp",
      reason: "SMTP is selected in CMS settings, but SMTP_HOST is missing in server environment variables."
    };
  }
  if (envProvider === "none") {
    return {
      provider: "none",
      providerUsed: "disabled",
      reason: 'EMAIL_PROVIDER is explicitly set to "none". Notification stored in outbox for manual review or later delivery.'
    };
  }
  if (envProvider === "smtp" && hasSmtp) {
    return { provider: "smtp", providerUsed: smtpConfig.isGmail ? "gmail-smtp" : "smtp" };
  }
  if (envProvider === "resend" && hasResend) {
    return { provider: "resend", providerUsed: "resend" };
  }
  if (hasSmtp && (smtpConfig.isGmail || !hasResend)) {
    return { provider: "smtp", providerUsed: smtpConfig.isGmail ? "gmail-smtp" : "smtp" };
  }
  if (hasResend) return { provider: "resend", providerUsed: "resend" };
  if (hasSmtp) return { provider: "smtp", providerUsed: "smtp" };
  return {
    provider: "none",
    providerUsed: "unconfigured",
    reason: "Email provider credentials are not configured in server environment variables. Notification stored in outbox for delivery once SMTP or Resend is configured."
  };
}
function resolveRuntimeEmailSettings(base, env = process.env) {
  const envDefaultTo = (env.EMAIL_DEFAULT_TO || "").trim();
  if (!envDefaultTo) return base;
  const recipients = envDefaultTo.split(",").map((s) => s.trim()).filter((s) => s.includes("@"));
  if (recipients.length === 0) return base;
  const resolveRuleTo = (current) => {
    const normalized = current.map((s) => s.trim()).filter(Boolean);
    if (normalized.length === 0) return recipients;
    const isSeedDefaultOnly = normalized.length === 1 && normalized[0].toLowerCase() === "info@mrcint.com";
    return isSeedDefaultOnly ? recipients : normalized;
  };
  return {
    ...base,
    routing: {
      GENERAL: { ...base.routing.GENERAL, to: resolveRuleTo(base.routing.GENERAL.to) },
      PRODUCT: { ...base.routing.PRODUCT, to: resolveRuleTo(base.routing.PRODUCT.to) },
      SERVICE: { ...base.routing.SERVICE, to: resolveRuleTo(base.routing.SERVICE.to) },
      QUOTATION: { ...base.routing.QUOTATION, to: resolveRuleTo(base.routing.QUOTATION.to) }
    }
  };
}
function buildQuotationEmailLog(quotation, settings) {
  const rule = settings.routing.QUOTATION;
  const companyOrName = quotation.companyName?.trim() || quotation.fullName;
  const subject = renderTemplate(rule.subjectTemplate, {
    referenceNumber: quotation.referenceNumber,
    companyOrName
  });
  const htmlBody = buildBrandedEmailHtml({
    eyebrow: "Internal RFQ Alert",
    heading: "New Quotation Request",
    referenceNumber: quotation.referenceNumber,
    submittedAt: new Date(quotation.createdAt).toUTCString(),
    intro: "A new multi-product quotation request has been submitted through the MRC International website.",
    rows: [
      { label: "Full Name", value: quotation.fullName },
      { label: "Company", value: quotation.companyName || "" },
      { label: "Email Address", value: quotation.email },
      { label: "Phone Number", value: quotation.phone || "" },
      { label: "Country", value: quotation.country || "" },
      {
        label: "Attachments",
        value: quotation.attachments?.length ? quotation.attachments.map((a) => a.fileName).join(", ") : ""
      }
    ],
    items: quotation.items.map((item) => ({
      productName: item.productName,
      modelLabel: item.modelLabel || item.modelNumber,
      sku: item.sku,
      quantity: item.quantity
    })),
    messageLabel: "Additional Requirements",
    messageBody: quotation.additionalRequirements,
    nextSteps: `Reply directly to this email to respond to ${quotation.fullName} (${quotation.email}).`
  });
  return {
    relatedType: "QUOTATION",
    relatedId: quotation.id,
    referenceNumber: quotation.referenceNumber,
    recipientRole: "INTERNAL",
    dedupeKey: buildEmailDedupeKey("QUOTATION", quotation.id, "INTERNAL"),
    to: rule.to.length > 0 ? rule.to : [process.env.EMAIL_DEFAULT_TO || "info@mrcint.com"],
    cc: rule.cc || [],
    replyTo: quotation.email,
    subject,
    htmlBody
  };
}
function buildQuotationAcknowledgementEmailLog(quotation, settings) {
  const rule = settings.routing.QUOTATION;
  if (!rule.sendAcknowledgement) return null;
  const companyOrName = quotation.companyName?.trim() || quotation.fullName;
  const subject = renderTemplate(
    rule.acknowledgementSubject || "Quotation Request Received | {{referenceNumber}}",
    {
      referenceNumber: quotation.referenceNumber,
      companyOrName
    }
  );
  const replyTo = rule.to[0] || process.env.EMAIL_DEFAULT_TO || "info@mrcint.com";
  const htmlBody = buildBrandedEmailHtml({
    eyebrow: "Thank You",
    heading: "We Received Your Quotation Request",
    referenceNumber: quotation.referenceNumber,
    submittedAt: new Date(quotation.createdAt).toUTCString(),
    intro: `Dear ${quotation.fullName}, thank you for contacting MRC International. Your Request for Quotation has been successfully recorded and our team will contact you shortly.`,
    rows: [
      { label: "Submitted By", value: quotation.fullName },
      { label: "Company", value: quotation.companyName || "" },
      { label: "Phone Number", value: quotation.phone || "" },
      { label: "Country", value: quotation.country || "" },
      {
        label: "Attachments",
        value: quotation.attachments?.length ? quotation.attachments.map((a) => a.fileName).join(", ") : ""
      }
    ],
    items: quotation.items.map((item) => ({
      productName: item.productName,
      modelLabel: item.modelLabel || item.modelNumber,
      sku: item.sku,
      quantity: item.quantity
    })),
    messageLabel: "Your Additional Requirements",
    messageBody: quotation.additionalRequirements,
    nextSteps: `Please quote reference ${quotation.referenceNumber} if you need to follow up. Our commercial team in Ajman, UAE will review your requirements and contact you shortly.`
  });
  return {
    relatedType: "QUOTATION",
    relatedId: quotation.id,
    referenceNumber: quotation.referenceNumber,
    recipientRole: "CUSTOMER",
    dedupeKey: buildEmailDedupeKey("QUOTATION", quotation.id, "CUSTOMER"),
    to: [quotation.email],
    cc: [],
    replyTo,
    subject,
    htmlBody
  };
}
function buildEnquiryEmailLog(enquiry, settings) {
  const ruleKey = enquiry.enquiryType === "PRODUCT" ? "PRODUCT" : enquiry.enquiryType === "SERVICE" ? "SERVICE" : enquiry.enquiryType === "QUOTATION" ? "QUOTATION" : "GENERAL";
  const rule = settings.routing[ruleKey];
  const companyOrName = enquiry.companyName?.trim() || enquiry.fullName;
  const subject = renderTemplate(rule.subjectTemplate, {
    referenceNumber: enquiry.referenceNumber,
    companyOrName,
    productName: enquiry.productName || "Product",
    serviceName: enquiry.serviceName || "Service"
  });
  const htmlBody = buildBrandedEmailHtml({
    eyebrow: "Internal Enquiry Alert",
    heading: `${enquiry.enquiryType === "PRODUCT" ? "Product" : enquiry.enquiryType === "SERVICE" ? "Service" : "Customer"} Enquiry`,
    referenceNumber: enquiry.referenceNumber,
    submittedAt: new Date(enquiry.createdAt).toUTCString(),
    intro: "A new enquiry was submitted via the MRC International website.",
    rows: [
      { label: "Full Name", value: enquiry.fullName },
      { label: "Company", value: enquiry.companyName || "" },
      { label: "Email Address", value: enquiry.email },
      { label: "Phone Number", value: enquiry.phone || "" },
      { label: "Country", value: enquiry.country || "" },
      { label: "Enquiry Type", value: enquiry.enquiryType },
      { label: "Product Category", value: enquiry.categoryName || "" },
      { label: "Selected Product", value: enquiry.productName || "" },
      { label: "Selected Service", value: enquiry.serviceName || "" },
      { label: "Search Term", value: enquiry.searchTerm || "" },
      {
        label: "Attachments",
        value: enquiry.attachments?.length ? enquiry.attachments.map((a) => a.fileName).join(", ") : ""
      }
    ],
    messageLabel: "Message",
    messageBody: enquiry.message,
    nextSteps: `Reply directly to this email to respond to ${enquiry.fullName} (${enquiry.email}).`
  });
  return {
    relatedType: "ENQUIRY",
    relatedId: enquiry.id,
    referenceNumber: enquiry.referenceNumber,
    recipientRole: "INTERNAL",
    dedupeKey: buildEmailDedupeKey("ENQUIRY", enquiry.id, "INTERNAL"),
    to: rule.to.length > 0 ? rule.to : [process.env.EMAIL_DEFAULT_TO || "info@mrcint.com"],
    cc: rule.cc || [],
    replyTo: enquiry.email,
    subject,
    htmlBody
  };
}
function buildEnquiryAcknowledgementEmailLog(enquiry, settings) {
  const ruleKey = enquiry.enquiryType === "PRODUCT" ? "PRODUCT" : enquiry.enquiryType === "SERVICE" ? "SERVICE" : enquiry.enquiryType === "QUOTATION" ? "QUOTATION" : "GENERAL";
  const rule = settings.routing[ruleKey];
  if (!rule.sendAcknowledgement) return null;
  const companyOrName = enquiry.companyName?.trim() || enquiry.fullName;
  const subject = renderTemplate(
    rule.acknowledgementSubject || "We Received Your Enquiry | {{referenceNumber}}",
    {
      referenceNumber: enquiry.referenceNumber,
      companyOrName,
      productName: enquiry.productName || "Product",
      serviceName: enquiry.serviceName || "Service"
    }
  );
  const replyTo = rule.to[0] || process.env.EMAIL_DEFAULT_TO || "info@mrcint.com";
  const htmlBody = buildBrandedEmailHtml({
    eyebrow: "Thank You",
    heading: "We Received Your Enquiry",
    referenceNumber: enquiry.referenceNumber,
    submittedAt: new Date(enquiry.createdAt).toUTCString(),
    intro: `Dear ${enquiry.fullName}, thank you for contacting MRC International. Your enquiry has been safely recorded and our team will contact you shortly.`,
    rows: [
      { label: "Submitted By", value: enquiry.fullName },
      { label: "Enquiry Type", value: enquiry.enquiryType },
      { label: "Company", value: enquiry.companyName || "" },
      { label: "Phone Number", value: enquiry.phone || "" },
      { label: "Country", value: enquiry.country || "" },
      { label: "Product Category", value: enquiry.categoryName || "" },
      { label: "Selected Product", value: enquiry.productName || "" },
      { label: "Selected Service", value: enquiry.serviceName || "" },
      {
        label: "Attachments",
        value: enquiry.attachments?.length ? enquiry.attachments.map((a) => a.fileName).join(", ") : ""
      }
    ],
    messageLabel: "Your Message",
    messageBody: enquiry.message,
    nextSteps: `Please quote reference ${enquiry.referenceNumber} if you need to follow up. Our team in Ajman, United Arab Emirates will get back to you shortly.`
  });
  return {
    relatedType: "ENQUIRY",
    relatedId: enquiry.id,
    referenceNumber: enquiry.referenceNumber,
    recipientRole: "CUSTOMER",
    dedupeKey: buildEmailDedupeKey("ENQUIRY", enquiry.id, "CUSTOMER"),
    to: [enquiry.email],
    cc: [],
    replyTo,
    subject,
    htmlBody
  };
}

// server/neonDb.ts
import { neonConfig, Pool } from "@neondatabase/serverless";
import ws from "ws";
neonConfig.webSocketConstructor = ws;
var VALID_PG_PROTOCOLS = /* @__PURE__ */ new Set(["postgres:", "postgresql:"]);
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var poolInstance = null;
var poolConnectionUrl = null;
var schemaEnsuredForUrl = null;
var schemaEnsurePromise = null;
function sanitizeErrorMessage(err) {
  const raw = err instanceof Error ? err.message : String(err ?? "Unknown database error");
  return raw.replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, "postgresql://[redacted]");
}
function logDbError(context, err) {
  const code = typeof err === "object" && err !== null && "code" in err ? String(err.code || "") : "";
  console.error(`[neon-db] ${context}${code ? ` (code=${code})` : ""}: ${sanitizeErrorMessage(err)}`);
}
function isUniqueViolation(err) {
  return typeof err === "object" && err !== null && "code" in err && err.code === "23505";
}
function isUuid(value) {
  return typeof value === "string" && UUID_RE.test(value);
}
function toIsoString(val) {
  if (!val) return (/* @__PURE__ */ new Date()).toISOString();
  if (val instanceof Date) return val.toISOString();
  return String(val);
}
function toOptionalIsoString(val) {
  if (!val) return void 0;
  return toIsoString(val);
}
function toOptionalString(val) {
  if (val === null || val === void 0) return void 0;
  const s = String(val);
  return s.length > 0 ? s : void 0;
}
function parseJsonArray(val) {
  if (Array.isArray(val)) return val;
  if (typeof val === "string" && val.trim().length > 0) {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}
function getDatabaseUrl() {
  const raw = (process.env.DATABASE_URL || "").trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (!VALID_PG_PROTOCOLS.has(parsed.protocol)) {
      return null;
    }
    return raw;
  } catch {
    return null;
  }
}
function isNeonConfigured() {
  return getDatabaseUrl() !== null;
}
function getNeonPool() {
  const url = getDatabaseUrl();
  if (!url) {
    throw new Error("Neon PostgreSQL DATABASE_URL is not configured or invalid.");
  }
  if (!poolInstance || poolConnectionUrl !== url) {
    if (poolInstance) {
      void poolInstance.end().catch(() => {
      });
    }
    poolInstance = new Pool({
      connectionString: url,
      max: 10,
      idleTimeoutMillis: 3e4,
      connectionTimeoutMillis: 1e4
    });
    poolConnectionUrl = url;
    schemaEnsuredForUrl = null;
    schemaEnsurePromise = null;
  }
  return poolInstance;
}
async function withTransaction(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
    }
    throw err;
  } finally {
    client.release();
  }
}
var BOOTSTRAP_SCHEMA_STATEMENTS = [
  `CREATE EXTENSION IF NOT EXISTS pgcrypto`,
  `CREATE TABLE IF NOT EXISTS customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(180) UNIQUE NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    company_name VARCHAR(160),
    phone VARCHAR(50),
    country VARCHAR(100),
    enquiry_count INT NOT NULL DEFAULT 0,
    quotation_count INT NOT NULL DEFAULT 0,
    last_submission_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email)`,
  `CREATE INDEX IF NOT EXISTS idx_customers_last_submission ON customers(last_submission_at DESC)`,
  `CREATE TABLE IF NOT EXISTS submission_counters (
    year INT PRIMARY KEY,
    rfq_counter INT NOT NULL DEFAULT 0,
    enquiry_counter INT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS enquiries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference_number VARCHAR(32) UNIQUE NOT NULL,
    customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
    enquiry_type VARCHAR(24) NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    company_name VARCHAR(160),
    email VARCHAR(180) NOT NULL,
    phone VARCHAR(50),
    country VARCHAR(100),
    category_id UUID,
    category_name_snapshot VARCHAR(120),
    product_id UUID,
    product_name_snapshot VARCHAR(180),
    service_id UUID,
    service_name_snapshot VARCHAR(180),
    search_term VARCHAR(120),
    message TEXT,
    attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
    status VARCHAR(24) NOT NULL DEFAULT 'NEW',
    assigned_user_id UUID,
    follow_up_date DATE,
    email_status VARCHAR(16) NOT NULL DEFAULT 'QUEUED',
    ack_email_status VARCHAR(16) NOT NULL DEFAULT 'QUEUED',
    idempotency_key VARCHAR(120) UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES customers(id) ON DELETE SET NULL`,
  `ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS category_name_snapshot VARCHAR(120)`,
  `ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS product_name_snapshot VARCHAR(180)`,
  `ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS service_name_snapshot VARCHAR(180)`,
  `ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb`,
  `ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS ack_email_status VARCHAR(16) NOT NULL DEFAULT 'QUEUED'`,
  `CREATE INDEX IF NOT EXISTS idx_enquiries_created_at ON enquiries(created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_enquiries_status ON enquiries(status)`,
  `CREATE INDEX IF NOT EXISTS idx_enquiries_email ON enquiries(email)`,
  `CREATE TABLE IF NOT EXISTS quotation_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference_number VARCHAR(32) UNIQUE NOT NULL,
    customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
    full_name VARCHAR(120) NOT NULL,
    company_name VARCHAR(160),
    email VARCHAR(180) NOT NULL,
    phone VARCHAR(50),
    country VARCHAR(100),
    additional_requirements TEXT,
    attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
    status VARCHAR(24) NOT NULL DEFAULT 'NEW',
    assigned_user_id UUID,
    follow_up_date DATE,
    email_status VARCHAR(16) NOT NULL DEFAULT 'QUEUED',
    ack_email_status VARCHAR(16) NOT NULL DEFAULT 'QUEUED',
    idempotency_key VARCHAR(120) UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `ALTER TABLE quotation_requests ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES customers(id) ON DELETE SET NULL`,
  `ALTER TABLE quotation_requests ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb`,
  `ALTER TABLE quotation_requests ADD COLUMN IF NOT EXISTS ack_email_status VARCHAR(16) NOT NULL DEFAULT 'QUEUED'`,
  `CREATE INDEX IF NOT EXISTS idx_quotations_created_at ON quotation_requests(created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_quotations_status ON quotation_requests(status)`,
  `CREATE INDEX IF NOT EXISTS idx_quotations_email ON quotation_requests(email)`,
  `CREATE TABLE IF NOT EXISTS quotation_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quotation_id UUID NOT NULL REFERENCES quotation_requests(id) ON DELETE CASCADE,
    product_id UUID,
    product_slug_snapshot VARCHAR(160),
    variant_id VARCHAR(80),
    product_name_snapshot VARCHAR(180) NOT NULL,
    category_name_snapshot VARCHAR(120) NOT NULL,
    model_label_snapshot VARCHAR(120),
    model_number_snapshot VARCHAR(120),
    sku_snapshot VARCHAR(120),
    quantity INT NOT NULL CHECK (quantity >= 1)
  )`,
  `ALTER TABLE quotation_items ADD COLUMN IF NOT EXISTS product_slug_snapshot VARCHAR(160)`,
  `ALTER TABLE quotation_items ADD COLUMN IF NOT EXISTS variant_id VARCHAR(80)`,
  `CREATE INDEX IF NOT EXISTS idx_quotation_items_quotation ON quotation_items(quotation_id)`,
  `CREATE TABLE IF NOT EXISTS internal_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type VARCHAR(20) NOT NULL,
    entity_id UUID NOT NULL,
    author_name VARCHAR(120) NOT NULL,
    note_text TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_internal_notes_entity ON internal_notes(entity_type, entity_id)`,
  `CREATE TABLE IF NOT EXISTS status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type VARCHAR(20) NOT NULL,
    entity_id UUID NOT NULL,
    from_status VARCHAR(24) NOT NULL,
    to_status VARCHAR(24) NOT NULL,
    changed_by VARCHAR(120) NOT NULL,
    note TEXT,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `ALTER TABLE status_history ADD COLUMN IF NOT EXISTS note TEXT`,
  `CREATE INDEX IF NOT EXISTS idx_status_history_entity ON status_history(entity_type, entity_id)`,
  `CREATE TABLE IF NOT EXISTS email_delivery_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    related_type VARCHAR(20) NOT NULL,
    related_id VARCHAR(64) NOT NULL,
    reference_number VARCHAR(32) NOT NULL,
    recipient_role VARCHAR(16) NOT NULL DEFAULT 'INTERNAL',
    dedupe_key VARCHAR(180) UNIQUE,
    recipients TEXT[] NOT NULL,
    cc TEXT[] NOT NULL DEFAULT '{}',
    reply_to VARCHAR(180),
    subject TEXT NOT NULL,
    html_body TEXT NOT NULL,
    status VARCHAR(16) NOT NULL,
    provider_used VARCHAR(32),
    provider_message_id VARCHAR(200),
    error_message TEXT,
    attempts INT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    sent_at TIMESTAMPTZ
  )`,
  `ALTER TABLE email_delivery_logs ADD COLUMN IF NOT EXISTS recipient_role VARCHAR(16) NOT NULL DEFAULT 'INTERNAL'`,
  `ALTER TABLE email_delivery_logs ADD COLUMN IF NOT EXISTS dedupe_key VARCHAR(180)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_email_logs_dedupe_key ON email_delivery_logs(dedupe_key) WHERE dedupe_key IS NOT NULL`,
  `ALTER TABLE email_delivery_logs ADD COLUMN IF NOT EXISTS provider_message_id VARCHAR(200)`,
  `ALTER TABLE email_delivery_logs ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ`,
  `CREATE INDEX IF NOT EXISTS idx_email_logs_created_at ON email_delivery_logs(created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_email_logs_status ON email_delivery_logs(status)`,
  `CREATE INDEX IF NOT EXISTS idx_email_logs_reference ON email_delivery_logs(reference_number)`
];
async function ensureSubmissionsSchema(poolOverride) {
  if (poolOverride) {
    for (const stmt of BOOTSTRAP_SCHEMA_STATEMENTS) {
      await poolOverride.query(stmt);
    }
    return;
  }
  const url = getDatabaseUrl();
  if (!url) return;
  if (schemaEnsuredForUrl === url) return;
  if (schemaEnsurePromise) return schemaEnsurePromise;
  const pool = getNeonPool();
  schemaEnsurePromise = (async () => {
    try {
      for (const stmt of BOOTSTRAP_SCHEMA_STATEMENTS) {
        await pool.query(stmt);
      }
      schemaEnsuredForUrl = url;
    } catch (err) {
      logDbError("ensureSubmissionsSchema failed", err);
      throw new Error("Unable to initialize database schema.", { cause: err });
    } finally {
      schemaEnsurePromise = null;
    }
  })();
  return schemaEnsurePromise;
}
async function resolvePool(poolOverride) {
  if (poolOverride) return poolOverride;
  await ensureSubmissionsSchema();
  return getNeonPool();
}
async function nextReferenceNumber(client, kind) {
  const year = (/* @__PURE__ */ new Date()).getFullYear();
  const column = kind === "RFQ" ? "rfq_counter" : "enquiry_counter";
  const res = await client.query(
    kind === "RFQ" ? `INSERT INTO submission_counters (year, rfq_counter, enquiry_counter, updated_at)
         VALUES ($1, 1, 0, NOW())
         ON CONFLICT (year) DO UPDATE
           SET rfq_counter = submission_counters.rfq_counter + 1,
               updated_at = NOW()
         RETURNING rfq_counter AS counter` : `INSERT INTO submission_counters (year, rfq_counter, enquiry_counter, updated_at)
         VALUES ($1, 0, 1, NOW())
         ON CONFLICT (year) DO UPDATE
           SET enquiry_counter = submission_counters.enquiry_counter + 1,
               updated_at = NOW()
         RETURNING enquiry_counter AS counter`,
    [year]
  );
  const seq = String(Number(res.rows[0]?.counter ?? 1)).padStart(6, "0");
  const label = kind === "RFQ" ? "MRC-RFQ" : "MRC-ENQ";
  void column;
  return `${label}-${year}-${seq}`;
}
async function upsertCustomer(client, params) {
  const emailNormalized = params.email.trim().toLowerCase();
  const incEnq = params.kind === "ENQUIRY" ? 1 : 0;
  const incRfq = params.kind === "RFQ" ? 1 : 0;
  const res = await client.query(
    `INSERT INTO customers (
       email, full_name, company_name, phone, country,
       enquiry_count, quotation_count, last_submission_at, created_at, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW(), NOW())
     ON CONFLICT (email) DO UPDATE SET
       full_name = EXCLUDED.full_name,
       company_name = COALESCE(NULLIF(EXCLUDED.company_name, ''), customers.company_name),
       phone = COALESCE(NULLIF(EXCLUDED.phone, ''), customers.phone),
       country = COALESCE(NULLIF(EXCLUDED.country, ''), customers.country),
       enquiry_count = customers.enquiry_count + EXCLUDED.enquiry_count,
       quotation_count = customers.quotation_count + EXCLUDED.quotation_count,
       last_submission_at = NOW(),
       updated_at = NOW()
     RETURNING id`,
    [
      emailNormalized,
      params.fullName.trim(),
      params.companyName?.trim() || null,
      params.phone?.trim() || null,
      params.country?.trim() || null,
      incEnq,
      incRfq
    ]
  );
  return String(res.rows[0].id);
}
function mapNoteRow(row) {
  return {
    id: String(row.id),
    authorName: String(row.author_name),
    text: String(row.note_text),
    createdAt: toIsoString(row.created_at)
  };
}
function mapHistoryRow(row) {
  return {
    id: String(row.id),
    fromStatus: String(row.from_status),
    toStatus: String(row.to_status),
    changedBy: String(row.changed_by),
    note: toOptionalString(row.note),
    changedAt: toIsoString(row.changed_at)
  };
}
function mapEmailLogRow(row) {
  const recipients = Array.isArray(row.recipients) ? row.recipients.map(String) : [];
  const cc = Array.isArray(row.cc) ? row.cc.map(String) : [];
  return {
    id: String(row.id),
    relatedType: String(row.related_type),
    relatedId: String(row.related_id),
    referenceNumber: String(row.reference_number),
    recipientRole: toOptionalString(row.recipient_role) || "INTERNAL",
    dedupeKey: toOptionalString(row.dedupe_key),
    to: recipients,
    cc,
    replyTo: toOptionalString(row.reply_to),
    subject: String(row.subject),
    htmlBody: String(row.html_body),
    status: String(row.status),
    providerUsed: String(row.provider_used || "unconfigured"),
    providerMessageId: toOptionalString(row.provider_message_id),
    errorMessage: toOptionalString(row.error_message),
    attempts: Number(row.attempts ?? 1),
    createdAt: toIsoString(row.created_at),
    lastAttemptAt: toIsoString(row.last_attempt_at),
    sentAt: toOptionalIsoString(row.sent_at)
  };
}
async function hydrateQuotation(client, row) {
  const id = String(row.id);
  const [itemsRes, notesRes, historyRes] = await Promise.all([
    client.query(
      `SELECT * FROM quotation_items WHERE quotation_id = $1 ORDER BY id ASC`,
      [id]
    ),
    client.query(
      `SELECT * FROM internal_notes WHERE entity_type = 'QUOTATION' AND entity_id = $1 ORDER BY created_at DESC`,
      [id]
    ),
    client.query(
      `SELECT * FROM status_history WHERE entity_type = 'QUOTATION' AND entity_id = $1 ORDER BY changed_at DESC`,
      [id]
    )
  ]);
  const attachments = parseJsonArray(row.attachments);
  const items = itemsRes.rows.map((ir) => ({
    id: String(ir.id),
    productId: String(ir.product_id || ""),
    productSlug: String(ir.product_slug_snapshot || ""),
    productName: String(ir.product_name_snapshot),
    categoryName: String(ir.category_name_snapshot),
    variantId: toOptionalString(ir.variant_id),
    modelLabel: toOptionalString(ir.model_label_snapshot),
    modelNumber: toOptionalString(ir.model_number_snapshot),
    sku: toOptionalString(ir.sku_snapshot),
    quantity: Number(ir.quantity)
  }));
  return {
    id,
    referenceNumber: String(row.reference_number),
    customerId: toOptionalString(row.customer_id),
    fullName: String(row.full_name),
    companyName: toOptionalString(row.company_name),
    email: String(row.email),
    phone: toOptionalString(row.phone),
    country: toOptionalString(row.country),
    additionalRequirements: toOptionalString(row.additional_requirements),
    attachments: attachments.length > 0 ? attachments : void 0,
    items,
    status: String(row.status),
    assignedUserId: toOptionalString(row.assigned_user_id),
    followUpDate: toOptionalString(row.follow_up_date),
    internalNotes: notesRes.rows.map(mapNoteRow),
    statusHistory: historyRes.rows.map(mapHistoryRow),
    emailStatus: String(row.email_status),
    ackEmailStatus: toOptionalString(row.ack_email_status),
    idempotencyKey: toOptionalString(row.idempotency_key),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at)
  };
}
async function hydrateEnquiry(client, row) {
  const id = String(row.id);
  const [notesRes, historyRes] = await Promise.all([
    client.query(
      `SELECT * FROM internal_notes WHERE entity_type = 'ENQUIRY' AND entity_id = $1 ORDER BY created_at DESC`,
      [id]
    ),
    client.query(
      `SELECT * FROM status_history WHERE entity_type = 'ENQUIRY' AND entity_id = $1 ORDER BY changed_at DESC`,
      [id]
    )
  ]);
  const attachments = parseJsonArray(row.attachments);
  return {
    id,
    referenceNumber: String(row.reference_number),
    customerId: toOptionalString(row.customer_id),
    enquiryType: String(row.enquiry_type),
    fullName: String(row.full_name),
    companyName: toOptionalString(row.company_name),
    email: String(row.email),
    phone: toOptionalString(row.phone),
    country: toOptionalString(row.country),
    categoryId: toOptionalString(row.category_id),
    categoryName: toOptionalString(row.category_name_snapshot),
    productId: toOptionalString(row.product_id),
    productName: toOptionalString(row.product_name_snapshot),
    serviceId: toOptionalString(row.service_id),
    serviceName: toOptionalString(row.service_name_snapshot),
    searchTerm: toOptionalString(row.search_term),
    message: String(row.message || ""),
    attachments: attachments.length > 0 ? attachments : void 0,
    status: String(row.status),
    assignedUserId: toOptionalString(row.assigned_user_id),
    followUpDate: toOptionalString(row.follow_up_date),
    internalNotes: notesRes.rows.map(mapNoteRow),
    statusHistory: historyRes.rows.map(mapHistoryRow),
    emailStatus: String(row.email_status),
    ackEmailStatus: toOptionalString(row.ack_email_status),
    idempotencyKey: toOptionalString(row.idempotency_key),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at)
  };
}
async function findQuotationByIdempotencyKey(idempotencyKey, poolOverride) {
  try {
    const pool = await resolvePool(poolOverride);
    const res = await pool.query(
      `SELECT * FROM quotation_requests WHERE idempotency_key = $1 LIMIT 1`,
      [idempotencyKey]
    );
    if (!res.rows[0]) return null;
    return await hydrateQuotation(pool, res.rows[0]);
  } catch (err) {
    logDbError("findQuotationByIdempotencyKey failed", err);
    throw new Error("Unable to verify quotation submission.", { cause: err });
  }
}
async function findEnquiryByIdempotencyKey(idempotencyKey, poolOverride) {
  try {
    const pool = await resolvePool(poolOverride);
    const res = await pool.query(
      `SELECT * FROM enquiries WHERE idempotency_key = $1 LIMIT 1`,
      [idempotencyKey]
    );
    if (!res.rows[0]) return null;
    return await hydrateEnquiry(pool, res.rows[0]);
  } catch (err) {
    logDbError("findEnquiryByIdempotencyKey failed", err);
    throw new Error("Unable to verify enquiry submission.", { cause: err });
  }
}
async function createQuotationInNeon(input, poolOverride) {
  const pool = await resolvePool(poolOverride);
  try {
    return await withTransaction(pool, async (client) => {
      if (input.idempotencyKey) {
        const existing = await client.query(
          `SELECT * FROM quotation_requests WHERE idempotency_key = $1 LIMIT 1`,
          [input.idempotencyKey]
        );
        if (existing.rows[0]) {
          return { quotation: await hydrateQuotation(client, existing.rows[0]), duplicate: true };
        }
      }
      const customerId = await upsertCustomer(client, {
        email: input.email,
        fullName: input.fullName,
        companyName: input.companyName,
        phone: input.phone,
        country: input.country,
        kind: "RFQ"
      });
      const referenceNumber = await nextReferenceNumber(client, "RFQ");
      const insertRes = await client.query(
        `INSERT INTO quotation_requests (
           reference_number, customer_id, full_name, company_name, email, phone, country,
           additional_requirements, attachments, status, email_status, ack_email_status,
           idempotency_key, created_at, updated_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,'NEW','QUEUED','QUEUED',$10,NOW(),NOW())
         RETURNING *`,
        [
          referenceNumber,
          customerId,
          input.fullName.trim(),
          input.companyName?.trim() || null,
          input.email.trim().toLowerCase(),
          input.phone?.trim() || null,
          input.country?.trim() || null,
          input.additionalRequirements?.trim() || null,
          JSON.stringify(input.attachments || []),
          input.idempotencyKey || null
        ]
      );
      const qRow = insertRes.rows[0];
      const quotationId = String(qRow.id);
      for (const item of input.items) {
        await client.query(
          `INSERT INTO quotation_items (
             quotation_id, product_id, product_slug_snapshot, variant_id,
             product_name_snapshot, category_name_snapshot, model_label_snapshot,
             model_number_snapshot, sku_snapshot, quantity
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [
            quotationId,
            isUuid(item.productId) ? item.productId : null,
            item.productSlug || null,
            item.variantId || null,
            item.productName,
            item.categoryName,
            item.modelLabel || null,
            item.modelNumber || null,
            item.sku || null,
            item.quantity
          ]
        );
      }
      await client.query(
        `INSERT INTO status_history (entity_type, entity_id, from_status, to_status, changed_by, note, changed_at)
         VALUES ('QUOTATION', $1, 'NONE', 'NEW', 'Customer Portal', 'Quotation request submitted online.', NOW())`,
        [quotationId]
      );
      return { quotation: await hydrateQuotation(client, qRow), duplicate: false };
    });
  } catch (err) {
    if (input.idempotencyKey && isUniqueViolation(err)) {
      const existing = await findQuotationByIdempotencyKey(input.idempotencyKey, poolOverride);
      if (existing) return { quotation: existing, duplicate: true };
    }
    logDbError("createQuotationInNeon failed", err);
    throw new Error("Unable to save quotation request to the database.", { cause: err });
  }
}
async function createEnquiryInNeon(input, poolOverride) {
  const pool = await resolvePool(poolOverride);
  try {
    return await withTransaction(pool, async (client) => {
      if (input.idempotencyKey) {
        const existing = await client.query(
          `SELECT * FROM enquiries WHERE idempotency_key = $1 LIMIT 1`,
          [input.idempotencyKey]
        );
        if (existing.rows[0]) {
          return { enquiry: await hydrateEnquiry(client, existing.rows[0]), duplicate: true };
        }
      }
      const customerId = await upsertCustomer(client, {
        email: input.email,
        fullName: input.fullName,
        companyName: input.companyName,
        phone: input.phone,
        country: input.country,
        kind: "ENQUIRY"
      });
      const referenceNumber = await nextReferenceNumber(client, "ENQUIRY");
      const insertRes = await client.query(
        `INSERT INTO enquiries (
           reference_number, customer_id, enquiry_type, full_name, company_name, email, phone, country,
           category_id, category_name_snapshot, product_id, product_name_snapshot,
           service_id, service_name_snapshot, search_term, message, attachments,
           status, email_status, ack_email_status, idempotency_key, created_at, updated_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,'NEW','QUEUED','QUEUED',$18,NOW(),NOW())
         RETURNING *`,
        [
          referenceNumber,
          customerId,
          input.enquiryType,
          input.fullName.trim(),
          input.companyName?.trim() || null,
          input.email.trim().toLowerCase(),
          input.phone?.trim() || null,
          input.country?.trim() || null,
          isUuid(input.categoryId) ? input.categoryId : null,
          input.categoryName || null,
          isUuid(input.productId) ? input.productId : null,
          input.productName || null,
          isUuid(input.serviceId) ? input.serviceId : null,
          input.serviceName || null,
          input.searchTerm || null,
          input.message,
          JSON.stringify(input.attachments || []),
          input.idempotencyKey || null
        ]
      );
      const eRow = insertRes.rows[0];
      const enquiryId = String(eRow.id);
      await client.query(
        `INSERT INTO status_history (entity_type, entity_id, from_status, to_status, changed_by, note, changed_at)
         VALUES ('ENQUIRY', $1, 'NONE', 'NEW', 'Customer Portal', 'Enquiry submitted online.', NOW())`,
        [enquiryId]
      );
      return { enquiry: await hydrateEnquiry(client, eRow), duplicate: false };
    });
  } catch (err) {
    if (input.idempotencyKey && isUniqueViolation(err)) {
      const existing = await findEnquiryByIdempotencyKey(input.idempotencyKey, poolOverride);
      if (existing) return { enquiry: existing, duplicate: true };
    }
    logDbError("createEnquiryInNeon failed", err);
    throw new Error("Unable to save enquiry to the database.", { cause: err });
  }
}
async function reserveEmailLogInNeon(log, poolOverride) {
  const pool = await resolvePool(poolOverride);
  try {
    const res = await pool.query(
      `INSERT INTO email_delivery_logs (
         related_type, related_id, reference_number, recipient_role, dedupe_key,
         recipients, cc, reply_to, subject, html_body, status, provider_used,
         attempts, created_at, last_attempt_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'QUEUED','pending',0,NOW(),NOW())
       ON CONFLICT (dedupe_key) DO NOTHING
       RETURNING *`,
      [
        log.relatedType,
        log.relatedId,
        log.referenceNumber,
        log.recipientRole || "INTERNAL",
        log.dedupeKey || null,
        log.to,
        log.cc || [],
        log.replyTo || null,
        log.subject,
        log.htmlBody
      ]
    );
    if (res.rows[0]) {
      return { reserved: true, log: mapEmailLogRow(res.rows[0]) };
    }
    if (log.dedupeKey) {
      const existing = await pool.query(
        `SELECT * FROM email_delivery_logs WHERE dedupe_key = $1 LIMIT 1`,
        [log.dedupeKey]
      );
      if (existing.rows[0]) {
        return { reserved: false, log: mapEmailLogRow(existing.rows[0]) };
      }
    }
    return { reserved: false, log: null };
  } catch (err) {
    logDbError("reserveEmailLogInNeon failed", err);
    throw new Error("Unable to record email notification log.", { cause: err });
  }
}
async function updateEmailLogResultInNeon(params, poolOverride) {
  const pool = await resolvePool(poolOverride);
  try {
    return await withTransaction(pool, async (client) => {
      const res = await client.query(
        `UPDATE email_delivery_logs
         SET status = $2,
             provider_used = $3,
             provider_message_id = COALESCE($4, provider_message_id),
             error_message = $5,
             attempts = attempts + $6,
             last_attempt_at = NOW(),
             sent_at = CASE WHEN $2 = 'SENT' THEN NOW() ELSE sent_at END
         WHERE id = $1
         RETURNING *`,
        [
          params.logId,
          params.status,
          params.providerUsed,
          params.providerMessageId || null,
          params.errorMessage || null,
          Math.max(1, params.attemptsUsed)
        ]
      );
      const updated = res.rows[0] ? mapEmailLogRow(res.rows[0]) : null;
      if (params.relatedType === "QUOTATION" && isUuid(params.relatedId)) {
        const col = params.recipientRole === "CUSTOMER" ? "ack_email_status" : "email_status";
        await client.query(
          `UPDATE quotation_requests SET ${col} = $2, updated_at = NOW() WHERE id = $1`,
          [params.relatedId, params.status]
        );
      } else if (params.relatedType === "ENQUIRY" && isUuid(params.relatedId)) {
        const col = params.recipientRole === "CUSTOMER" ? "ack_email_status" : "email_status";
        await client.query(
          `UPDATE enquiries SET ${col} = $2, updated_at = NOW() WHERE id = $1`,
          [params.relatedId, params.status]
        );
      }
      return updated;
    });
  } catch (err) {
    logDbError("updateEmailLogResultInNeon failed", err);
    throw new Error("Unable to update email delivery status.", { cause: err });
  }
}

// server/store.ts
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";

// server/seed.ts
var IMG = {
  fansHero: "/src/assets/images/hero_fans_motors_1798569936094.jpg",
  semiHero: "/src/assets/images/hero_semiconductors_1798569936512.jpg",
  safetyHero: "/src/assets/images/hero_safety_equipment_1798569937997.jpg",
  aboutEditorial: "/src/assets/images/about_engineering_editorial_1798569936979.jpg",
  capacitors: "/src/assets/images/product_capacitors_modules_1798569937809.jpg",
  serviceInstall: "/src/assets/images/service_installation_support_1798569938737.jpg",
  bannerProducts: "/src/assets/images/banner_explore_products_1798582913152.jpg",
  bannerServices: "/src/assets/images/banner_avail_service_1798582913410.jpg",
  bannerLetsTalk: "/src/assets/images/banner_lets_talk_1798582913076.jpg",
  // Bespoke service photos
  srvMaintenance: "/src/assets/images/srv_maintenance_support_1798588574887.jpg",
  srvUpgrades: "/src/assets/images/srv_equipment_upgrades_1798588573830.jpg",
  srvClinical: "/src/assets/images/srv_clinical_educational_1798588575633.jpg",
  srvWorkflow: "/src/assets/images/srv_workflow_optimization_1798588576275.jpg",
  // Bespoke product photos — Fans & Motors
  prodCentrifugalFan: "/src/assets/images/prod_centrifugal_fan_1798588576545.jpg",
  prodSingleInletBlower: "/src/assets/images/prod_single_inlet_blower_1798588576015.jpg",
  prodBlueFlameBurners: "/src/assets/images/prod_blue_flame_burners_1798588628822.jpg",
  prodFuelCellBlower: "/src/assets/images/prod_fuel_cell_blower_v2_1798588672687.jpg",
  prodExhaustBlower: "/src/assets/images/prod_exhaust_blower_1798588628571.jpg",
  // Bespoke product photos — Semiconductors
  prodDiode: "/src/assets/images/prod_diode_1798588630195.jpg",
  prodThyristor: "/src/assets/images/prod_thyristor_1798588629278.jpg",
  prodIgbt: "/src/assets/images/prod_igbt_1798588631019.jpg",
  prodElectroniconCaps: "/src/assets/images/prod_electronicon_capacitors_1798588672833.jpg",
  prodEpcosCaps: "/src/assets/images/prod_epcos_capacitors_1798588673243.jpg",
  prodBridgeRectifiers: "/src/assets/images/prod_bridge_rectifiers_1798588630016.jpg",
  prodVaristors: "/src/assets/images/prod_varistors_1798588673609.jpg",
  // Bespoke product photos — Personal Safety Equipment
  prodArcFlashKit: "/src/assets/images/prod_arc_flash_clothing_kit_1798588674944.jpg",
  prodArcFlashShield: "/src/assets/images/prod_arc_flash_face_shield_1798588675605.jpg",
  prodDielectricBoots: "/src/assets/images/prod_dielectric_boots_1798588675828.jpg",
  prodElectriflexGloves: "/src/assets/images/prod_electriflex_hv_gloves_1798588675529.jpg",
  prodLeatherGloves: "/src/assets/images/prod_leather_gloves_1798588716846.jpg",
  prodPersonalSafetyKit: "/src/assets/images/prod_personal_safety_kit_1798588719396.jpg",
  prodProtectiveEyewear: "/src/assets/images/prod_protective_eyewear_1798588717516.jpg",
  prodRescueHook: "/src/assets/images/prod_rescue_hook_v2_1798588900196.jpg",
  prodRubberGloves: "/src/assets/images/prod_rubber_insulating_gloves_1798588718459.jpg"
};
function createInitialSeed() {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const year = (/* @__PURE__ */ new Date()).getFullYear();
  const categories = [
    {
      id: "cat-fans-motors",
      slug: "fans-and-motors",
      name: "Fans & Motors",
      shortDescription: "Industrial centrifugal fans, single inlet blowers, fuel cell blowers, exhaust blowers, and combustion burner solutions.",
      imageUrl: IMG.fansHero,
      displayOrder: 1,
      status: "PUBLISHED",
      seoTitle: "Fans & Motors | MRC International",
      seoDescription: "Explore industrial centrifugal fans, single inlet blowers, blue flame burners, fuel cell blowers, and exhaust blowers from MRC International in Ajman, UAE.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "cat-semiconductors",
      slug: "semiconductors",
      name: "Semiconductors",
      shortDescription: "Power semiconductor devices, diodes, thyristors, IGBTs, bridge rectifiers, varistors, and industrial film capacitors.",
      imageUrl: IMG.semiHero,
      displayOrder: 2,
      status: "PUBLISHED",
      seoTitle: "Semiconductors | MRC International",
      seoDescription: "Browse industrial power semiconductors including diodes, thyristors, IGBT modules, capacitors, bridge rectifiers, and varistors.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "cat-personal-safety",
      slug: "personal-safety-equipment",
      name: "Personal Safety Equipment",
      shortDescription: "Electrical and industrial personal protective equipment including arc flash kits, insulating gloves, boots, eyewear, and rescue hooks.",
      imageUrl: IMG.safetyHero,
      displayOrder: 3,
      status: "PUBLISHED",
      seoTitle: "Personal Safety Equipment | MRC International",
      seoDescription: "Request quotations for arc flash clothing kits, face shields, dielectric boots, insulating gloves, protective eyewear, and rescue hooks.",
      createdAt: now,
      updatedAt: now
    }
  ];
  const products = [
    // Category 01: Fans & Motors (5)
    {
      id: "prod-centrifugal-fan",
      slug: "centrifugal-fan",
      categoryId: "cat-fans-motors",
      name: "Centrifugal Fan",
      acronyms: ["CF", "HVAC"],
      shortDescription: "Industrial radial-flow fan family engineered for steady airflow and air-handling systems.",
      description: "Centrifugal fans move air or gas radially using a rotating impeller housing, suited to industrial ventilation, process cooling, and commercial air-handling assemblies. Contact our team with your required airflow configuration and mounting constraints to discuss suitable options.",
      applications: ["Industrial ventilation", "Air handling units", "Process cooling", "Equipment enclosures"],
      imageUrl: IMG.prodCentrifugalFan,
      gallery: [IMG.prodCentrifugalFan],
      imageFocalPosition: "object-center",
      imageStyleKey: "impeller",
      variants: [],
      specifications: [],
      documents: [],
      relatedProductIds: ["prod-single-inlet-blower", "prod-exhaust-blower", "prod-fuel-cell-blower"],
      featured: true,
      displayOrder: 1,
      status: "PUBLISHED",
      seoTitle: "Centrifugal Fan | Fans & Motors | MRC International",
      seoDescription: "Industrial centrifugal fan family supplied by MRC International, Ajman, UAE. Submit a quotation request for project configurations.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "prod-single-inlet-blower",
      slug: "single-inlet-blower",
      categoryId: "cat-fans-motors",
      name: "Single Inlet Blower",
      acronyms: ["SIB"],
      shortDescription: "Compact single-side suction blower family for directed airflow in industrial machinery and cabinets.",
      description: "Single inlet blowers draw air from one side of the impeller housing for compact integration into industrial equipment, cooling ducts, and heating systems. Reach out with your installation space and operating requirements for selection guidance.",
      applications: ["Enclosure cooling", "Ducted air supply", "OEM machinery integration", "Commercial equipment"],
      imageUrl: IMG.prodSingleInletBlower,
      gallery: [IMG.prodSingleInletBlower],
      imageFocalPosition: "object-center",
      imageStyleKey: "blower",
      variants: [],
      specifications: [],
      documents: [],
      relatedProductIds: ["prod-centrifugal-fan", "prod-exhaust-blower", "prod-blue-flame-burners"],
      featured: true,
      displayOrder: 2,
      status: "PUBLISHED",
      seoTitle: "Single Inlet Blower | Fans & Motors | MRC International",
      seoDescription: "Single inlet blower solutions for industrial and OEM airflow requirements from MRC International.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "prod-blue-flame-burners",
      slug: "blue-flame-burners",
      categoryId: "cat-fans-motors",
      name: "Blue Flame Burners",
      acronyms: ["BFB"],
      shortDescription: "Combustion burner product family designed for thermal and heating system integration.",
      description: "Blue flame burners support controlled combustion air-fuel delivery in compatible heating and industrial thermal systems. Share your burner application details and technical parameters with MRC International to explore available configurations.",
      applications: ["Industrial heating assemblies", "Boiler and burner systems", "Thermal equipment"],
      imageUrl: IMG.prodBlueFlameBurners,
      gallery: [IMG.prodBlueFlameBurners],
      imageFocalPosition: "object-center",
      imageStyleKey: "burner",
      variants: [],
      specifications: [],
      documents: [],
      relatedProductIds: ["prod-fuel-cell-blower", "prod-single-inlet-blower", "prod-centrifugal-fan"],
      featured: false,
      displayOrder: 3,
      status: "PUBLISHED",
      seoTitle: "Blue Flame Burners | Fans & Motors | MRC International",
      seoDescription: "Enquire about blue flame burner assemblies and supporting components from MRC International, UAE.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "prod-fuel-cell-blower",
      slug: "fuel-cell-blower",
      categoryId: "cat-fans-motors",
      name: "Fuel Cell Blower",
      acronyms: ["FCB"],
      shortDescription: "Precision air-moving blower family for controlled gas and air circulation applications.",
      description: "Fuel cell blowers provide controlled air supply for specialized energy and industrial process systems. Contact our technical team with system requirements to identify available options and lead times.",
      applications: ["Air supply subsystems", "Specialized process equipment", "Energy research installations"],
      imageUrl: IMG.prodFuelCellBlower,
      gallery: [IMG.prodFuelCellBlower],
      imageFocalPosition: "object-center",
      imageStyleKey: "turbine",
      variants: [],
      specifications: [],
      documents: [],
      relatedProductIds: ["prod-centrifugal-fan", "prod-exhaust-blower", "prod-single-inlet-blower"],
      featured: false,
      displayOrder: 4,
      status: "PUBLISHED",
      seoTitle: "Fuel Cell Blower | Fans & Motors | MRC International",
      seoDescription: "Fuel cell blower product family available for quotation requests at MRC International.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "prod-exhaust-blower",
      slug: "exhaust-blower",
      categoryId: "cat-fans-motors",
      name: "Exhaust Blower",
      acronyms: ["EB"],
      shortDescription: "Air extraction blower family supporting fume, heat, and stale air removal in facilities.",
      description: "Exhaust blowers are used to extract warm or contaminated air from enclosed equipment rooms, utility areas, and process lines. Submit a quotation enquiry with your ductwork layout and air extraction goals.",
      applications: ["Facility air extraction", "Equipment room ventilation", "Heat removal ducts", "Process exhaust"],
      imageUrl: IMG.prodExhaustBlower,
      gallery: [IMG.prodExhaustBlower],
      imageFocalPosition: "object-center",
      imageStyleKey: "exhaust",
      variants: [],
      specifications: [],
      documents: [],
      relatedProductIds: ["prod-centrifugal-fan", "prod-single-inlet-blower", "prod-fuel-cell-blower"],
      featured: false,
      displayOrder: 5,
      status: "PUBLISHED",
      seoTitle: "Exhaust Blower | Fans & Motors | MRC International",
      seoDescription: "Industrial exhaust blower family supplied by MRC International in Ajman, United Arab Emirates.",
      createdAt: now,
      updatedAt: now
    },
    // Category 02: Semiconductors (7)
    {
      id: "prod-diode",
      slug: "diode",
      categoryId: "cat-semiconductors",
      name: "Diode",
      acronyms: ["PN"],
      shortDescription: "Industrial power diode family for rectification, polarity protection, and electrical control circuits.",
      description: "Industrial diodes allow current flow in a single direction within power conversion, rectification, and protection assemblies. Request assistance from our team with package style and electrical application details.",
      applications: ["Power rectification", "Industrial drives", "Polarity protection", "Power supply assemblies"],
      imageUrl: IMG.prodDiode,
      gallery: [IMG.prodDiode],
      imageFocalPosition: "object-center",
      imageStyleKey: "diode",
      variants: [],
      specifications: [],
      documents: [],
      relatedProductIds: ["prod-thyristor", "prod-bridge-rectifiers", "prod-igbt"],
      featured: false,
      displayOrder: 1,
      status: "PUBLISHED",
      seoTitle: "Diode | Semiconductors | MRC International",
      seoDescription: "Industrial diode product family for electrical and power conversion applications.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "prod-thyristor",
      slug: "thyristor",
      categoryId: "cat-semiconductors",
      name: "Thyristor",
      acronyms: ["SCR"],
      shortDescription: "Controlled semiconductor switching device family (SCR) for industrial power regulation.",
      description: "Thyristors provide gated power switching for industrial rectifiers, soft starters, and voltage control assemblies. Contact MRC International to confirm required module format and application specifications.",
      applications: ["Motor soft starters", "Phase-controlled rectifiers", "Industrial heating control", "Power regulation"],
      imageUrl: IMG.prodThyristor,
      gallery: [IMG.prodThyristor],
      imageFocalPosition: "object-center",
      imageStyleKey: "thyristor",
      variants: [],
      specifications: [],
      documents: [],
      relatedProductIds: ["prod-diode", "prod-igbt", "prod-bridge-rectifiers"],
      featured: false,
      displayOrder: 2,
      status: "PUBLISHED",
      seoTitle: "Thyristor | Semiconductors | MRC International",
      seoDescription: "Thyristor semiconductor components available for B2B quotation requests at MRC International.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "prod-igbt",
      slug: "insulated-gate-bipolar-transistor-igbt",
      categoryId: "cat-semiconductors",
      name: "Insulated Gate Bipolar Transistor (IGBT)",
      shortName: "IGBT",
      acronyms: ["IGBT", "TRANSISTOR"],
      shortDescription: "High-efficiency power switching semiconductor family for inverters, motor drives, and power systems.",
      description: "Insulated Gate Bipolar Transistors (IGBTs) combine gate-driven control with robust current-handling capabilities for modern power conversion, variable frequency drives, and industrial inverters. Share your required part reference or circuit parameters for quotation support.",
      applications: ["Variable frequency drives", "Industrial inverters", "Power conversion systems", "Uninterruptible power supplies"],
      imageUrl: IMG.prodIgbt,
      gallery: [IMG.prodIgbt],
      imageFocalPosition: "object-center",
      imageStyleKey: "igbt",
      variants: [],
      specifications: [],
      documents: [],
      relatedProductIds: ["prod-thyristor", "prod-diode", "prod-electronicon-capacitors"],
      featured: true,
      displayOrder: 3,
      status: "PUBLISHED",
      seoTitle: "Insulated Gate Bipolar Transistor (IGBT) | MRC International",
      seoDescription: "IGBT semiconductor modules and components for industrial power applications from MRC International.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "prod-electronicon-capacitors",
      slug: "electronicon-capacitors",
      categoryId: "cat-semiconductors",
      name: "Electronicon Capacitors",
      manufacturer: "Electronicon",
      acronyms: ["CAP", "ELECTRONICON"],
      shortDescription: "Industrial capacitor family supporting power electronics, filtering, and reactive power applications.",
      description: "Electronicon Capacitors are offered as a product family for industrial electrical panels, DC-link assemblies, and power quality applications. Contact our sales team with existing part codes or replacement criteria.",
      applications: ["Power factor correction", "DC-link filtering", "Industrial electrical cabinets", "Energy systems"],
      imageUrl: IMG.prodElectroniconCaps,
      gallery: [IMG.prodElectroniconCaps],
      imageFocalPosition: "object-center",
      imageStyleKey: "capacitor-a",
      variants: [],
      specifications: [],
      documents: [],
      relatedProductIds: ["prod-epcos-capacitors", "prod-igbt", "prod-varistors"],
      featured: true,
      displayOrder: 4,
      status: "PUBLISHED",
      seoTitle: "Electronicon Capacitors | Semiconductors | MRC International",
      seoDescription: "Request quotations for Electronicon Capacitors through MRC International in Ajman, UAE.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "prod-epcos-capacitors",
      slug: "epcos-capacitors",
      categoryId: "cat-semiconductors",
      name: "EPCOS Capacitors",
      manufacturer: "EPCOS",
      acronyms: ["CAP", "EPCOS", "TDK"],
      shortDescription: "Industrial capacitor product family for electrical filtering, conditioning, and drive assemblies.",
      description: "EPCOS Capacitors serve industrial automation panels, power supply units, and harmonic conditioning assemblies. Provide your required part references or mounting dimensions to request pricing and availability.",
      applications: ["Harmonic filtering", "Industrial power supplies", "Drive systems", "Control panels"],
      imageUrl: IMG.prodEpcosCaps,
      gallery: [IMG.prodEpcosCaps],
      imageFocalPosition: "object-center",
      imageStyleKey: "capacitor-b",
      variants: [],
      specifications: [],
      documents: [],
      relatedProductIds: ["prod-electronicon-capacitors", "prod-varistors", "prod-bridge-rectifiers"],
      featured: false,
      displayOrder: 5,
      status: "PUBLISHED",
      seoTitle: "EPCOS Capacitors | Semiconductors | MRC International",
      seoDescription: "EPCOS Capacitors available for quotation enquiry at MRC International.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "prod-bridge-rectifiers",
      slug: "bridge-rectifiers",
      categoryId: "cat-semiconductors",
      name: "Bridge Rectifiers",
      acronyms: ["BR", "RECTIFIER"],
      shortDescription: "Integrated diode bridge assemblies for AC-to-DC industrial power conversion.",
      description: "Bridge rectifiers provide consolidated AC-to-DC conversion packages for power supplies, battery charging units, and motor control circuits. Submit your configuration needs to our team for available models.",
      applications: ["AC-to-DC power supplies", "Battery chargers", "Motor drives", "Industrial control gear"],
      imageUrl: IMG.prodBridgeRectifiers,
      gallery: [IMG.prodBridgeRectifiers],
      imageFocalPosition: "object-center",
      imageStyleKey: "rectifier",
      variants: [],
      specifications: [],
      documents: [],
      relatedProductIds: ["prod-diode", "prod-thyristor", "prod-igbt"],
      featured: false,
      displayOrder: 6,
      status: "PUBLISHED",
      seoTitle: "Bridge Rectifiers | Semiconductors | MRC International",
      seoDescription: "Bridge rectifier assemblies supplied by MRC International, Ajman, UAE.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "prod-varistors",
      slug: "varistors",
      categoryId: "cat-semiconductors",
      name: "Varistors",
      acronyms: ["MOV", "VDR"],
      shortDescription: "Voltage-dependent resistor family for transient surge protection in electronic circuits.",
      description: "Varistors help protect sensitive electrical and industrial electronic equipment from transient voltage spikes. Share your circuit environment and replacement reference to explore available units.",
      applications: ["Surge suppression", "Power distribution panels", "Industrial control electronics", "Motor protection circuits"],
      imageUrl: IMG.prodVaristors,
      gallery: [IMG.prodVaristors],
      imageFocalPosition: "object-center",
      imageStyleKey: "varistor",
      variants: [],
      specifications: [],
      documents: [],
      relatedProductIds: ["prod-epcos-capacitors", "prod-electronicon-capacitors", "prod-diode"],
      featured: false,
      displayOrder: 7,
      status: "PUBLISHED",
      seoTitle: "Varistors | Semiconductors | MRC International",
      seoDescription: "Industrial varistors for surge protection enquiries at MRC International.",
      createdAt: now,
      updatedAt: now
    },
    // Category 03: Personal Safety Equipment (9)
    {
      id: "prod-arc-flash-clothing-kit",
      slug: "arc-flash-clothing-kit",
      categoryId: "cat-personal-safety",
      name: "Arc Flash Clothing Kit",
      acronyms: ["AFK", "PPE"],
      shortDescription: "Protective garment kit family intended for electrical maintenance and arc-hazard work environments.",
      description: "Arc Flash Clothing Kits bring together protective garments for personnel working around energized electrical systems. Discuss your team sizing, site requirements, and garment composition needs with our specialists before ordering.",
      applications: ["Electrical switchgear maintenance", "Substation operations", "Industrial plant electrical teams"],
      imageUrl: IMG.prodArcFlashKit,
      gallery: [IMG.prodArcFlashKit],
      imageFocalPosition: "object-center",
      imageStyleKey: "arc-kit",
      variants: [],
      specifications: [],
      documents: [],
      relatedProductIds: ["prod-arc-flash-face-shield", "prod-personal-safety-kit", "prod-dielectric-boots"],
      featured: true,
      displayOrder: 1,
      status: "PUBLISHED",
      seoTitle: "Arc Flash Clothing Kit | Personal Safety Equipment | MRC International",
      seoDescription: "Arc Flash Clothing Kits supplied by MRC International in Ajman, UAE. Contact our team for sizing and quotation options.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "prod-arc-flash-face-shield",
      slug: "arc-flash-face-shield",
      categoryId: "cat-personal-safety",
      name: "Arc Flash Face Shield",
      acronyms: ["AFFS", "PPE"],
      shortDescription: "Protective face shield family designed for electrical inspection and maintenance tasks.",
      description: "Arc Flash Face Shields protect the face and eyes during electrical maintenance and troubleshooting tasks. Contact MRC International with compatibility requirements for your existing helmet or head protection gear.",
      applications: ["Electrical panel inspection", "Switchgear operation", "Maintenance teams"],
      imageUrl: IMG.prodArcFlashShield,
      gallery: [IMG.prodArcFlashShield],
      imageFocalPosition: "object-center",
      imageStyleKey: "shield",
      variants: [],
      specifications: [],
      documents: [],
      relatedProductIds: ["prod-arc-flash-clothing-kit", "prod-protective-eyewear", "prod-personal-safety-kit"],
      featured: false,
      displayOrder: 2,
      status: "PUBLISHED",
      seoTitle: "Arc Flash Face Shield | Personal Safety Equipment | MRC International",
      seoDescription: "Request quotation details for Arc Flash Face Shields from MRC International.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "prod-dielectric-boots",
      slug: "dielectric-boots",
      categoryId: "cat-personal-safety",
      name: "Dielectric Boots",
      acronyms: ["PPE"],
      shortDescription: "Insulating safety footwear family intended for electrical and industrial work environments.",
      description: "Dielectric Boots are designed as protective footwear for teams working around electrical hazards and damp industrial floors. Share required sizes and site usage context to receive quotation options.",
      applications: ["Electrical utility sites", "Substations and switchrooms", "Industrial maintenance"],
      imageUrl: IMG.prodDielectricBoots,
      gallery: [IMG.prodDielectricBoots],
      imageFocalPosition: "object-center",
      imageStyleKey: "boots",
      variants: [],
      specifications: [],
      documents: [],
      relatedProductIds: ["prod-rubber-insulating-gloves", "prod-electriflex-hv-gloves", "prod-arc-flash-clothing-kit"],
      featured: false,
      displayOrder: 3,
      status: "PUBLISHED",
      seoTitle: "Dielectric Boots | Personal Safety Equipment | MRC International",
      seoDescription: "Dielectric safety boots for electrical work environments from MRC International.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "prod-electriflex-hv-gloves",
      slug: "electriflex-hv-gloves",
      categoryId: "cat-personal-safety",
      name: "Electriflex HV Gloves",
      acronyms: ["HV", "PPE"],
      shortDescription: "High-voltage insulating glove family for specialized electrical operations and testing.",
      description: "Electriflex HV Gloves provide hand protection as part of an electrical safety ensemble. Please contact our team with required sizes, quantity, and operational context to review available configurations.",
      applications: ["Electrical testing", "High-voltage maintenance teams", "Utility operations"],
      imageUrl: IMG.prodElectriflexGloves,
      gallery: [IMG.prodElectriflexGloves],
      imageFocalPosition: "object-center",
      imageStyleKey: "hv-gloves",
      variants: [],
      specifications: [],
      documents: [],
      relatedProductIds: ["prod-rubber-insulating-gloves", "prod-leather-gloves", "prod-dielectric-boots"],
      featured: true,
      displayOrder: 4,
      status: "PUBLISHED",
      seoTitle: "Electriflex HV Gloves | Personal Safety Equipment | MRC International",
      seoDescription: "Enquire about Electriflex HV Gloves from MRC International, Ajman, UAE.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "prod-leather-gloves",
      slug: "leather-gloves",
      categoryId: "cat-personal-safety",
      name: "Leather Gloves",
      acronyms: ["PPE"],
      shortDescription: "Protective leather gloves suitable for mechanical handling and over-glove applications.",
      description: "Leather Gloves offer abrasion and mechanical protection in industrial environments and are commonly paired as protector gloves over insulating rubber gloves. Reach out with sizing and volume requirements.",
      applications: ["Protector over-gloves", "General industrial handling", "Mechanical maintenance"],
      imageUrl: IMG.prodLeatherGloves,
      gallery: [IMG.prodLeatherGloves],
      imageFocalPosition: "object-center",
      imageStyleKey: "leather-gloves",
      variants: [],
      specifications: [],
      documents: [],
      relatedProductIds: ["prod-rubber-insulating-gloves", "prod-electriflex-hv-gloves", "prod-personal-safety-kit"],
      featured: false,
      displayOrder: 5,
      status: "PUBLISHED",
      seoTitle: "Leather Gloves | Personal Safety Equipment | MRC International",
      seoDescription: "Industrial leather gloves available for B2B quotation requests.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "prod-personal-safety-kit",
      slug: "personal-safety-kit",
      categoryId: "cat-personal-safety",
      name: "Personal Safety Kit",
      acronyms: ["PSK", "PPE"],
      shortDescription: "Bundled personal protective equipment kit family for streamlined site and team provisioning.",
      description: "Personal Safety Kits consolidate essential protective gear for field engineers and facility maintenance staff. Contact MRC International to discuss kit contents tailored to your operational team.",
      applications: ["Field service engineers", "Facility maintenance kits", "Industrial site onboarding"],
      imageUrl: IMG.prodPersonalSafetyKit,
      gallery: [IMG.prodPersonalSafetyKit],
      imageFocalPosition: "object-center",
      imageStyleKey: "safety-kit",
      variants: [],
      specifications: [],
      documents: [],
      relatedProductIds: ["prod-arc-flash-clothing-kit", "prod-protective-eyewear", "prod-rescue-hook"],
      featured: false,
      displayOrder: 6,
      status: "PUBLISHED",
      seoTitle: "Personal Safety Kit | Personal Safety Equipment | MRC International",
      seoDescription: "Personal Safety Kits available for quotation enquiry at MRC International.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "prod-protective-eyewear",
      slug: "protective-eyewear",
      categoryId: "cat-personal-safety",
      name: "Protective Eyewear",
      acronyms: ["PPE"],
      shortDescription: "Industrial safety eyewear family for everyday eye protection across technical workspaces.",
      description: "Protective Eyewear supports daily eye safety during equipment inspection, commissioning, and workshop maintenance. Share quantity requirements and lens preferences with our team.",
      applications: ["Panel inspection", "Industrial workshops", "Installation and commissioning"],
      imageUrl: IMG.prodProtectiveEyewear,
      gallery: [IMG.prodProtectiveEyewear],
      imageFocalPosition: "object-center",
      imageStyleKey: "eyewear",
      variants: [],
      specifications: [],
      documents: [],
      relatedProductIds: ["prod-arc-flash-face-shield", "prod-personal-safety-kit", "prod-leather-gloves"],
      featured: false,
      displayOrder: 7,
      status: "PUBLISHED",
      seoTitle: "Protective Eyewear | Personal Safety Equipment | MRC International",
      seoDescription: "Industrial protective eyewear family supplied by MRC International.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "prod-rescue-hook",
      slug: "rescue-hook",
      categoryId: "cat-personal-safety",
      name: "Rescue Hook",
      acronyms: ["PPE"],
      shortDescription: "Insulated emergency rescue hook family for electrical safety rooms and switchyards.",
      description: "Rescue Hooks are emergency-response tools staged in electrical equipment rooms and maintenance areas to assist personnel during electrical incidents. Contact us for available lengths and storage options.",
      applications: ["Switchrooms and substations", "Electrical maintenance bays", "Industrial safety stations"],
      imageUrl: IMG.prodRescueHook,
      gallery: [IMG.prodRescueHook],
      imageFocalPosition: "object-center",
      imageStyleKey: "hook",
      variants: [],
      specifications: [],
      documents: [],
      relatedProductIds: ["prod-dielectric-boots", "prod-rubber-insulating-gloves", "prod-personal-safety-kit"],
      featured: false,
      displayOrder: 8,
      status: "PUBLISHED",
      seoTitle: "Rescue Hook | Personal Safety Equipment | MRC International",
      seoDescription: "Electrical rescue hooks available for quotation requests at MRC International.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "prod-rubber-insulating-gloves",
      slug: "rubber-insulating-gloves",
      categoryId: "cat-personal-safety",
      name: "Rubber Insulating Gloves",
      acronyms: ["RIG", "PPE"],
      shortDescription: "Electrical insulating rubber glove family supporting safe handling during energized tasks.",
      description: "Rubber Insulating Gloves are used by electrical personnel as part of a layered hand-protection system. Contact our team with required sizes, quantities, and protector glove pairings.",
      applications: ["Electrical panel work", "Utility and substation maintenance", "Industrial diagnostics"],
      imageUrl: IMG.prodRubberGloves,
      gallery: [IMG.prodRubberGloves],
      imageFocalPosition: "object-center",
      imageStyleKey: "rubber-gloves",
      variants: [],
      specifications: [],
      documents: [],
      relatedProductIds: ["prod-electriflex-hv-gloves", "prod-leather-gloves", "prod-dielectric-boots"],
      featured: false,
      displayOrder: 9,
      status: "PUBLISHED",
      seoTitle: "Rubber Insulating Gloves | Personal Safety Equipment | MRC International",
      seoDescription: "Rubber insulating gloves supplied by MRC International in Ajman, United Arab Emirates.",
      createdAt: now,
      updatedAt: now
    }
  ];
  const services = [
    {
      id: "srv-sales-consultation",
      slug: "sales-and-consultation",
      numberLabel: "01",
      title: "Sales & Consultation",
      shortDescription: "Practical product selection assistance, requirement analysis, and quotation support tailored to your industrial application.",
      detailedDescription: "Our team works directly with procurement and engineering teams to clarify operating requirements, evaluate product families, and prepare structured quotations for fans and motors, semiconductors, and personal safety equipment.",
      highlights: [
        "Product selection assistance",
        "Requirement analysis",
        "Application-based recommendations",
        "Technical consultation",
        "Quotation assistance"
      ],
      imageUrl: IMG.aboutEditorial,
      iconName: "Compass",
      ctaLabel: "Enquire Now",
      displayOrder: 1,
      status: "PUBLISHED",
      seoTitle: "Sales & Consultation | MRC International",
      seoDescription: "Product selection assistance, requirement analysis, and technical consultation from MRC International.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "srv-installation-training",
      slug: "installation-and-training",
      numberLabel: "02",
      title: "Installation & Training",
      shortDescription: "Structured equipment installation assistance, setup guidance, operational walkthroughs, and team familiarisation.",
      detailedDescription: "From initial positioning and configuration guidance through practical user training, we help operational teams adopt newly supplied equipment smoothly and confidently.",
      highlights: [
        "Equipment installation assistance",
        "Setup and configuration guidance",
        "Operational guidance",
        "User training",
        "Equipment familiarisation"
      ],
      imageUrl: IMG.serviceInstall,
      iconName: "Wrench",
      ctaLabel: "Enquire Now",
      displayOrder: 2,
      status: "PUBLISHED",
      seoTitle: "Installation & Training | MRC International",
      seoDescription: "Equipment installation guidance, setup support, and user training services.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "srv-maintenance-support",
      slug: "maintenance-and-support",
      numberLabel: "03",
      title: "Maintenance & Support",
      shortDescription: "Responsive maintenance assistance, troubleshooting guidance, equipment assessment, and ongoing technical enquiries.",
      detailedDescription: "Keep essential industrial equipment operating reliably with structured issue assessment, troubleshooting support, and direct communication for replacement or servicing requirements.",
      highlights: [
        "Maintenance assistance",
        "Troubleshooting",
        "Equipment issue assessment",
        "Technical support",
        "Maintenance enquiries"
      ],
      imageUrl: IMG.srvMaintenance,
      iconName: "ShieldCheck",
      ctaLabel: "Enquire Now",
      displayOrder: 3,
      status: "PUBLISHED",
      seoTitle: "Maintenance & Support | MRC International",
      seoDescription: "Ongoing maintenance assistance, troubleshooting, and technical support from MRC International.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "srv-equipment-upgrades",
      slug: "equipment-upgrades",
      numberLabel: "04",
      title: "Equipment Upgrades",
      shortDescription: "Assessment of existing installations, replacement options, compatibility review, and modernisation planning.",
      detailedDescription: "When legacy equipment requires renewal or expansion, we assist with reviewing current installations, evaluating compatible alternatives, and planning practical upgrades.",
      highlights: [
        "Existing equipment assessment",
        "Upgrade requirements",
        "Replacement options",
        "Compatibility considerations",
        "Modernisation support"
      ],
      imageUrl: IMG.srvUpgrades,
      iconName: "Layers",
      ctaLabel: "Enquire Now",
      displayOrder: 4,
      status: "PUBLISHED",
      seoTitle: "Equipment Upgrades | MRC International",
      seoDescription: "Assessment of existing equipment, compatible replacement options, and modernisation support.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "srv-clinical-educational",
      slug: "clinical-and-educational-support",
      numberLabel: "05",
      title: "Clinical and Educational Support",
      shortDescription: "Equipment familiarisation, educational guidance, user orientation, and structured training coordination.",
      detailedDescription: "We coordinate equipment familiarisation sessions and clear user guidance tailored to institutional and educational teams. Final engagement scope is confirmed in consultation with MRC International based on project requirements.",
      highlights: [
        "Equipment familiarisation",
        "Educational support",
        "User guidance",
        "Training coordination"
      ],
      imageUrl: IMG.srvClinical,
      iconName: "GraduationCap",
      ctaLabel: "Enquire Now",
      displayOrder: 5,
      status: "PUBLISHED",
      seoTitle: "Clinical and Educational Support | MRC International",
      seoDescription: "Equipment familiarisation, educational guidance, and training coordination.",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "srv-workflow-optimization",
      slug: "workflow-and-management-optimization",
      numberLabel: "06",
      title: "Workflow and Management Optimization",
      shortDescription: "Operational coordination, workflow review, equipment utilisation planning, and process improvement support.",
      detailedDescription: "Support smoother day-to-day execution through practical workflow review, coordination of equipment provisioning, and clear process improvement recommendations tailored to your facility.",
      highlights: [
        "Workflow assessment",
        "Operational coordination",
        "Process improvement opportunities",
        "Equipment utilisation",
        "Management support"
      ],
      imageUrl: IMG.srvWorkflow,
      iconName: "SlidersHorizontal",
      ctaLabel: "Enquire Now",
      displayOrder: 6,
      status: "PUBLISHED",
      seoTitle: "Workflow and Management Optimization | MRC International",
      seoDescription: "Operational coordination, workflow assessment, and management support services.",
      createdAt: now,
      updatedAt: now
    }
  ];
  const banners = [
    {
      id: "banner-fans",
      label: "Industrial Supply",
      headline: "Precision Components for Industry.",
      description: "Explore industrial fans and motors, power semiconductors, and personal safety equipment tailored to your operational needs.",
      mediaType: "IMAGE",
      desktopImageUrl: IMG.bannerProducts,
      mobileImageUrl: IMG.bannerProducts,
      primaryCtaLabel: "Explore Products",
      primaryCtaLink: "/products",
      secondaryCtaLabel: "",
      secondaryCtaLink: "",
      textAlignment: "left",
      overlayOpacity: 0.72,
      transitionDurationMs: 900,
      animationStyle: "crossfade",
      displayOrder: 1,
      status: "PUBLISHED",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "banner-semiconductors",
      label: "Technical Services",
      headline: "Support Across Every Stage.",
      description: "From technical consultation and installation through commissioning, maintenance, and equipment upgrades.",
      mediaType: "IMAGE",
      desktopImageUrl: IMG.bannerServices,
      mobileImageUrl: IMG.bannerServices,
      primaryCtaLabel: "Avail for Service",
      primaryCtaLink: "/services",
      secondaryCtaLabel: "",
      secondaryCtaLink: "",
      textAlignment: "left",
      overlayOpacity: 0.72,
      transitionDurationMs: 900,
      animationStyle: "crossfade",
      displayOrder: 2,
      status: "PUBLISHED",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "banner-safety",
      label: "Ajman Freezone \xB7 UAE",
      headline: "Let's Discuss Your Project.",
      description: "Connect directly with our team in Ajman Freezone for sourcing guidance, technical support, and project coordination.",
      mediaType: "IMAGE",
      desktopImageUrl: IMG.bannerLetsTalk,
      mobileImageUrl: IMG.bannerLetsTalk,
      primaryCtaLabel: "Let's Talk",
      primaryCtaLink: "/lets-talk",
      secondaryCtaLabel: "",
      secondaryCtaLink: "",
      textAlignment: "left",
      overlayOpacity: 0.72,
      transitionDurationMs: 900,
      animationStyle: "crossfade",
      displayOrder: 3,
      status: "PUBLISHED",
      createdAt: now,
      updatedAt: now
    }
  ];
  const pages = [
    {
      id: "page-home",
      slug: "home",
      name: "Home Page",
      title: "MRC International",
      seoTitle: "MRC International \u2014 Industrial Fans, Semiconductors & Safety Equipment",
      seoDescription: "Based in Ajman, United Arab Emirates, MRC International supplies industrial fans and motors, semiconductor components, and personal safety equipment with lifecycle technical services.",
      status: "PUBLISHED",
      updatedAt: now,
      revisions: [],
      sections: [
        {
          id: "sec-home-who",
          key: "who_we_are",
          label: "Who We Are",
          title: "Engineering Solutions. Supporting Industry.",
          body: "MRC International, based in Ajman, United Arab Emirates, supplies industrial fans and motors, semiconductor components and personal safety equipment.",
          secondaryBody: "Our services support customers from initial consultation and equipment selection through installation, training and ongoing maintenance.",
          imageUrl: IMG.aboutEditorial,
          ctaLabel: "Explore Our Services",
          ctaLink: "/services",
          visible: true,
          displayOrder: 1
        },
        {
          id: "sec-home-categories",
          key: "product_categories",
          label: "Product Portfolio",
          title: "Explore Our Products",
          body: "Discover industrial components and protective equipment for your business requirements.",
          ctaLabel: "View All Products",
          ctaLink: "/products",
          visible: true,
          displayOrder: 2
        },
        {
          id: "sec-home-services",
          key: "our_services",
          label: "Our Services",
          title: "Services Across Your Equipment Lifecycle",
          body: "From initial specification and installation through ongoing support and workflow coordination.",
          ctaLabel: "View All Services",
          ctaLink: "/services",
          visible: true,
          displayOrder: 3
        },
        {
          id: "sec-home-cta",
          key: "contact_cta",
          label: "Connect With Us",
          title: "Let's Discuss Your Requirements.",
          body: "Looking for a specific product or technical assistance? Connect with our team to discuss your requirements.",
          ctaLabel: "Request a Quote",
          ctaLink: "/request-quote",
          secondaryCtaLabel: "Let's Talk",
          secondaryCtaLink: "/lets-talk",
          visible: true,
          displayOrder: 4
        }
      ]
    },
    {
      id: "page-products",
      slug: "products",
      name: "Products Page",
      title: "Industrial Product Catalogue",
      seoTitle: "Products | MRC International",
      seoDescription: "Browse industrial fans and motors, semiconductors, and personal safety equipment from MRC International.",
      status: "PUBLISHED",
      updatedAt: now,
      revisions: [],
      sections: [
        {
          id: "sec-prod-hero",
          key: "hero",
          label: "Catalogue",
          title: "Industrial Products & Equipment",
          body: "Browse product families across fans and motors, semiconductors, and personal safety equipment. Select items and submit a single quotation request.",
          visible: true,
          displayOrder: 1
        }
      ]
    },
    {
      id: "page-services",
      slug: "services",
      name: "Services Page",
      title: "Professional Services",
      seoTitle: "Our Services | MRC International",
      seoDescription: "Consultation, installation, training, maintenance, upgrades, and workflow optimization services.",
      status: "PUBLISHED",
      updatedAt: now,
      revisions: [],
      sections: [
        {
          id: "sec-srv-hero",
          key: "hero",
          label: "Our Services",
          title: "Technical Support Across Your Equipment Lifecycle",
          body: "From product selection and installation to maintenance, upgrades, and operational coordination, our services help teams work clearly and reliably.",
          visible: true,
          displayOrder: 1
        }
      ]
    },
    {
      id: "page-lets-talk",
      slug: "lets-talk",
      name: "Let's Talk Page",
      title: "Let's Talk.",
      seoTitle: "Let's Talk | MRC International",
      seoDescription: "Contact MRC International in Ajman Freezone, UAE for product enquiries, service requests, and quotations.",
      status: "PUBLISHED",
      updatedAt: now,
      revisions: [],
      sections: [
        {
          id: "sec-talk-hero",
          key: "hero",
          label: "Direct Enquiry",
          title: "Let's Talk.",
          body: "Tell us what you need, and our team will help you explore the available options.",
          visible: true,
          displayOrder: 1
        }
      ]
    },
    {
      id: "page-privacy",
      slug: "privacy-policy",
      name: "Privacy Policy",
      title: "Privacy Policy",
      seoTitle: "Privacy Policy | MRC International",
      seoDescription: "How MRC International handles quotation and enquiry information submitted through this website.",
      status: "PUBLISHED",
      updatedAt: now,
      revisions: [],
      sections: [
        {
          id: "sec-privacy-1",
          key: "information_collected",
          title: "Information We Collect",
          body: "When you submit a quotation request or enquiry through MRC International, we collect the contact details and requirement information you voluntarily provide, including your name, company name, email address, telephone number, country, selected products or services, and message.",
          visible: true,
          displayOrder: 1
        },
        {
          id: "sec-privacy-2",
          key: "how_used",
          title: "How We Use Submitted Information",
          body: "Submitted details are used strictly to respond to your enquiry, prepare requested quotations, coordinate product or service discussions, and maintain internal communication records.",
          visible: true,
          displayOrder: 2
        },
        {
          id: "sec-privacy-3",
          key: "storage_retention",
          title: "Local Quote List & Contact Rights",
          body: "Anonymous quote selections made while browsing are stored locally in your browser so your list remains intact across page refreshes until submitted or cleared. For privacy questions or record removal requests, please contact info@mrcint.com.",
          visible: true,
          displayOrder: 3
        }
      ]
    },
    {
      id: "page-terms",
      slug: "terms-and-conditions",
      name: "Terms and Conditions",
      title: "Terms and Conditions",
      seoTitle: "Terms and Conditions | MRC International",
      seoDescription: "Terms governing website use and non-binding quotation requests submitted to MRC International.",
      status: "PUBLISHED",
      updatedAt: now,
      revisions: [],
      sections: [
        {
          id: "sec-terms-1",
          key: "rfq_nature",
          title: "Quotation Requests Are Non-Binding",
          body: "Submitting a Request for Quotation (RFQ) or product enquiry through this platform initiates a commercial inquiry only and does not create a purchase order, binding contract, or payment obligation.",
          visible: true,
          displayOrder: 1
        },
        {
          id: "sec-terms-2",
          key: "specifications",
          title: "Product Information & Availability",
          body: "Products displayed in the catalogue represent product families unless specific model details are provided. Technical specifications, suitability, pricing, and lead times are confirmed directly by MRC International during the quotation stage.",
          visible: true,
          displayOrder: 2
        },
        {
          id: "sec-terms-3",
          key: "contact",
          title: "Business Enquiries",
          body: "For clarifications regarding these terms, contact MRC International at Suite 208, Ajman Freezone, Ajman \u2013 UAE, or email info@mrcint.com.",
          visible: true,
          displayOrder: 3
        }
      ]
    }
  ];
  const navigation = [
    { id: "nav-home", label: "Home", url: "/", location: "HEADER", displayOrder: 1, visible: true },
    { id: "nav-offerings", label: "Our Offerings", url: "/products", location: "HEADER", displayOrder: 2, visible: true },
    { id: "nav-products", label: "Products", url: "/products", location: "HEADER", parentId: "nav-offerings", description: "Explore industrial components and safety equipment.", displayOrder: 3, visible: true },
    { id: "nav-services", label: "Our Services", url: "/services", location: "HEADER", parentId: "nav-offerings", description: "Discover consultation, installation and technical support.", displayOrder: 4, visible: true },
    { id: "nav-quote", label: "Request for Quote", url: "/request-quote", location: "HEADER", displayOrder: 5, visible: true },
    { id: "nav-lets-talk", label: "Let's Talk", url: "/lets-talk", location: "HEADER", displayOrder: 6, visible: true, isCta: true },
    { id: "nav-f-home", label: "Home", url: "/", location: "FOOTER_COMPANY", displayOrder: 1, visible: true },
    { id: "nav-f-products", label: "Products", url: "/products", location: "FOOTER_COMPANY", displayOrder: 2, visible: true },
    { id: "nav-f-services", label: "Our Services", url: "/services", location: "FOOTER_COMPANY", displayOrder: 3, visible: true },
    { id: "nav-f-talk", label: "Let's Talk", url: "/lets-talk", location: "FOOTER_COMPANY", displayOrder: 4, visible: true },
    { id: "nav-l-privacy", label: "Privacy Policy", url: "/privacy-policy", location: "FOOTER_LEGAL", displayOrder: 1, visible: true },
    { id: "nav-l-terms", label: "Terms and Conditions", url: "/terms-and-conditions", location: "FOOTER_LEGAL", displayOrder: 2, visible: true }
  ];
  const media = [
    {
      id: "media-fans",
      title: "Industrial Centrifugal Fan Hero",
      url: IMG.fansHero,
      mimeType: "image/jpeg",
      kind: "IMAGE",
      altText: "Precision stainless steel centrifugal fan impeller on warm ivory and sand backdrop",
      source: "GENERATED",
      createdAt: now
    },
    {
      id: "media-semi",
      title: "Power Semiconductor IGBT Macro",
      url: IMG.semiHero,
      mimeType: "image/jpeg",
      kind: "IMAGE",
      altText: "Industrial power semiconductor IGBT modules with copper contacts",
      source: "GENERATED",
      createdAt: now
    },
    {
      id: "media-safety",
      title: "Electrical Safety PPE Engineer",
      url: IMG.safetyHero,
      mimeType: "image/jpeg",
      kind: "IMAGE",
      altText: "Engineer wearing arc flash personal protective equipment in architectural facility",
      source: "GENERATED",
      createdAt: now
    },
    {
      id: "media-about",
      title: "Engineering Studio Editorial",
      url: IMG.aboutEditorial,
      mimeType: "image/jpeg",
      kind: "IMAGE",
      altText: "Industrial engineering studio with blower assembly and drawings on travertine table",
      source: "GENERATED",
      createdAt: now
    },
    {
      id: "media-capacitors",
      title: "Capacitors & Rectifiers Studio",
      url: IMG.capacitors,
      mimeType: "image/jpeg",
      kind: "IMAGE",
      altText: "Industrial cylindrical film capacitors and bridge rectifier modules on warm stone",
      source: "GENERATED",
      createdAt: now
    },
    {
      id: "media-services",
      title: "Installation & Commissioning Team",
      url: IMG.serviceInstall,
      mimeType: "image/jpeg",
      kind: "IMAGE",
      altText: "Two engineers reviewing motor control ventilation panel during commissioning",
      source: "GENERATED",
      createdAt: now
    }
  ];
  const defaultRecipient = process.env.EMAIL_DEFAULT_TO || "info@mrcint.com";
  return {
    meta: {
      version: 1,
      rfqCounter: 0,
      enquiryCounter: 0,
      counterYear: year
    },
    users: [],
    sessions: [],
    categories,
    products,
    services,
    banners,
    bannerConfig: {
      autoplay: true,
      intervalMs: 7e3,
      pauseOnHover: true
    },
    pages,
    navigation,
    theme: {
      ivoryBg: "#FAFBFC",
      ivoryWarmBg: "#FFFFFF",
      sandBg: "#F2F5F8",
      champagneGold: "#C89028",
      primaryRed: "#1A4378",
      primaryRedHover: "#143560",
      primaryRedPressed: "#102B4F",
      buttonRadiusPx: 4,
      headingFont: "Playfair Display",
      bodyFont: "Manrope",
      headerStyle: "solid_ivory",
      footerBg: "#F2F5F8",
      animationsEnabled: true,
      logoText: "MRC International FZE",
      logoImageUrl: "/assets/aistudio/Logo_cd10f2ea.png",
      colorMode: "light",
      updatedAt: now
    },
    settings: {
      companyName: "MRC International",
      companyIntro: "Supplying industrial fans and motors, semiconductor components, and personal safety equipment from Ajman, United Arab Emirates.",
      address: "Suite 208, Ajman Freezone, Ajman \u2013 UAE",
      directionsUrl: "https://www.google.com/maps/search/?api=1&query=Suite+208+Ajman+Freezone+Ajman+UAE",
      email: "info@mrcint.com",
      mobile: "+971 50 550 8798",
      mobileHref: "tel:+971505508798",
      landline: "+971 (04) 254 6217",
      landlineHref: "tel:+97142546217",
      copyrightText: "All rights reserved \xA9 {year} MRC International FZE",
      footerCreditText: "Digital Experience by Azaroth Tech-Hive",
      partnersEyebrow: "Leading Supply Partners",
      partnersHeadline: "Trusted by 200+ world-class industrial brands and organizations of all sizes.",
      partnersDescription: "We proudly supply products from leading names in semiconductors, personal safety equipment, and industrial motors \u2014 ensuring dependable quality across every order.",
      whyChooseUsEyebrow: "Why Choose Us",
      whyChooseUsHeadline: "Real People. Real Work. Real Rewards.",
      whyChooseUsDescription: "Empowering real individuals through hard work and dedication, leading to meaningful and tangible rewards.",
      quickConnect: {
        enabled: true,
        title: "Quick Connect",
        statusText: "Chris is Online",
        greeting: "Need pricing or a quick technical answer? Send a note below to speak directly with our team.",
        whatsappNumber: "971547795472",
        whatsappDisplay: "+971 54 779 5472",
        email: "info@mrcint.com",
        mobile: "+971 50 550 8798",
        mobileHref: "tel:+971505508798",
        defaultMessage: "Hello, I would like to connect with MRC International FZE.",
        topics: [
          {
            id: "topic-quote",
            label: "Request a Quote",
            text: "Hello, I would like to request a product quotation from MRC International."
          },
          {
            id: "topic-tech",
            label: "Technical Support",
            text: "Hello, I would like technical assistance from the MRC International team."
          },
          {
            id: "topic-general",
            label: "General Enquiry",
            text: "Hello, I have a general enquiry about your products and services."
          }
        ]
      },
      maintenanceMode: false,
      defaultSeoTitle: "MRC International \u2014 Industrial Engineering & Safety Equipment",
      defaultSeoDescription: "MRC International, based in Ajman, United Arab Emirates, supplies industrial fans and motors, semiconductor components, and personal safety equipment.",
      canonicalBaseUrl: process.env.APP_URL || "",
      updatedAt: now
    },
    emailSettings: {
      provider: process.env.EMAIL_PROVIDER || "none",
      fromName: "MRC International",
      fromEmail: process.env.EMAIL_FROM || "no-reply@mrcint.com",
      routing: {
        GENERAL: {
          to: [defaultRecipient],
          cc: [],
          subjectTemplate: "General Enquiry | {{referenceNumber}} | {{companyOrName}}",
          sendAcknowledgement: true,
          acknowledgementSubject: "We Received Your Enquiry | {{referenceNumber}}"
        },
        PRODUCT: {
          to: [defaultRecipient],
          cc: [],
          subjectTemplate: "Product Enquiry | {{referenceNumber}} | {{productName}}",
          sendAcknowledgement: true,
          acknowledgementSubject: "Product Enquiry Received | {{referenceNumber}}"
        },
        SERVICE: {
          to: [defaultRecipient],
          cc: [],
          subjectTemplate: "Service Enquiry | {{referenceNumber}} | {{serviceName}}",
          sendAcknowledgement: true,
          acknowledgementSubject: "Service Enquiry Received | {{referenceNumber}}"
        },
        QUOTATION: {
          to: [defaultRecipient],
          cc: [],
          subjectTemplate: "New Quotation Request | {{referenceNumber}} | {{companyOrName}}",
          sendAcknowledgement: true,
          acknowledgementSubject: "Quotation Request Received | {{referenceNumber}}"
        }
      },
      updatedAt: now
    },
    enquiries: [],
    quotations: [],
    media,
    emailLogs: [],
    auditLogs: []
  };
}

// server/store.ts
var IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
var BUNDLED_DB_FILE = path.resolve(process.cwd(), "data", "mrc-db.json");
var DATA_DIR = IS_SERVERLESS ? path.join(os.tmpdir(), "mrc-data") : path.resolve(process.cwd(), "data");
var DB_FILE = path.join(DATA_DIR, "mrc-db.json");
var UPLOADS_DIR = path.join(DATA_DIR, "uploads");
function ensureDirs() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(UPLOADS_DIR)) {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    }
    return true;
  } catch (err) {
    const code = typeof err === "object" && err !== null && "code" in err ? String(err.code) : "";
    if (code === "EROFS" || code === "EACCES") {
      return false;
    }
    throw err;
  }
}
function generateId(prefix) {
  return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
}
var MrcStore = class {
  constructor() {
    this.lock = Promise.resolve();
    this.readOnlyWarned = false;
    ensureDirs();
    this.state = this.load();
  }
  tryReadDbFile(filePath) {
    if (!fs.existsSync(filePath)) return null;
    try {
      const raw = fs.readFileSync(filePath, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && parsed.meta && Array.isArray(parsed.products)) {
        const nowMs = Date.now();
        parsed.sessions = (parsed.sessions || []).filter(
          (s) => new Date(s.expiresAt).getTime() > nowMs
        );
        return parsed;
      }
    } catch (err) {
      console.error(`Failed to read database file at ${filePath}:`, err);
      if (filePath === DB_FILE && !IS_SERVERLESS) {
        const backupPath = `${DB_FILE}.corrupt.${Date.now()}`;
        try {
          fs.copyFileSync(DB_FILE, backupPath);
        } catch {
        }
      }
    }
    return null;
  }
  load() {
    const existing = this.tryReadDbFile(DB_FILE);
    if (existing) return existing;
    if (IS_SERVERLESS) {
      const bundled = this.tryReadDbFile(BUNDLED_DB_FILE);
      if (bundled) return bundled;
      return createInitialSeed();
    }
    const seeded = createInitialSeed();
    this.persistSync(seeded);
    return seeded;
  }
  persistSync(nextState) {
    if (!ensureDirs()) {
      if (!this.readOnlyWarned) {
        this.readOnlyWarned = true;
        console.warn("[store] Filesystem is read-only; operating in memory for local JSON store.");
      }
      return;
    }
    try {
      const tmpFile = `${DB_FILE}.tmp.${process.pid}.${Date.now()}`;
      fs.writeFileSync(tmpFile, JSON.stringify(nextState, null, 2), "utf8");
      fs.renameSync(tmpFile, DB_FILE);
    } catch (err) {
      const code = typeof err === "object" && err !== null && "code" in err ? String(err.code) : "";
      if (code === "EROFS" || code === "EACCES") {
        if (!this.readOnlyWarned) {
          this.readOnlyWarned = true;
          console.warn("[store] Filesystem is read-only; operating in memory for local JSON store.");
        }
        return;
      }
      throw err;
    }
  }
  getState() {
    return this.state;
  }
  async mutate(fn) {
    let release;
    const next = new Promise((resolve) => {
      release = resolve;
    });
    const prev = this.lock;
    this.lock = prev.then(() => next);
    await prev;
    try {
      const snapshot = structuredClone(this.state);
      const result = await fn(snapshot);
      this.persistSync(snapshot);
      this.state = snapshot;
      return result;
    } finally {
      release();
    }
  }
  nextRfqReference(draft) {
    const year = (/* @__PURE__ */ new Date()).getFullYear();
    if (draft.meta.counterYear !== year) {
      draft.meta.counterYear = year;
      draft.meta.rfqCounter = 0;
      draft.meta.enquiryCounter = 0;
    }
    draft.meta.rfqCounter += 1;
    const seq = String(draft.meta.rfqCounter).padStart(6, "0");
    return `MRC-RFQ-${year}-${seq}`;
  }
  nextEnquiryReference(draft) {
    const year = (/* @__PURE__ */ new Date()).getFullYear();
    if (draft.meta.counterYear !== year) {
      draft.meta.counterYear = year;
      draft.meta.rfqCounter = 0;
      draft.meta.enquiryCounter = 0;
    }
    draft.meta.enquiryCounter += 1;
    const seq = String(draft.meta.enquiryCounter).padStart(6, "0");
    return `MRC-ENQ-${year}-${seq}`;
  }
  appendAudit(draft, actor, action, entityType, summary, entityId) {
    const entry = {
      id: generateId("audit"),
      actorName: actor.name,
      actorEmail: actor.email,
      actorRole: actor.role,
      action,
      entityType,
      entityId,
      summary,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    draft.auditLogs.unshift(entry);
    if (draft.auditLogs.length > 500) {
      draft.auditLogs = draft.auditLogs.slice(0, 500);
    }
  }
};
var store = new MrcStore();

// server/submissionHelpers.ts
import crypto2 from "crypto";
import fs2 from "fs";
import path2 from "path";
import { z } from "zod";
var ATTACHMENT_MAX_FILES = 5;
var ATTACHMENT_MAX_FILE_BYTES = 4 * 1024 * 1024;
var ATTACHMENT_MAX_TOTAL_BYTES = 12 * 1024 * 1024;
var EMAIL_ATTACHMENT_MAX_TOTAL_BYTES = 10 * 1024 * 1024;
var MIN_HUMAN_FORM_MS = 500;
var ALLOWED_ATTACHMENT_EXTS = {
  ".pdf": { mime: "application/pdf" },
  ".doc": { mime: "application/msword" },
  ".docx": { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
  ".xls": { mime: "application/vnd.ms-excel" },
  ".xlsx": { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  ".csv": { mime: "text/csv" },
  ".txt": { mime: "text/plain" },
  ".png": { mime: "image/png" },
  ".jpg": { mime: "image/jpeg" },
  ".jpeg": { mime: "image/jpeg" },
  ".webp": { mime: "image/webp" }
};
var incomingAttachmentSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().max(150).optional().default("application/octet-stream"),
  dataBase64: z.string().min(1).max(7e6)
});
var optionalPhoneSchema = z.string().trim().max(40, "Phone number is too long.").refine((v) => v === "" || /^[0-9+\-()\s.]{5,40}$/.test(v), {
  message: "Please enter a valid phone number."
}).optional().default("");
var rfqSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required (at least 2 characters).").max(120),
  companyName: z.string().trim().max(160).optional().default(""),
  email: z.string().trim().email("Please enter a valid email address.").max(180),
  phone: optionalPhoneSchema,
  country: z.string().trim().max(100).optional().default(""),
  additionalRequirements: z.string().trim().max(4e3).optional().default(""),
  idempotencyKey: z.string().trim().max(120).optional(),
  website: z.string().max(200).optional().default(""),
  formElapsedMs: z.number().finite().min(0).max(864e5).optional(),
  attachments: z.array(incomingAttachmentSchema).max(ATTACHMENT_MAX_FILES).optional().default([]),
  items: z.array(
    z.object({
      productId: z.string().trim().min(1),
      variantId: z.string().trim().optional(),
      quantity: z.number().int("Quantity must be a whole number.").min(1, "Quantity must be at least 1.").max(1e5)
    })
  ).min(1, "Please include at least one product in your quotation request.").max(100)
});
var enquirySchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required (at least 2 characters).").max(120),
  companyName: z.string().trim().max(160).optional().default(""),
  email: z.string().trim().email("Please enter a valid email address.").max(180),
  phone: optionalPhoneSchema,
  country: z.string().trim().max(100).optional().default(""),
  enquiryType: z.enum(["GENERAL", "PRODUCT", "SERVICE", "QUOTATION"]),
  categoryId: z.string().trim().optional().default(""),
  productId: z.string().trim().optional().default(""),
  serviceId: z.string().trim().optional().default(""),
  searchTerm: z.string().trim().max(120).optional().default(""),
  message: z.string().trim().max(5e3).optional().default(""),
  idempotencyKey: z.string().trim().max(120).optional(),
  website: z.string().max(200).optional().default(""),
  formElapsedMs: z.number().finite().min(0).max(864e5).optional(),
  attachments: z.array(incomingAttachmentSchema).max(ATTACHMENT_MAX_FILES).optional().default([])
}).superRefine((data, ctx) => {
  if ((data.enquiryType === "GENERAL" || data.enquiryType === "SERVICE") && data.message.trim().length < 5) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["message"],
      message: "Please provide a brief message describing your requirements (at least 5 characters)."
    });
  }
  if (data.enquiryType === "PRODUCT" && !data.productId && data.message.trim().length < 5) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["message"],
      message: "Please select a product or describe the item you are enquiring about."
    });
  }
  if (data.enquiryType === "SERVICE" && !data.serviceId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["serviceId"],
      message: "Please select a service."
    });
  }
});
function isSpamSubmission(input) {
  if (typeof input.website === "string" && input.website.trim().length > 0) {
    return true;
  }
  if (typeof input.formElapsedMs === "number" && input.formElapsedMs < MIN_HUMAN_FORM_MS) {
    return true;
  }
  return false;
}
function sanitizeDisplayFileName(raw) {
  const base = path2.basename(raw.replaceAll("\\", "/"));
  const cleaned = base.replace(/[\u0000-\u001f\u007f"<>:|?*]/g, "_").trim();
  return (cleaned || "attachment").slice(0, 120);
}
function verifyAttachmentSignature(ext, buf) {
  if (buf.length === 0) return false;
  switch (ext) {
    case ".pdf":
      return buf.length >= 4 && buf.subarray(0, 4).toString("ascii") === "%PDF";
    case ".png":
      return buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    case ".jpg":
    case ".jpeg":
      return buf.length >= 3 && buf[0] === 255 && buf[1] === 216 && buf[2] === 255;
    case ".webp":
      return buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP";
    case ".docx":
    case ".xlsx":
      return buf.length >= 4 && buf[0] === 80 && buf[1] === 75 && (buf[2] === 3 || buf[2] === 5 || buf[2] === 7);
    case ".doc":
    case ".xls":
      return buf.length >= 4 && buf.subarray(0, 4).equals(Buffer.from([208, 207, 17, 224]));
    case ".txt":
    case ".csv":
      return !buf.subarray(0, Math.min(buf.length, 4096)).includes(0);
    default:
      return false;
  }
}
function cleanupAttachmentFiles(paths, attachmentsDir) {
  const safeBase = path2.resolve(attachmentsDir);
  for (const p of paths) {
    try {
      const resolved = path2.resolve(p);
      if (resolved.startsWith(safeBase + path2.sep) && fs2.existsSync(resolved)) {
        fs2.unlinkSync(resolved);
      }
    } catch {
    }
  }
}
function saveIncomingAttachments(incoming, attachmentsDir) {
  if (!incoming || incoming.length === 0) {
    return { saved: [], writtenPaths: [], emailAttachments: [] };
  }
  if (incoming.length > ATTACHMENT_MAX_FILES) {
    throw new Error(`You can attach up to ${ATTACHMENT_MAX_FILES} files per submission.`);
  }
  const safeBase = path2.resolve(attachmentsDir);
  if (!fs2.existsSync(safeBase)) {
    fs2.mkdirSync(safeBase, { recursive: true });
  }
  const saved = [];
  const writtenPaths = [];
  const emailAttachments = [];
  let totalBytes = 0;
  let totalEmailBytes = 0;
  try {
    for (const item of incoming) {
      const displayName = sanitizeDisplayFileName(item.fileName);
      const ext = path2.extname(displayName).toLowerCase();
      const rule = ALLOWED_ATTACHMENT_EXTS[ext];
      if (!rule) {
        throw new Error(`Unsupported attachment type for "${displayName}".`);
      }
      const cleanBase64 = item.dataBase64.replace(/^data:[^;]+;base64,/, "").replace(/\s+/g, "");
      const buf = Buffer.from(cleanBase64, "base64");
      if (buf.length === 0) {
        throw new Error(`Attachment "${displayName}" is empty.`);
      }
      if (buf.length > ATTACHMENT_MAX_FILE_BYTES) {
        throw new Error(`Attachment "${displayName}" exceeds the 4 MB file size limit.`);
      }
      totalBytes += buf.length;
      if (totalBytes > ATTACHMENT_MAX_TOTAL_BYTES) {
        throw new Error("Total attachment size exceeds the 12 MB limit.");
      }
      if (!verifyAttachmentSignature(ext, buf)) {
        throw new Error(`Attachment "${displayName}" does not match its declared file format.`);
      }
      const storedName = `att-${Date.now()}-${crypto2.randomBytes(8).toString("hex")}${ext}`;
      const targetPath = path2.resolve(safeBase, storedName);
      if (!targetPath.startsWith(safeBase + path2.sep)) {
        throw new Error("Invalid attachment destination.");
      }
      fs2.writeFileSync(targetPath, buf);
      writtenPaths.push(targetPath);
      saved.push({
        id: generateId("att"),
        fileName: displayName,
        mimeType: rule.mime,
        sizeBytes: buf.length,
        storedName,
        url: `/api/admin/attachments/${storedName}`
      });
      if (totalEmailBytes + buf.length <= EMAIL_ATTACHMENT_MAX_TOTAL_BYTES) {
        totalEmailBytes += buf.length;
        emailAttachments.push({
          filename: displayName,
          content: buf,
          contentType: rule.mime
        });
      }
    }
    return { saved, writtenPaths, emailAttachments };
  } catch (err) {
    cleanupAttachmentFiles(writtenPaths, safeBase);
    throw err;
  }
}
function redactErrorText(err) {
  const raw = err instanceof Error ? err.message : String(err ?? "Unknown error");
  let safe = raw.replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, "postgresql://[redacted]");
  const smtpPass = (process.env.SMTP_PASS || "").trim();
  if (smtpPass.length >= 4) {
    safe = safe.split(smtpPass).join("[redacted]");
  }
  const resendKey = (process.env.RESEND_API_KEY || "").trim();
  if (resendKey.length >= 4) {
    safe = safe.split(resendKey).join("[redacted]");
  }
  return safe;
}

// server/submissions.ts
async function dispatchAndRecordNeon(logDraft, emailSettings, deps, attachments) {
  const reservation = await reserveEmailLogInNeon(logDraft, deps.pool);
  if (!reservation.reserved || !reservation.log) {
    return {
      status: reservation.log?.status ?? "QUEUED",
      skippedDuplicate: true
    };
  }
  const dispatch = deps.dispatchFn ?? dispatchEmail;
  let result;
  try {
    result = await dispatch({
      settings: emailSettings,
      to: logDraft.to,
      cc: logDraft.cc,
      replyTo: logDraft.replyTo,
      subject: logDraft.subject,
      htmlBody: logDraft.htmlBody,
      attachments: logDraft.recipientRole === "INTERNAL" ? attachments : void 0
    });
  } catch (err) {
    result = {
      status: "FAILED",
      providerUsed: "unknown",
      errorMessage: err instanceof Error ? err.message : "Unexpected email dispatch error",
      attemptsUsed: 1
    };
  }
  await updateEmailLogResultInNeon(
    {
      logId: reservation.log.id,
      relatedType: logDraft.relatedType,
      relatedId: logDraft.relatedId,
      recipientRole: logDraft.recipientRole,
      status: result.status,
      providerUsed: result.providerUsed,
      providerMessageId: result.providerMessageId,
      errorMessage: result.errorMessage,
      attemptsUsed: result.attemptsUsed
    },
    deps.pool
  );
  return { status: result.status, skippedDuplicate: false };
}
async function dispatchAndRecordLocal(logDraft, emailSettings, deps, attachments) {
  const alreadyExists = logDraft.dedupeKey ? store.getState().emailLogs.find((l) => l.dedupeKey === logDraft.dedupeKey) : void 0;
  if (alreadyExists) {
    return { status: alreadyExists.status, skippedDuplicate: true };
  }
  const dispatch = deps.dispatchFn ?? dispatchEmail;
  let result;
  try {
    result = await dispatch({
      settings: emailSettings,
      to: logDraft.to,
      cc: logDraft.cc,
      replyTo: logDraft.replyTo,
      subject: logDraft.subject,
      htmlBody: logDraft.htmlBody,
      attachments: logDraft.recipientRole === "INTERNAL" ? attachments : void 0
    });
  } catch (err) {
    result = {
      status: "FAILED",
      providerUsed: "unknown",
      errorMessage: err instanceof Error ? err.message : "Unexpected email dispatch error",
      attemptsUsed: 1
    };
  }
  await store.mutate((draft) => {
    if (logDraft.dedupeKey && draft.emailLogs.some((l) => l.dedupeKey === logDraft.dedupeKey)) {
      return;
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    draft.emailLogs.unshift({
      id: generateId("eml"),
      ...logDraft,
      status: result.status,
      providerUsed: result.providerUsed,
      providerMessageId: result.providerMessageId,
      errorMessage: result.errorMessage,
      attempts: result.attemptsUsed,
      createdAt: now,
      lastAttemptAt: now,
      sentAt: result.status === "SENT" ? now : void 0
    });
    if (logDraft.relatedType === "QUOTATION") {
      const q = draft.quotations.find((x) => x.id === logDraft.relatedId);
      if (q) {
        if (logDraft.recipientRole === "CUSTOMER") q.ackEmailStatus = result.status;
        else q.emailStatus = result.status;
      }
    } else if (logDraft.relatedType === "ENQUIRY") {
      const e = draft.enquiries.find((x) => x.id === logDraft.relatedId);
      if (e) {
        if (logDraft.recipientRole === "CUSTOMER") e.ackEmailStatus = result.status;
        else e.emailStatus = result.status;
      }
    }
  });
  return { status: result.status, skippedDuplicate: false };
}
async function processRfqSubmission(params) {
  const deps = params.deps ?? {};
  const useNeon = deps.useNeon ?? isNeonConfigured();
  const state = store.getState();
  const mergedMap = /* @__PURE__ */ new Map();
  for (const item of params.input.items) {
    const key = `${item.productId}::${item.variantId || ""}`;
    const prev = mergedMap.get(key);
    if (prev) prev.quantity += item.quantity;
    else mergedMap.set(key, { ...item });
  }
  const snapshots = Array.from(mergedMap.values()).map((item) => {
    const prod = state.products.find((p) => p.id === item.productId && p.status === "PUBLISHED");
    if (!prod) {
      throw new Error("One or more selected products are no longer available.");
    }
    const cat = state.categories.find((c) => c.id === prod.categoryId);
    const variant = item.variantId ? prod.variants.find((v) => v.id === item.variantId) : void 0;
    return {
      productId: prod.id,
      productSlug: prod.slug,
      productName: prod.name,
      categoryName: cat?.name || "Catalogue",
      variantId: variant?.id,
      modelLabel: variant?.label,
      modelNumber: variant?.modelNumber || prod.modelNumber,
      sku: variant?.sku || prod.sku,
      quantity: item.quantity
    };
  });
  if (useNeon) {
    if (params.input.idempotencyKey) {
      const existing = await findQuotationByIdempotencyKey(params.input.idempotencyKey, deps.pool);
      if (existing) {
        return {
          quotation: existing,
          duplicate: true,
          emailStatus: existing.emailStatus,
          ackEmailStatus: existing.ackEmailStatus,
          storage: "neon"
        };
      }
    }
    const neonInput = {
      fullName: params.input.fullName,
      companyName: params.input.companyName,
      email: params.input.email,
      phone: params.input.phone,
      country: params.input.country,
      additionalRequirements: params.input.additionalRequirements,
      attachments: params.attachments,
      idempotencyKey: params.input.idempotencyKey,
      items: snapshots
    };
    const created = await createQuotationInNeon(neonInput, deps.pool);
    if (created.duplicate) {
      return {
        quotation: created.quotation,
        duplicate: true,
        emailStatus: created.quotation.emailStatus,
        ackEmailStatus: created.quotation.ackEmailStatus,
        storage: "neon"
      };
    }
    const internalDraft2 = buildQuotationEmailLog(created.quotation, params.emailSettings);
    const ackDraft2 = buildQuotationAcknowledgementEmailLog(created.quotation, params.emailSettings);
    const internalOutcome2 = await dispatchAndRecordNeon(
      internalDraft2,
      params.emailSettings,
      deps,
      params.emailAttachments
    );
    const ackOutcome2 = ackDraft2 ? await dispatchAndRecordNeon(ackDraft2, params.emailSettings, deps) : null;
    return {
      quotation: {
        ...created.quotation,
        emailStatus: internalOutcome2.status,
        ackEmailStatus: ackOutcome2?.status
      },
      duplicate: false,
      emailStatus: internalOutcome2.status,
      ackEmailStatus: ackOutcome2?.status,
      storage: "neon"
    };
  }
  const localResult = await store.mutate((draft) => {
    if (params.input.idempotencyKey) {
      const dup = draft.quotations.find((q) => q.idempotencyKey === params.input.idempotencyKey);
      if (dup) return { quotation: dup, duplicate: true };
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const referenceNumber = store.nextRfqReference(draft);
    const quotation = {
      id: generateId("rfq"),
      referenceNumber,
      fullName: params.input.fullName,
      companyName: params.input.companyName || void 0,
      email: params.input.email,
      phone: params.input.phone || void 0,
      country: params.input.country || void 0,
      additionalRequirements: params.input.additionalRequirements || void 0,
      attachments: params.attachments.length > 0 ? params.attachments : void 0,
      items: snapshots.map((s) => ({ id: generateId("qi"), ...s })),
      status: "NEW",
      internalNotes: [],
      statusHistory: [
        {
          id: generateId("sh"),
          fromStatus: "NONE",
          toStatus: "NEW",
          changedBy: "Customer Portal",
          note: "Quotation request submitted online.",
          changedAt: now
        }
      ],
      emailStatus: "QUEUED",
      idempotencyKey: params.input.idempotencyKey,
      createdAt: now,
      updatedAt: now
    };
    draft.quotations.unshift(quotation);
    return { quotation, duplicate: false };
  });
  if (localResult.duplicate) {
    return {
      quotation: localResult.quotation,
      duplicate: true,
      emailStatus: localResult.quotation.emailStatus,
      ackEmailStatus: localResult.quotation.ackEmailStatus,
      storage: "local"
    };
  }
  const internalDraft = buildQuotationEmailLog(localResult.quotation, params.emailSettings);
  const ackDraft = buildQuotationAcknowledgementEmailLog(localResult.quotation, params.emailSettings);
  const internalOutcome = await dispatchAndRecordLocal(
    internalDraft,
    params.emailSettings,
    deps,
    params.emailAttachments
  );
  const ackOutcome = ackDraft ? await dispatchAndRecordLocal(ackDraft, params.emailSettings, deps) : null;
  return {
    quotation: {
      ...localResult.quotation,
      emailStatus: internalOutcome.status,
      ackEmailStatus: ackOutcome?.status
    },
    duplicate: false,
    emailStatus: internalOutcome.status,
    ackEmailStatus: ackOutcome?.status,
    storage: "local"
  };
}
async function processEnquirySubmission(params) {
  const deps = params.deps ?? {};
  const useNeon = deps.useNeon ?? isNeonConfigured();
  const state = store.getState();
  const category = params.input.categoryId ? state.categories.find((c) => c.id === params.input.categoryId) : void 0;
  const product = params.input.productId ? state.products.find((p) => p.id === params.input.productId) : void 0;
  const service = params.input.serviceId ? state.services.find((s) => s.id === params.input.serviceId) : void 0;
  const resolvedCategoryId = category?.id || product?.categoryId;
  const resolvedCategoryName = category?.name || (product ? state.categories.find((c) => c.id === product.categoryId)?.name : void 0);
  if (useNeon) {
    if (params.input.idempotencyKey) {
      const existing = await findEnquiryByIdempotencyKey(params.input.idempotencyKey, deps.pool);
      if (existing) {
        return {
          enquiry: existing,
          duplicate: true,
          emailStatus: existing.emailStatus,
          ackEmailStatus: existing.ackEmailStatus,
          storage: "neon"
        };
      }
    }
    const neonInput = {
      enquiryType: params.input.enquiryType,
      fullName: params.input.fullName,
      companyName: params.input.companyName,
      email: params.input.email,
      phone: params.input.phone,
      country: params.input.country,
      categoryId: resolvedCategoryId,
      categoryName: resolvedCategoryName,
      productId: product?.id,
      productName: product?.name,
      serviceId: service?.id,
      serviceName: service?.title,
      searchTerm: params.input.searchTerm,
      message: params.input.message,
      attachments: params.attachments,
      idempotencyKey: params.input.idempotencyKey
    };
    const created = await createEnquiryInNeon(neonInput, deps.pool);
    if (created.duplicate) {
      return {
        enquiry: created.enquiry,
        duplicate: true,
        emailStatus: created.enquiry.emailStatus,
        ackEmailStatus: created.enquiry.ackEmailStatus,
        storage: "neon"
      };
    }
    const internalDraft2 = buildEnquiryEmailLog(created.enquiry, params.emailSettings);
    const ackDraft2 = buildEnquiryAcknowledgementEmailLog(created.enquiry, params.emailSettings);
    const internalOutcome2 = await dispatchAndRecordNeon(
      internalDraft2,
      params.emailSettings,
      deps,
      params.emailAttachments
    );
    const ackOutcome2 = ackDraft2 ? await dispatchAndRecordNeon(ackDraft2, params.emailSettings, deps) : null;
    return {
      enquiry: {
        ...created.enquiry,
        emailStatus: internalOutcome2.status,
        ackEmailStatus: ackOutcome2?.status
      },
      duplicate: false,
      emailStatus: internalOutcome2.status,
      ackEmailStatus: ackOutcome2?.status,
      storage: "neon"
    };
  }
  const localResult = await store.mutate((draft) => {
    if (params.input.idempotencyKey) {
      const dup = draft.enquiries.find((e) => e.idempotencyKey === params.input.idempotencyKey);
      if (dup) return { enquiry: dup, duplicate: true };
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const referenceNumber = store.nextEnquiryReference(draft);
    const enquiry = {
      id: generateId("enq"),
      referenceNumber,
      enquiryType: params.input.enquiryType,
      fullName: params.input.fullName,
      companyName: params.input.companyName || void 0,
      email: params.input.email,
      phone: params.input.phone || void 0,
      country: params.input.country || void 0,
      categoryId: resolvedCategoryId,
      categoryName: resolvedCategoryName,
      productId: product?.id,
      productName: product?.name,
      serviceId: service?.id,
      serviceName: service?.title,
      searchTerm: params.input.searchTerm || void 0,
      message: params.input.message,
      attachments: params.attachments.length > 0 ? params.attachments : void 0,
      status: "NEW",
      internalNotes: [],
      statusHistory: [
        {
          id: generateId("sh"),
          fromStatus: "NONE",
          toStatus: "NEW",
          changedBy: "Customer Portal",
          note: "Enquiry submitted online.",
          changedAt: now
        }
      ],
      emailStatus: "QUEUED",
      idempotencyKey: params.input.idempotencyKey,
      createdAt: now,
      updatedAt: now
    };
    draft.enquiries.unshift(enquiry);
    return { enquiry, duplicate: false };
  });
  if (localResult.duplicate) {
    return {
      enquiry: localResult.enquiry,
      duplicate: true,
      emailStatus: localResult.enquiry.emailStatus,
      ackEmailStatus: localResult.enquiry.ackEmailStatus,
      storage: "local"
    };
  }
  const internalDraft = buildEnquiryEmailLog(localResult.enquiry, params.emailSettings);
  const ackDraft = buildEnquiryAcknowledgementEmailLog(localResult.enquiry, params.emailSettings);
  const internalOutcome = await dispatchAndRecordLocal(
    internalDraft,
    params.emailSettings,
    deps,
    params.emailAttachments
  );
  const ackOutcome = ackDraft ? await dispatchAndRecordLocal(ackDraft, params.emailSettings, deps) : null;
  return {
    enquiry: {
      ...localResult.enquiry,
      emailStatus: internalOutcome.status,
      ackEmailStatus: ackOutcome?.status
    },
    duplicate: false,
    emailStatus: internalOutcome.status,
    ackEmailStatus: ackOutcome?.status,
    storage: "local"
  };
}

// server/vercelApp.ts
var ATTACHMENTS_DIR = path3.resolve(UPLOADS_DIR, "attachments");
function buildPublicBootstrap() {
  const state = store.getState();
  const publishedProducts = state.products.filter((p) => p.status === "PUBLISHED");
  const categories = state.categories.filter((c) => c.status === "PUBLISHED").sort((a, b) => a.displayOrder - b.displayOrder).map((cat) => ({
    ...cat,
    productCount: publishedProducts.filter((p) => p.categoryId === cat.id).length
  }));
  const services = state.services.filter((s) => s.status === "PUBLISHED").sort((a, b) => a.displayOrder - b.displayOrder);
  const banners = state.banners.filter((b) => b.status === "PUBLISHED").sort((a, b) => a.displayOrder - b.displayOrder);
  const navigation = state.navigation.filter((n) => n.visible).sort((a, b) => a.displayOrder - b.displayOrder);
  const pagesMap = {};
  for (const page of state.pages.filter((p) => p.status === "PUBLISHED")) {
    const { revisions: _rev, ...rest } = page;
    pagesMap[page.slug] = {
      ...rest,
      sections: [...rest.sections].filter((s) => s.visible).sort((a, b) => a.displayOrder - b.displayOrder)
    };
  }
  return {
    settings: {
      ...state.settings,
      footerCreditText: state.settings.footerCreditText ?? DEFAULT_FOOTER_CREDIT,
      partnersEyebrow: state.settings.partnersEyebrow ?? DEFAULT_PARTNERS_COPY.eyebrow,
      partnersHeadline: state.settings.partnersHeadline ?? DEFAULT_PARTNERS_COPY.headline,
      partnersDescription: state.settings.partnersDescription ?? DEFAULT_PARTNERS_COPY.description,
      whyChooseUsEyebrow: state.settings.whyChooseUsEyebrow ?? DEFAULT_WHY_CHOOSE_COPY.eyebrow,
      whyChooseUsHeadline: state.settings.whyChooseUsHeadline ?? DEFAULT_WHY_CHOOSE_COPY.headline,
      whyChooseUsDescription: state.settings.whyChooseUsDescription ?? DEFAULT_WHY_CHOOSE_COPY.description,
      quickConnect: resolveQuickConnect(state.settings.quickConnect)
    },
    theme: {
      ...state.theme,
      logoImageUrl: state.theme.logoImageUrl || DEFAULT_LOGO_URL,
      colorMode: state.theme.colorMode || "light"
    },
    navigation,
    banners,
    bannerConfig: state.bannerConfig,
    categories,
    services,
    pages: pagesMap
  };
}
var app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(express.json({ limit: "16mb" }));
app.use(antiIndexMiddleware);
app.use(botProtectionMiddleware);
app.use("/api/public", publicApiHeadersMiddleware);
var publicSearchLimit = createBoundedRateLimiter({
  keyPrefix: "vercel-pub-search",
  maxRequests: 90,
  windowMs: 60 * 1e3
});
var rfqLimit = createBoundedRateLimiter({
  keyPrefix: "vercel-rfq",
  maxRequests: 15,
  windowMs: 10 * 60 * 1e3
});
var enquiryLimit = createBoundedRateLimiter({
  keyPrefix: "vercel-enq",
  maxRequests: 20,
  windowMs: 10 * 60 * 1e3
});
app.get("/api/health", (_req, res) => {
  const emailSettings = resolveRuntimeEmailSettings(store.getState().emailSettings);
  const provider = resolveActiveProvider(emailSettings.provider);
  const smtp = resolveSmtpConfig();
  return res.json({
    ok: true,
    neonConfigured: isNeonConfigured(),
    smtpConfigured: Boolean(smtp && (!smtp.isGmail || smtp.user && smtp.pass)),
    emailProviderActive: provider.provider !== "none"
  });
});
app.get("/api/public/bootstrap", (_req, res) => {
  return res.json(buildPublicBootstrap());
});
app.get("/api/public/categories", (_req, res) => {
  const state = store.getState();
  const publishedProducts = state.products.filter((p) => p.status === "PUBLISHED");
  const categories = state.categories.filter((c) => c.status === "PUBLISHED").sort((a, b) => a.displayOrder - b.displayOrder).map((cat) => ({
    ...cat,
    productCount: publishedProducts.filter((p) => p.categoryId === cat.id).length
  }));
  return res.json({ categories });
});
app.get("/api/public/products", publicSearchLimit, (req, res) => {
  const state = store.getState();
  const search = String(req.query.q || "").trim().toLowerCase();
  const categorySlug = String(req.query.category || "").trim().toLowerCase();
  const sort = String(req.query.sort || "order");
  const featured = req.query.featured === "true";
  const catById = new Map(state.categories.filter((c) => c.status === "PUBLISHED").map((c) => [c.id, c]));
  let list = state.products.filter((p) => p.status === "PUBLISHED" && catById.has(p.categoryId));
  if (categorySlug && categorySlug !== "all") {
    const matchedCat = Array.from(catById.values()).find((c) => c.slug.toLowerCase() === categorySlug);
    list = matchedCat ? list.filter((p) => p.categoryId === matchedCat.id) : [];
  }
  if (featured) {
    list = list.filter((p) => p.featured);
  }
  if (search) {
    list = list.filter((p) => {
      const catName = catById.get(p.categoryId)?.name || "";
      const haystack = [
        p.name,
        p.shortName || "",
        ...p.acronyms || [],
        p.manufacturer || "",
        p.modelNumber || "",
        p.sku || "",
        p.shortDescription,
        catName,
        ...p.variants.flatMap((v) => [v.label, v.modelNumber || "", v.sku || ""])
      ].join(" ").toLowerCase();
      return haystack.includes(search);
    });
  }
  if (sort === "name_asc") {
    list = [...list].sort((a, b) => a.name.localeCompare(b.name));
  } else if (sort === "name_desc") {
    list = [...list].sort((a, b) => b.name.localeCompare(a.name));
  } else {
    list = [...list].sort((a, b) => {
      const ca = catById.get(a.categoryId)?.displayOrder ?? 99;
      const cb = catById.get(b.categoryId)?.displayOrder ?? 99;
      if (ca !== cb) return ca - cb;
      return a.displayOrder - b.displayOrder;
    });
  }
  const enriched = list.map((p) => ({
    ...p,
    categoryName: catById.get(p.categoryId)?.name || "",
    categorySlug: catById.get(p.categoryId)?.slug || ""
  }));
  return res.json({ products: enriched, total: enriched.length });
});
app.get("/api/public/products/:slug", (req, res) => {
  const state = store.getState();
  const product = state.products.find((p) => p.slug === req.params.slug && p.status === "PUBLISHED");
  if (!product) {
    return res.status(404).json({ error: "Product not found." });
  }
  const category = state.categories.find((c) => c.id === product.categoryId && c.status === "PUBLISHED");
  if (!category) {
    return res.status(404).json({ error: "Product category unavailable." });
  }
  const relatedProducts = state.products.filter((p) => p.status === "PUBLISHED" && product.relatedProductIds.includes(p.id) && p.id !== product.id).slice(0, 4).map((rp) => ({
    ...rp,
    categoryName: state.categories.find((c) => c.id === rp.categoryId)?.name || "",
    categorySlug: state.categories.find((c) => c.id === rp.categoryId)?.slug || ""
  }));
  return res.json({
    product: {
      ...product,
      categoryName: category.name,
      categorySlug: category.slug
    },
    relatedProducts
  });
});
app.get("/api/public/services", (_req, res) => {
  const services = store.getState().services.filter((s) => s.status === "PUBLISHED").sort((a, b) => a.displayOrder - b.displayOrder);
  return res.json({ services });
});
app.get("/api/public/services/:slug", (req, res) => {
  const service = store.getState().services.find((s) => s.slug === req.params.slug && s.status === "PUBLISHED");
  if (!service) return res.status(404).json({ error: "Service not found." });
  return res.json({ service });
});
app.post("/api/public/rfq", rfqLimit, async (req, res) => {
  const parsed = rfqSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || "Please check your quotation details.",
      issues: parsed.error.issues
    });
  }
  const input = parsed.data;
  if (isSpamSubmission(input)) {
    return res.status(400).json({ error: "Unable to verify submission. Please reload the page and try again." });
  }
  let writtenPaths = [];
  try {
    const attachmentResult = saveIncomingAttachments(input.attachments, ATTACHMENTS_DIR);
    writtenPaths = attachmentResult.writtenPaths;
    const emailSettings = resolveRuntimeEmailSettings(store.getState().emailSettings);
    const outcome = await processRfqSubmission({
      input: {
        fullName: input.fullName,
        companyName: input.companyName,
        email: input.email,
        phone: input.phone,
        country: input.country,
        additionalRequirements: input.additionalRequirements,
        idempotencyKey: input.idempotencyKey,
        items: input.items
      },
      attachments: attachmentResult.saved,
      emailAttachments: attachmentResult.emailAttachments,
      emailSettings
    });
    if (outcome.duplicate) {
      cleanupAttachmentFiles(writtenPaths, ATTACHMENTS_DIR);
      return res.status(200).json({
        referenceNumber: outcome.quotation.referenceNumber,
        quotation: outcome.quotation,
        emailStatus: outcome.emailStatus,
        ackEmailStatus: outcome.ackEmailStatus,
        duplicate: true
      });
    }
    return res.status(201).json({
      referenceNumber: outcome.quotation.referenceNumber,
      quotation: outcome.quotation,
      emailStatus: outcome.emailStatus,
      ackEmailStatus: outcome.ackEmailStatus
    });
  } catch (err) {
    cleanupAttachmentFiles(writtenPaths, ATTACHMENTS_DIR);
    const message = redactErrorText(err);
    const isClientError = message.includes("no longer available") || message.includes("attach up to") || message.includes("attachment") || message.includes("Attachment");
    if (!isClientError) {
      console.error("[api/public/rfq] Error:", message);
    }
    return res.status(isClientError ? 400 : 500).json({
      error: isClientError ? message : "Unable to process quotation request. Please try again shortly."
    });
  }
});
app.post("/api/public/enquiries", enquiryLimit, async (req, res) => {
  const parsed = enquirySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || "Please check your enquiry details.",
      issues: parsed.error.issues
    });
  }
  const input = parsed.data;
  if (isSpamSubmission(input)) {
    return res.status(400).json({ error: "Unable to verify submission. Please reload the page and try again." });
  }
  let writtenPaths = [];
  try {
    const attachmentResult = saveIncomingAttachments(input.attachments, ATTACHMENTS_DIR);
    writtenPaths = attachmentResult.writtenPaths;
    const emailSettings = resolveRuntimeEmailSettings(store.getState().emailSettings);
    const outcome = await processEnquirySubmission({
      input: {
        enquiryType: input.enquiryType,
        fullName: input.fullName,
        companyName: input.companyName,
        email: input.email,
        phone: input.phone,
        country: input.country,
        categoryId: input.categoryId,
        productId: input.productId,
        serviceId: input.serviceId,
        searchTerm: input.searchTerm,
        message: input.message,
        idempotencyKey: input.idempotencyKey
      },
      attachments: attachmentResult.saved,
      emailAttachments: attachmentResult.emailAttachments,
      emailSettings
    });
    if (outcome.duplicate) {
      cleanupAttachmentFiles(writtenPaths, ATTACHMENTS_DIR);
      return res.status(200).json({
        referenceNumber: outcome.enquiry.referenceNumber,
        enquiry: outcome.enquiry,
        emailStatus: outcome.emailStatus,
        ackEmailStatus: outcome.ackEmailStatus,
        duplicate: true
      });
    }
    return res.status(201).json({
      referenceNumber: outcome.enquiry.referenceNumber,
      enquiry: outcome.enquiry,
      emailStatus: outcome.emailStatus,
      ackEmailStatus: outcome.ackEmailStatus
    });
  } catch (err) {
    cleanupAttachmentFiles(writtenPaths, ATTACHMENTS_DIR);
    const message = redactErrorText(err);
    const isClientError = message.includes("attach up to") || message.includes("attachment") || message.includes("Attachment");
    if (!isClientError) {
      console.error("[api/public/enquiries] Error:", message);
    }
    return res.status(isClientError ? 400 : 500).json({
      error: isClientError ? message : "Unable to submit enquiry. Please try again shortly."
    });
  }
});
app.use("/api", (_req, res) => {
  return res.status(404).json({ error: "API endpoint not found." });
});
app.use((err, _req, res, _next) => {
  const status = typeof err === "object" && err !== null && "status" in err && Number.isInteger(err.status) ? Number(err.status) : 500;
  console.error("[api] Unhandled error:", redactErrorText(err));
  if (res.headersSent) return;
  return res.status(status >= 400 && status < 600 ? status : 500).json({
    error: status === 413 ? "Request payload is too large." : status === 400 ? "Invalid request body." : "Server error. Please try again shortly."
  });
});
var vercelApp_default = app;
export {
  vercelApp_default as default
};
