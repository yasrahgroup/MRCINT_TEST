// server/apiApp.ts
import "dotenv/config";
import crypto6 from "crypto";
import express from "express";
import fs4 from "fs";
import path4 from "path";
import { z as z2 } from "zod";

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
var DEFAULT_EMAIL_COLORS = {
  primary: "#C0392B",
  accent: "#C5A36A",
  text: "#282421",
  muted: "#645C54",
  background: "#FAF7F0",
  surface: "#FFFEFA",
  border: "#DED3C4"
};
function themeToEmailColors(theme) {
  return {
    primary: theme.primaryRed || DEFAULT_EMAIL_COLORS.primary,
    accent: theme.champagneGold || DEFAULT_EMAIL_COLORS.accent,
    text: "#282421",
    muted: "#645C54",
    background: theme.ivoryBg || DEFAULT_EMAIL_COLORS.background,
    surface: "#FFFEFA",
    border: theme.sandBg || DEFAULT_EMAIL_COLORS.border
  };
}
function defaultMailboxAddress(mailbox = "info") {
  const local = stripCrLf(mailbox).toLowerCase() || "info";
  return `${local}@mrcint.com`;
}
function resolveEmailColors(colors) {
  return { ...DEFAULT_EMAIL_COLORS, ...colors || {} };
}
function buildBrandedEmailHtml(params) {
  const c = resolveEmailColors(params.colors);
  const companyName = params.companyName?.trim() || "MRC International";
  const companyAddress = params.companyAddress?.trim() || "Suite 208, Ajman Freezone, Ajman \u2013 UAE";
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
        ${params.eyebrow ? `<div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:${c.accent};margin-bottom:8px;">${escapeHtml(params.eyebrow)}</div>` : ""}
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
function buildQuotationEmailLog(quotation, settings, branding) {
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
    nextSteps: `Reply directly to this email to respond to ${quotation.fullName} (${quotation.email}).`,
    ...branding || {}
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
function buildQuotationAcknowledgementEmailLog(quotation, settings, branding) {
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
    nextSteps: `Please quote reference ${quotation.referenceNumber} if you need to follow up. Our commercial team in Ajman, UAE will review your requirements and contact you shortly.`,
    ...branding || {}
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
function buildEnquiryEmailLog(enquiry, settings, branding) {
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
    nextSteps: `Reply directly to this email to respond to ${enquiry.fullName} (${enquiry.email}).`,
    ...branding || {}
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
function buildEnquiryAcknowledgementEmailLog(enquiry, settings, branding) {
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
    nextSteps: `Please quote reference ${enquiry.referenceNumber} if you need to follow up. Our team in Ajman, United Arab Emirates will get back to you shortly.`,
    ...branding || {}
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
function buildPasswordResetEmailHtml(params) {
  const c = resolveEmailColors(params.colors);
  const companyName = params.companyName?.trim() || "MRC International";
  const companyAddress = params.companyAddress?.trim() || "Suite 208, Ajman Freezone, Ajman \u2013 UAE";
  const safeUrl = stripCrLf(params.resetUrl);
  const greeting = params.userName?.trim() ? `Dear ${escapeHtml(params.userName.trim())},` : "Hello,";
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

// server/neonDb.ts
import { neon, neonConfig, Pool } from "@neondatabase/serverless";
import ws from "ws";
neonConfig.webSocketConstructor = ws;
var VALID_PG_PROTOCOLS = /* @__PURE__ */ new Set(["postgres:", "postgresql:"]);
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var poolInstance = null;
var poolConnectionUrl = null;
var httpPoolInstance = null;
var httpPoolConnectionUrl = null;
var schemaEnsuredForUrl = null;
var schemaEnsurePromise = null;
function formatDbErrorMessage(err) {
  let raw = "";
  if (err instanceof Error) {
    raw = err.message || err.name;
    const nested = err.cause;
    if (!raw && nested) {
      raw = formatDbErrorMessage(nested);
    }
  } else if (typeof err === "object" && err !== null) {
    const rec = err;
    if (typeof rec.message === "string" && rec.message.trim().length > 0) {
      raw = rec.message;
    } else if (rec.error && typeof rec.error === "object" && rec.error !== null) {
      const innerMsg = rec.error.message;
      if (typeof innerMsg === "string" && innerMsg.trim().length > 0) {
        raw = innerMsg;
      }
    }
    if (!raw && typeof rec.detail === "string" && rec.detail.trim().length > 0) {
      raw = rec.detail;
    }
    if (!raw && typeof rec.type === "string" && rec.type.trim().length > 0) {
      const targetUrl = rec.target && typeof rec.target === "object" && rec.target !== null && "url" in rec.target ? ` (${String(rec.target.url || "")})` : "";
      raw = `Connection ${rec.type}${targetUrl}`;
    }
    if (!raw) {
      try {
        raw = JSON.stringify(rec);
      } catch {
        raw = "Unknown database error";
      }
    }
  } else {
    raw = String(err ?? "Unknown database error");
  }
  let safe = raw.replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, "postgresql://[redacted]").replace(/wss?:\/\/[^\s'"]+/gi, "wss://[redacted]");
  const dbUrl = (process.env.DATABASE_URL || "").trim();
  if (dbUrl.length >= 12) {
    safe = safe.split(dbUrl).join("postgresql://[redacted]");
  }
  return safe || "Unknown database error";
}
function sanitizeErrorMessage(err) {
  return formatDbErrorMessage(err);
}
function extractErrorCode(err) {
  if (typeof err === "object" && err !== null) {
    if ("code" in err && err.code) {
      return String(err.code);
    }
    if ("cause" in err) {
      return extractErrorCode(err.cause);
    }
  }
  return "";
}
function isPgSqlError(err) {
  const code = extractErrorCode(err);
  return /^[0-9A-Z]{5}$/.test(code) && code !== "ETIMEDOUT";
}
function describeDbErrorHint(err) {
  const code = extractErrorCode(err);
  const msg = formatDbErrorMessage(err).toLowerCase();
  if (code === "28P01" || msg.includes("password authentication failed")) {
    return "Database authentication failed. Verify DATABASE_URL username and password.";
  }
  if (code === "3D000" || msg.includes("database") && msg.includes("does not exist")) {
    return "Database name not found. Verify the database path in DATABASE_URL.";
  }
  if (code === "42703") {
    return "Database schema is missing expected columns. Re-run database/schema.sql in Neon SQL Editor.";
  }
  if (code === "42P01" || msg.includes("does not exist")) {
    return "Required database tables are missing. Run database/schema.sql in Neon SQL Editor.";
  }
  if (code === "42501" || msg.includes("permission denied")) {
    return "Database user lacks required permissions on the tables or schema.";
  }
  if (code === "ENOTFOUND" || code === "ECONNREFUSED" || code === "ETIMEDOUT" || msg.includes("fetch failed") || msg.includes("connection error") || msg.includes("tunnel") || msg.includes("502") || msg.includes("503")) {
    return "Unable to reach the Neon database server. Check DATABASE_URL host, SSL settings, and network access.";
  }
  if (msg.includes("not configured") || msg.includes("invalid")) {
    return "DATABASE_URL is missing or malformed. Set a valid postgresql:// connection string.";
  }
  return "Check server logs and verify DATABASE_URL points to a reachable Neon database.";
}
function logDbError(context, err) {
  const code = extractErrorCode(err);
  console.error(`[neon-db] ${context}${code ? ` (code=${code})` : ""}: ${sanitizeErrorMessage(err)}`);
}
function isUniqueViolation(err) {
  return extractErrorCode(err) === "23505";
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
  let raw = (process.env.DATABASE_URL || "").trim();
  if (raw.startsWith('"') && raw.endsWith('"') || raw.startsWith("'") && raw.endsWith("'")) {
    raw = raw.slice(1, -1).trim();
  }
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
function getNeonHttpPool() {
  const url = getDatabaseUrl();
  if (!url) {
    throw new Error("Neon PostgreSQL DATABASE_URL is not configured or invalid.");
  }
  if (!httpPoolInstance || httpPoolConnectionUrl !== url) {
    const sql = neon(url, { fullResults: true });
    const httpClient = {
      async query(text, values) {
        const res = await sql.query(text, values ?? []);
        return {
          rows: Array.isArray(res?.rows) ? res.rows : [],
          rowCount: typeof res?.rowCount === "number" ? res.rowCount : null
        };
      },
      release() {
      }
    };
    httpPoolInstance = {
      query: httpClient.query,
      async connect() {
        return httpClient;
      },
      async end() {
      }
    };
    httpPoolConnectionUrl = url;
    schemaEnsuredForUrl = null;
    schemaEnsurePromise = null;
  }
  return httpPoolInstance;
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
  const isDefaultHttpPool = pool === httpPoolInstance;
  if (isDefaultHttpPool) {
    try {
      const wsPool = getNeonPool();
      const wsClient = await wsPool.connect();
      try {
        await wsClient.query("BEGIN");
        const result = await fn(wsClient);
        await wsClient.query("COMMIT");
        return result;
      } catch (err) {
        try {
          await wsClient.query("ROLLBACK");
        } catch {
        }
        throw err;
      } finally {
        wsClient.release();
      }
    } catch (err) {
      if (isPgSqlError(err)) {
        throw err;
      }
      logDbError("WebSocket Pool transaction unavailable; falling back to Neon HTTP driver", err);
      const httpClient = await pool.connect();
      return await fn(httpClient);
    }
  }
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
var EMAIL_LOG_REQUIRED_COLUMNS = {
  related_type: "VARCHAR(20)",
  related_id: "VARCHAR(64)",
  reference_number: "VARCHAR(32)",
  recipients: "TEXT[]",
  cc: "TEXT[] NOT NULL DEFAULT '{}'",
  reply_to: "VARCHAR(180)",
  html_body: "TEXT",
  provider_used: "VARCHAR(32)",
  error_message: "TEXT"
};
async function ensureEmailDeliveryLogColumns(pool) {
  try {
    const res = await pool.query(
      `SELECT column_name, data_type, column_default
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'email_delivery_logs'`
    );
    if (res.rows.length === 0) return;
    const byName = new Map(res.rows.map((r) => [r.column_name, r]));
    for (const [col, type] of Object.entries(EMAIL_LOG_REQUIRED_COLUMNS)) {
      if (!byName.has(col)) {
        await pool.query(`ALTER TABLE email_delivery_logs ADD COLUMN IF NOT EXISTS ${col} ${type}`);
      }
    }
    const idCol = byName.get("id");
    if (idCol && idCol.data_type === "text" && !idCol.column_default) {
      await pool.query(`ALTER TABLE email_delivery_logs ALTER COLUMN id SET DEFAULT gen_random_uuid()::text`);
    }
  } catch (err) {
    logDbError("ensureEmailDeliveryLogColumns failed", err);
  }
}
async function coreTablesExist(pool) {
  try {
    const res = await pool.query(
      `SELECT
         to_regclass('public.customers') AS customers,
         to_regclass('public.submission_counters') AS counters,
         to_regclass('public.enquiries') AS enquiries,
         to_regclass('public.quotation_requests') AS quotations,
         to_regclass('public.quotation_items') AS quotation_items,
         to_regclass('public.internal_notes') AS internal_notes,
         to_regclass('public.status_history') AS status_history,
         to_regclass('public.email_delivery_logs') AS email_logs`
    );
    const row = res.rows[0];
    if (!row) return false;
    return Boolean(
      row.customers && row.counters && row.enquiries && row.quotations && row.quotation_items && row.internal_notes && row.status_history && row.email_logs
    );
  } catch (err) {
    const code = extractErrorCode(err);
    if (!code || code === "28P01" || code === "3D000" || !isPgSqlError(err)) {
      throw err;
    }
    return false;
  }
}
async function runBootstrapStatements(pool) {
  for (const stmt of BOOTSTRAP_SCHEMA_STATEMENTS) {
    if (stmt.startsWith("CREATE EXTENSION")) {
      try {
        await pool.query(stmt);
      } catch (err) {
        const code = extractErrorCode(err);
        if (code === "42501" || code === "0A000" || code === "58P01") {
          logDbError("Optional pgcrypto extension unavailable; continuing", err);
          continue;
        }
        throw err;
      }
      continue;
    }
    await pool.query(stmt);
  }
}
async function ensureSubmissionsSchema(poolOverride) {
  if (poolOverride) {
    await runBootstrapStatements(poolOverride);
    return;
  }
  const url = getDatabaseUrl();
  if (!url) return;
  if (schemaEnsuredForUrl === url) return;
  if (schemaEnsurePromise) return schemaEnsurePromise;
  const pool = getNeonHttpPool();
  schemaEnsurePromise = (async () => {
    try {
      const exists = await coreTablesExist(pool);
      if (!exists) {
        await runBootstrapStatements(pool);
      }
      await ensureEmailDeliveryLogColumns(pool);
      schemaEnsuredForUrl = url;
    } catch (err) {
      logDbError("ensureSubmissionsSchema failed", err);
      throw err;
    } finally {
      schemaEnsurePromise = null;
    }
  })();
  return schemaEnsurePromise;
}
async function resolvePool(poolOverride) {
  if (poolOverride) return poolOverride;
  await ensureSubmissionsSchema();
  return getNeonHttpPool();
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
function mapCustomerRow(row) {
  return {
    id: String(row.id),
    email: String(row.email),
    fullName: String(row.full_name),
    companyName: toOptionalString(row.company_name),
    phone: toOptionalString(row.phone),
    country: toOptionalString(row.country),
    enquiryCount: Number(row.enquiry_count ?? 0),
    quotationCount: Number(row.quotation_count ?? 0),
    lastSubmissionAt: toOptionalIsoString(row.last_submission_at),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at)
  };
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
    if (log.dedupeKey) {
      const existing = await pool.query(
        `SELECT * FROM email_delivery_logs WHERE dedupe_key = $1 LIMIT 1`,
        [log.dedupeKey]
      );
      if (existing.rows[0]) {
        return { reserved: false, log: mapEmailLogRow(existing.rows[0]) };
      }
    }
    const res = await pool.query(
      `INSERT INTO email_delivery_logs (
         related_type, related_id, reference_number, recipient_role, dedupe_key,
         recipients, cc, reply_to, subject, html_body, status, provider_used,
         attempts, created_at, last_attempt_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'QUEUED','pending',0,NOW(),NOW())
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
    return { reserved: false, log: null };
  } catch (err) {
    if (log.dedupeKey && isUniqueViolation(err)) {
      const existing = await pool.query(
        `SELECT * FROM email_delivery_logs WHERE dedupe_key = $1 LIMIT 1`,
        [log.dedupeKey]
      );
      if (existing.rows[0]) {
        return { reserved: false, log: mapEmailLogRow(existing.rows[0]) };
      }
      return { reserved: false, log: null };
    }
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
             sent_at = CASE WHEN $2::varchar = 'SENT' THEN NOW() ELSE sent_at END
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
async function listEnquiriesFromNeon(filters, poolOverride) {
  const pool = await resolvePool(poolOverride);
  try {
    const clauses = [];
    const values = [];
    if (filters?.type && filters.type !== "ALL") {
      values.push(filters.type);
      clauses.push(`enquiry_type = $${values.length}`);
    }
    if (filters?.status && filters.status !== "ALL") {
      values.push(filters.status);
      clauses.push(`status = $${values.length}`);
    }
    if (filters?.search && filters.search.trim().length > 0) {
      values.push(`%${filters.search.trim()}%`);
      const p = `$${values.length}`;
      clauses.push(
        `(reference_number ILIKE ${p} OR full_name ILIKE ${p} OR COALESCE(company_name,'') ILIKE ${p} OR email ILIKE ${p} OR COALESCE(product_name_snapshot,'') ILIKE ${p} OR COALESCE(service_name_snapshot,'') ILIKE ${p} OR COALESCE(message,'') ILIKE ${p})`
      );
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const res = await pool.query(
      `SELECT * FROM enquiries ${where} ORDER BY created_at DESC LIMIT 500`,
      values
    );
    return await Promise.all(res.rows.map((r) => hydrateEnquiry(pool, r)));
  } catch (err) {
    logDbError("listEnquiriesFromNeon failed", err);
    throw new Error("Unable to retrieve enquiries.", { cause: err });
  }
}
async function listQuotationsFromNeon(filters, poolOverride) {
  const pool = await resolvePool(poolOverride);
  try {
    const clauses = [];
    const values = [];
    if (filters?.status && filters.status !== "ALL") {
      values.push(filters.status);
      clauses.push(`status = $${values.length}`);
    }
    if (filters?.search && filters.search.trim().length > 0) {
      values.push(`%${filters.search.trim()}%`);
      const p = `$${values.length}`;
      clauses.push(
        `(reference_number ILIKE ${p} OR full_name ILIKE ${p} OR COALESCE(company_name,'') ILIKE ${p} OR email ILIKE ${p} OR EXISTS (SELECT 1 FROM quotation_items qi WHERE qi.quotation_id = quotation_requests.id AND qi.product_name_snapshot ILIKE ${p}))`
      );
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const res = await pool.query(
      `SELECT * FROM quotation_requests ${where} ORDER BY created_at DESC LIMIT 500`,
      values
    );
    return await Promise.all(res.rows.map((r) => hydrateQuotation(pool, r)));
  } catch (err) {
    logDbError("listQuotationsFromNeon failed", err);
    throw new Error("Unable to retrieve quotations.", { cause: err });
  }
}
async function listCustomersFromNeon(search, poolOverride) {
  const pool = await resolvePool(poolOverride);
  try {
    const hasSearch = Boolean(search && search.trim().length > 0);
    const res = await pool.query(
      hasSearch ? `SELECT * FROM customers
           WHERE email ILIKE $1 OR full_name ILIKE $1 OR COALESCE(company_name,'') ILIKE $1 OR COALESCE(phone,'') ILIKE $1
           ORDER BY COALESCE(last_submission_at, updated_at) DESC
           LIMIT 500` : `SELECT * FROM customers
           ORDER BY COALESCE(last_submission_at, updated_at) DESC
           LIMIT 500`,
      hasSearch ? [`%${search.trim()}%`] : []
    );
    return res.rows.map(mapCustomerRow);
  } catch (err) {
    logDbError("listCustomersFromNeon failed", err);
    throw new Error("Unable to retrieve customer records.", { cause: err });
  }
}
async function listEmailLogsFromNeon(poolOverride) {
  const pool = await resolvePool(poolOverride);
  try {
    const res = await pool.query(
      `SELECT * FROM email_delivery_logs ORDER BY created_at DESC LIMIT 500`
    );
    return res.rows.map(mapEmailLogRow);
  } catch (err) {
    logDbError("listEmailLogsFromNeon failed", err);
    throw new Error("Unable to retrieve email delivery logs.", { cause: err });
  }
}
async function getEmailLogByIdFromNeon(id, poolOverride) {
  if (!isUuid(id)) return null;
  const pool = await resolvePool(poolOverride);
  try {
    const res = await pool.query(
      `SELECT * FROM email_delivery_logs WHERE id = $1 LIMIT 1`,
      [id]
    );
    return res.rows[0] ? mapEmailLogRow(res.rows[0]) : null;
  } catch (err) {
    logDbError("getEmailLogByIdFromNeon failed", err);
    throw new Error("Unable to retrieve email delivery log.", { cause: err });
  }
}
async function findAttachmentInNeon(storedName, poolOverride) {
  const pool = await resolvePool(poolOverride);
  try {
    const pattern = JSON.stringify([{ storedName }]);
    const [enqRes, qRes] = await Promise.all([
      pool.query(
        `SELECT attachments FROM enquiries WHERE attachments @> $1::jsonb LIMIT 1`,
        [pattern]
      ),
      pool.query(
        `SELECT attachments FROM quotation_requests WHERE attachments @> $1::jsonb LIMIT 1`,
        [pattern]
      )
    ]);
    for (const row of [...enqRes.rows, ...qRes.rows]) {
      const match = parseJsonArray(row.attachments).find((a) => a.storedName === storedName);
      if (match) return match;
    }
    return null;
  } catch (err) {
    logDbError("findAttachmentInNeon failed", err);
    return null;
  }
}
async function getSubmissionAttachmentsFromNeon(relatedType, relatedId, poolOverride) {
  if (relatedType === "TEST" || !isUuid(relatedId)) return [];
  const pool = await resolvePool(poolOverride);
  try {
    const table = relatedType === "ENQUIRY" ? "enquiries" : "quotation_requests";
    const res = await pool.query(
      `SELECT attachments FROM ${table} WHERE id = $1 LIMIT 1`,
      [relatedId]
    );
    return parseJsonArray(res.rows[0]?.attachments);
  } catch (err) {
    logDbError("getSubmissionAttachmentsFromNeon failed", err);
    return [];
  }
}
async function updateEnquiryInNeon(id, patch, actorName, poolOverride) {
  if (!isUuid(id)) return null;
  const pool = await resolvePool(poolOverride);
  try {
    return await withTransaction(pool, async (client) => {
      const existing = await client.query(
        `SELECT * FROM enquiries WHERE id = $1 LIMIT 1`,
        [id]
      );
      if (!existing.rows[0]) return null;
      const currentStatus = String(existing.rows[0].status);
      const nextStatus = patch.status || currentStatus;
      const nextAssigned = patch.assignedUserId !== void 0 ? isUuid(patch.assignedUserId) ? patch.assignedUserId : null : existing.rows[0].assigned_user_id;
      const nextFollowUp = patch.followUpDate !== void 0 ? patch.followUpDate || null : existing.rows[0].follow_up_date;
      const updated = await client.query(
        `UPDATE enquiries
         SET status = $2,
             assigned_user_id = $3,
             follow_up_date = $4,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [id, nextStatus, nextAssigned, nextFollowUp]
      );
      if (patch.status && patch.status !== currentStatus) {
        await client.query(
          `INSERT INTO status_history (entity_type, entity_id, from_status, to_status, changed_by, changed_at)
           VALUES ('ENQUIRY', $1, $2, $3, $4, NOW())`,
          [id, currentStatus, patch.status, actorName]
        );
      }
      if (patch.noteText) {
        await client.query(
          `INSERT INTO internal_notes (entity_type, entity_id, author_name, note_text, created_at)
           VALUES ('ENQUIRY', $1, $2, $3, NOW())`,
          [id, actorName, patch.noteText]
        );
      }
      return await hydrateEnquiry(client, updated.rows[0]);
    });
  } catch (err) {
    logDbError("updateEnquiryInNeon failed", err);
    throw new Error("Unable to update enquiry record.", { cause: err });
  }
}
async function updateQuotationInNeon(id, patch, actorName, poolOverride) {
  if (!isUuid(id)) return null;
  const pool = await resolvePool(poolOverride);
  try {
    return await withTransaction(pool, async (client) => {
      const existing = await client.query(
        `SELECT * FROM quotation_requests WHERE id = $1 LIMIT 1`,
        [id]
      );
      if (!existing.rows[0]) return null;
      const currentStatus = String(existing.rows[0].status);
      const nextStatus = patch.status || currentStatus;
      const nextAssigned = patch.assignedUserId !== void 0 ? isUuid(patch.assignedUserId) ? patch.assignedUserId : null : existing.rows[0].assigned_user_id;
      const nextFollowUp = patch.followUpDate !== void 0 ? patch.followUpDate || null : existing.rows[0].follow_up_date;
      const updated = await client.query(
        `UPDATE quotation_requests
         SET status = $2,
             assigned_user_id = $3,
             follow_up_date = $4,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [id, nextStatus, nextAssigned, nextFollowUp]
      );
      if (patch.status && patch.status !== currentStatus) {
        await client.query(
          `INSERT INTO status_history (entity_type, entity_id, from_status, to_status, changed_by, changed_at)
           VALUES ('QUOTATION', $1, $2, $3, $4, NOW())`,
          [id, currentStatus, patch.status, actorName]
        );
      }
      if (patch.noteText) {
        await client.query(
          `INSERT INTO internal_notes (entity_type, entity_id, author_name, note_text, created_at)
           VALUES ('QUOTATION', $1, $2, $3, NOW())`,
          [id, actorName, patch.noteText]
        );
      }
      return await hydrateQuotation(client, updated.rows[0]);
    });
  } catch (err) {
    logDbError("updateQuotationInNeon failed", err);
    throw new Error("Unable to update quotation record.", { cause: err });
  }
}

// server/submissionHelpers.ts
import crypto3 from "crypto";
import fs2 from "fs";
import path2 from "path";
import { z } from "zod";

// server/store.ts
import crypto2 from "crypto";
import fs from "fs";
import os from "os";
import path from "path";

// server/neonCms.ts
import crypto from "crypto";
var CMS_COLLECTIONS = [
  "users",
  "categories",
  "products",
  "services",
  "banners",
  "pages",
  "navigation",
  "media"
];
var BOOTSTRAP_CMS_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS cms_singletons (
    key VARCHAR(80) PRIMARY KEY,
    data JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS cms_records (
    collection VARCHAR(40) NOT NULL,
    record_id VARCHAR(120) NOT NULL,
    slug VARCHAR(200),
    status VARCHAR(24),
    display_order INT NOT NULL DEFAULT 0,
    data JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (collection, record_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cms_records_collection_order ON cms_records(collection, status, display_order)`,
  `CREATE INDEX IF NOT EXISTS idx_cms_records_collection_slug ON cms_records(collection, slug)`,
  `CREATE TABLE IF NOT EXISTS cms_sessions (
    token_hash VARCHAR(128) PRIMARY KEY,
    user_id VARCHAR(120) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cms_sessions_expires_at ON cms_sessions(expires_at)`,
  `CREATE INDEX IF NOT EXISTS idx_cms_sessions_user_id ON cms_sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS cms_audit_logs (
    id VARCHAR(120) PRIMARY KEY,
    actor_name VARCHAR(120) NOT NULL,
    actor_email VARCHAR(180) NOT NULL,
    actor_role VARCHAR(40) NOT NULL,
    action VARCHAR(40) NOT NULL,
    entity_type VARCHAR(40) NOT NULL,
    entity_id VARCHAR(120),
    summary TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cms_audit_logs_created_at ON cms_audit_logs(created_at DESC)`
];
var cmsSchemaEnsuredForUrl = null;
var cmsSchemaPromise = null;
var cmsAuditHasLegacyResourceCols = false;
function extractCode(err) {
  if (typeof err === "object" && err !== null) {
    if ("code" in err && err.code) {
      return String(err.code);
    }
    if ("cause" in err) {
      return extractCode(err.cause);
    }
  }
  return "";
}
function isPgSqlError2(err) {
  const code = extractCode(err);
  return /^[0-9A-Z]{5}$/.test(code) && code !== "ETIMEDOUT";
}
async function cmsCoreTablesExist(pool) {
  try {
    const res = await pool.query(
      `SELECT
         to_regclass('public.cms_singletons') AS singletons,
         to_regclass('public.cms_records') AS records,
         to_regclass('public.cms_sessions') AS sessions,
         to_regclass('public.cms_audit_logs') AS audit_logs`
    );
    const row = res.rows[0];
    if (!row) return false;
    return Boolean(row.singletons && row.records && row.sessions && row.audit_logs);
  } catch (err) {
    const code = extractCode(err);
    if (!code || code === "28P01" || code === "3D000" || !isPgSqlError2(err)) {
      throw err;
    }
    return false;
  }
}
async function ensureCmsCompatibilityColumns(pool) {
  const colRes = await pool.query(
    `SELECT table_name, column_name
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name IN ('cms_sessions', 'cms_audit_logs')`
  );
  const colsByTable = /* @__PURE__ */ new Map();
  for (const row of colRes.rows) {
    const t = String(row.table_name);
    if (!colsByTable.has(t)) colsByTable.set(t, /* @__PURE__ */ new Set());
    colsByTable.get(t).add(String(row.column_name));
  }
  const sessionCols = colsByTable.get("cms_sessions") || /* @__PURE__ */ new Set();
  if (!sessionCols.has("last_activity_at")) {
    await pool.query(
      `ALTER TABLE cms_sessions ADD COLUMN IF NOT EXISTS last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
    );
  }
  const fkRes = await pool.query(
    `SELECT c.conname
     FROM pg_constraint c
     WHERE c.conrelid = to_regclass('public.cms_sessions')
       AND c.contype = 'f'
       AND c.confrelid IS DISTINCT FROM to_regclass('public.cms_records')`
  );
  for (const row of fkRes.rows) {
    const conName = String(row.conname || "");
    if (/^[a-zA-Z0-9_]+$/.test(conName)) {
      await pool.query(`ALTER TABLE cms_sessions DROP CONSTRAINT IF EXISTS "${conName}"`);
    }
  }
  const auditCols = colsByTable.get("cms_audit_logs") || /* @__PURE__ */ new Set();
  const hasResourceCols = auditCols.has("resource_type") && auditCols.has("resource_id");
  cmsAuditHasLegacyResourceCols = hasResourceCols;
  if (!auditCols.has("entity_type")) {
    await pool.query(
      `ALTER TABLE cms_audit_logs ADD COLUMN IF NOT EXISTS entity_type VARCHAR(40) NOT NULL DEFAULT 'SYSTEM'`
    );
  }
  if (!auditCols.has("entity_id")) {
    await pool.query(
      `ALTER TABLE cms_audit_logs ADD COLUMN IF NOT EXISTS entity_id VARCHAR(120)`
    );
  }
  if (hasResourceCols && !auditCols.has("entity_type")) {
    await pool.query(
      `UPDATE cms_audit_logs
       SET entity_type = COALESCE(NULLIF(resource_type, ''), 'SYSTEM'),
           entity_id = COALESCE(entity_id, resource_id)
       WHERE entity_type = 'SYSTEM' AND resource_type IS NOT NULL`
    );
  }
}
async function ensureCmsSchema(poolOverride) {
  if (poolOverride) {
    for (const stmt of BOOTSTRAP_CMS_STATEMENTS) {
      await poolOverride.query(stmt);
    }
    return;
  }
  const url = getDatabaseUrl();
  if (!url) return;
  if (cmsSchemaEnsuredForUrl === url) return;
  if (cmsSchemaPromise) return cmsSchemaPromise;
  const pool = getNeonHttpPool();
  cmsSchemaPromise = (async () => {
    try {
      const exists = await cmsCoreTablesExist(pool);
      if (!exists) {
        for (const stmt of BOOTSTRAP_CMS_STATEMENTS) {
          await pool.query(stmt);
        }
      }
      await ensureCmsCompatibilityColumns(pool);
      cmsSchemaEnsuredForUrl = url;
    } catch (err) {
      console.error(`[neon-cms] ensureCmsSchema failed: ${formatDbErrorMessage(err)}`);
      throw err;
    } finally {
      cmsSchemaPromise = null;
    }
  })();
  return cmsSchemaPromise;
}
async function insertAuditLogRow(client, log, useLegacyResourceCols) {
  const actorName = log.actorName || "System";
  const actorEmail = log.actorEmail || "";
  const actorRole = log.actorRole || "";
  const action = log.action || "EVENT";
  const entityType = log.entityType || "SYSTEM";
  const summary = log.summary || "";
  const createdAt = log.createdAt || (/* @__PURE__ */ new Date()).toISOString();
  if (useLegacyResourceCols) {
    await client.query(
      `INSERT INTO cms_audit_logs (id, actor_name, actor_email, actor_role, action, entity_type, entity_id, resource_type, resource_id, summary, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::timestamptz)
       ON CONFLICT (id) DO NOTHING`,
      [
        log.id,
        actorName,
        actorEmail,
        actorRole,
        action,
        entityType,
        log.entityId || null,
        entityType,
        log.entityId || "",
        summary,
        createdAt
      ]
    );
    return;
  }
  await client.query(
    `INSERT INTO cms_audit_logs (id, actor_name, actor_email, actor_role, action, entity_type, entity_id, summary, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::timestamptz)
     ON CONFLICT (id) DO NOTHING`,
    [
      log.id,
      actorName,
      actorEmail,
      actorRole,
      action,
      entityType,
      log.entityId || null,
      summary,
      createdAt
    ]
  );
}
function getRecordMeta(collection, item) {
  const rec = item;
  const id = String(rec.id || "");
  const slug = typeof rec.slug === "string" && rec.slug.trim() ? rec.slug.trim() : null;
  const status = typeof rec.status === "string" ? rec.status : collection === "users" ? rec.active === false ? "INACTIVE" : "ACTIVE" : collection === "navigation" ? rec.visible === false ? "HIDDEN" : "VISIBLE" : null;
  const displayOrder = typeof rec.displayOrder === "number" && Number.isFinite(rec.displayOrder) ? Math.trunc(rec.displayOrder) : 0;
  return { id, slug, status, displayOrder };
}
function getCollectionArray(state, collection) {
  return state[collection];
}
function extractSingletons(state) {
  return {
    meta: state.meta,
    banner_config: state.bannerConfig,
    theme: state.theme,
    settings: state.settings,
    email_settings: state.emailSettings
  };
}
function parseJsonValue(val, fallback) {
  if (val === null || val === void 0) return fallback;
  if (typeof val === "string") {
    try {
      return JSON.parse(val);
    } catch {
      return fallback;
    }
  }
  return val;
}
function newRevisionId() {
  return `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
}
async function upsertSingleton(client, key, data) {
  await client.query(
    `INSERT INTO cms_singletons (key, data, updated_at)
     VALUES ($1, $2::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE
     SET data = EXCLUDED.data, updated_at = NOW()`,
    [key, JSON.stringify(data)]
  );
}
async function upsertRecord(client, collection, item) {
  const { id, slug, status, displayOrder } = getRecordMeta(collection, item);
  if (!id) return;
  await client.query(
    `INSERT INTO cms_records (collection, record_id, slug, status, display_order, data, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, NOW())
     ON CONFLICT (collection, record_id) DO UPDATE
     SET slug = EXCLUDED.slug,
         status = EXCLUDED.status,
         display_order = EXCLUDED.display_order,
         data = EXCLUDED.data,
         updated_at = NOW()`,
    [collection, id, slug, status, displayOrder, JSON.stringify(item)]
  );
}
async function migrateSeedStateToNeonIfNeeded(seedState, poolOverride) {
  const pool = poolOverride || getNeonHttpPool();
  await ensureCmsSchema(poolOverride);
  const markerRes = await pool.query(
    `SELECT data FROM cms_singletons WHERE key = 'migration_v1' LIMIT 1`
  );
  if (markerRes.rows.length > 0) {
    const revRes = await pool.query(
      `SELECT data FROM cms_singletons WHERE key = 'revision' LIMIT 1`
    );
    const revObj = parseJsonValue(revRes.rows[0]?.data, {});
    return { migrated: false, revision: revObj.rev || "0" };
  }
  const existingCountsRes = await pool.query(
    `SELECT collection, COUNT(*)::int AS cnt FROM cms_records GROUP BY collection`
  );
  const existingCounts = /* @__PURE__ */ new Map();
  for (const row of existingCountsRes.rows) {
    existingCounts.set(String(row.collection), Number(row.cnt || 0));
  }
  const revision = newRevisionId();
  await withTransaction(pool, async (client) => {
    const singletons = extractSingletons(seedState);
    for (const [key, data] of Object.entries(singletons)) {
      await client.query(
        `INSERT INTO cms_singletons (key, data, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (key) DO NOTHING`,
        [key, JSON.stringify(data)]
      );
    }
    for (const collection of CMS_COLLECTIONS) {
      if ((existingCounts.get(collection) || 0) > 0) continue;
      for (const item of getCollectionArray(seedState, collection)) {
        const { id, slug, status, displayOrder } = getRecordMeta(collection, item);
        if (!id) continue;
        await client.query(
          `INSERT INTO cms_records (collection, record_id, slug, status, display_order, data, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb, NOW())
           ON CONFLICT (collection, record_id) DO NOTHING`,
          [collection, id, slug, status, displayOrder, JSON.stringify(item)]
        );
      }
    }
    const useLegacy = !poolOverride && cmsAuditHasLegacyResourceCols;
    for (const log of seedState.auditLogs.slice(0, 100)) {
      await insertAuditLogRow(client, log, useLegacy);
    }
    await client.query(
      `INSERT INTO cms_singletons (key, data, updated_at)
       VALUES ('migration_v1', $1::jsonb, NOW())
       ON CONFLICT (key) DO NOTHING`,
      [JSON.stringify({ version: 1, migratedAt: (/* @__PURE__ */ new Date()).toISOString() })]
    );
    await upsertSingleton(client, "revision", { rev: revision, updatedAt: (/* @__PURE__ */ new Date()).toISOString() });
  });
  return { migrated: true, revision };
}
async function getCmsRevisionFromNeon(poolOverride) {
  if (!poolOverride && !isNeonConfigured()) return null;
  const pool = poolOverride || getNeonHttpPool();
  await ensureCmsSchema(poolOverride);
  const res = await pool.query(
    `SELECT data FROM cms_singletons WHERE key = 'revision' LIMIT 1`
  );
  if (res.rows.length === 0) return null;
  const parsed = parseJsonValue(res.rows[0].data, {});
  return typeof parsed.rev === "string" ? parsed.rev : null;
}
async function loadCmsStateFromNeon(fallbackTemplate, poolOverride) {
  const pool = poolOverride || getNeonHttpPool();
  const { revision: migratedRev } = await migrateSeedStateToNeonIfNeeded(fallbackTemplate, poolOverride);
  const [singletonsRes, recordsRes, sessionsRes, auditRes] = await Promise.all([
    pool.query(`SELECT key, data FROM cms_singletons`),
    pool.query(
      `SELECT collection, record_id, data
       FROM cms_records
       ORDER BY collection ASC, display_order ASC, record_id ASC`
    ),
    pool.query(
      `SELECT token_hash, user_id, created_at, last_activity_at, expires_at
       FROM cms_sessions
       WHERE expires_at > NOW()
       ORDER BY expires_at DESC
       LIMIT 200`
    ),
    pool.query(
      `SELECT id, actor_name, actor_email, actor_role, action, entity_type, entity_id, summary, created_at
       FROM cms_audit_logs
       ORDER BY created_at DESC
       LIMIT 300`
    )
  ]);
  const singletonMap = /* @__PURE__ */ new Map();
  for (const row of singletonsRes.rows) {
    singletonMap.set(String(row.key), parseJsonValue(row.data, null));
  }
  const collections = {
    users: [],
    categories: [],
    products: [],
    services: [],
    banners: [],
    pages: [],
    navigation: [],
    media: []
  };
  for (const row of recordsRes.rows) {
    const col = String(row.collection);
    if (!CMS_COLLECTIONS.includes(col)) continue;
    const item = parseJsonValue(row.data, null);
    if (item && typeof item === "object") {
      collections[col].push(item);
    }
  }
  const sessions = sessionsRes.rows.map((r) => ({
    tokenHash: String(r.token_hash),
    userId: String(r.user_id),
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    lastActivityAt: r.last_activity_at instanceof Date ? r.last_activity_at.toISOString() : String(r.last_activity_at),
    expiresAt: r.expires_at instanceof Date ? r.expires_at.toISOString() : String(r.expires_at)
  }));
  const auditLogs = auditRes.rows.map((r) => ({
    id: String(r.id),
    actorName: String(r.actor_name),
    actorEmail: String(r.actor_email),
    actorRole: String(r.actor_role),
    action: String(r.action),
    entityType: String(r.entity_type),
    entityId: r.entity_id ? String(r.entity_id) : void 0,
    summary: String(r.summary),
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at)
  }));
  const revObj = singletonMap.get("revision");
  const revision = typeof revObj?.rev === "string" ? revObj.rev : migratedRev;
  const state = {
    meta: singletonMap.get("meta") || structuredClone(fallbackTemplate.meta),
    bannerConfig: singletonMap.get("banner_config") || structuredClone(fallbackTemplate.bannerConfig),
    theme: singletonMap.get("theme") || structuredClone(fallbackTemplate.theme),
    settings: singletonMap.get("settings") || structuredClone(fallbackTemplate.settings),
    emailSettings: singletonMap.get("email_settings") || structuredClone(fallbackTemplate.emailSettings),
    users: collections.users,
    categories: collections.categories,
    products: collections.products,
    services: collections.services,
    banners: collections.banners,
    pages: collections.pages,
    navigation: collections.navigation,
    media: collections.media,
    sessions,
    auditLogs,
    // Commercial records live in normalized tables (enquiries, quotation_requests, email_delivery_logs) in server/neonDb.ts
    enquiries: [],
    quotations: [],
    emailLogs: []
  };
  return { state, revision };
}
async function persistCmsDiffToNeon(prev, next, poolOverride) {
  const pool = poolOverride || getNeonHttpPool();
  await ensureCmsSchema(poolOverride);
  const prevSingletons = extractSingletons(prev);
  const nextSingletons = extractSingletons(next);
  const changedSingletons = [];
  for (const [key, data] of Object.entries(nextSingletons)) {
    if (JSON.stringify(prevSingletons[key]) !== JSON.stringify(data)) {
      changedSingletons.push([key, data]);
    }
  }
  const upserts = [];
  const deletes = [];
  for (const collection of CMS_COLLECTIONS) {
    const prevMap = /* @__PURE__ */ new Map();
    for (const item of getCollectionArray(prev, collection)) {
      const id = String(item.id || "");
      if (id) prevMap.set(id, JSON.stringify(item));
    }
    const nextIds = /* @__PURE__ */ new Set();
    for (const item of getCollectionArray(next, collection)) {
      const id = String(item.id || "");
      if (!id) continue;
      nextIds.add(id);
      const serialized = JSON.stringify(item);
      if (prevMap.get(id) !== serialized) {
        upserts.push({ collection, item });
      }
    }
    for (const prevId of prevMap.keys()) {
      if (!nextIds.has(prevId)) {
        deletes.push({ collection, id: prevId });
      }
    }
  }
  const prevSessions = /* @__PURE__ */ new Map();
  for (const s of prev.sessions) {
    prevSessions.set(s.tokenHash, JSON.stringify(s));
  }
  const nextSessionHashes = /* @__PURE__ */ new Set();
  const sessionUpserts = [];
  const sessionDeletes = [];
  for (const s of next.sessions) {
    nextSessionHashes.add(s.tokenHash);
    if (prevSessions.get(s.tokenHash) !== JSON.stringify(s)) {
      sessionUpserts.push(s);
    }
  }
  for (const hash of prevSessions.keys()) {
    if (!nextSessionHashes.has(hash)) {
      sessionDeletes.push(hash);
    }
  }
  const prevAuditIds = new Set(prev.auditLogs.map((a) => a.id));
  const newAuditLogs = next.auditLogs.filter((a) => !prevAuditIds.has(a.id));
  const hasChanges = changedSingletons.length > 0 || upserts.length > 0 || deletes.length > 0 || sessionUpserts.length > 0 || sessionDeletes.length > 0 || newAuditLogs.length > 0;
  if (!hasChanges) {
    return "";
  }
  const revision = newRevisionId();
  const bumpContentRevision = changedSingletons.length > 0 || upserts.length > 0 || deletes.length > 0 || newAuditLogs.length > 0;
  await withTransaction(pool, async (client) => {
    for (const [key, data] of changedSingletons) {
      await upsertSingleton(client, key, data);
    }
    for (const entry of upserts) {
      await upsertRecord(client, entry.collection, entry.item);
    }
    for (const del of deletes) {
      await client.query(
        `DELETE FROM cms_records WHERE collection = $1 AND record_id = $2`,
        [del.collection, del.id]
      );
    }
    for (const s of sessionUpserts) {
      await client.query(
        `INSERT INTO cms_sessions (token_hash, user_id, created_at, last_activity_at, expires_at)
         VALUES ($1, $2, $3::timestamptz, $4::timestamptz, $5::timestamptz)
         ON CONFLICT (token_hash) DO UPDATE
         SET last_activity_at = EXCLUDED.last_activity_at,
             expires_at = EXCLUDED.expires_at`,
        [
          s.tokenHash,
          s.userId,
          s.createdAt || (/* @__PURE__ */ new Date()).toISOString(),
          s.lastActivityAt || s.createdAt || (/* @__PURE__ */ new Date()).toISOString(),
          s.expiresAt
        ]
      );
    }
    for (const hash of sessionDeletes) {
      await client.query(`DELETE FROM cms_sessions WHERE token_hash = $1`, [hash]);
    }
    if (sessionUpserts.length > 0 || sessionDeletes.length > 0) {
      await client.query(`DELETE FROM cms_sessions WHERE expires_at <= NOW()`);
    }
    const useLegacy = !poolOverride && cmsAuditHasLegacyResourceCols;
    for (const log of newAuditLogs) {
      await insertAuditLogRow(client, log, useLegacy);
    }
    if (bumpContentRevision) {
      await upsertSingleton(client, "revision", { rev: revision, updatedAt: (/* @__PURE__ */ new Date()).toISOString() });
    }
  });
  return bumpContentRevision ? revision : "";
}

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
    passwordResetTokens: [],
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
      logoImageUrl: "/assets/brand/mrc-logo.png",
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
function hashPassword(password, existingSalt) {
  const salt = existingSalt || crypto2.randomBytes(16).toString("hex");
  const derived = crypto2.scryptSync(password, salt, 64).toString("hex");
  return { hash: derived, salt };
}
function verifyPassword(password, expectedHash, salt) {
  const derived = crypto2.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, "hex");
  if (derived.length !== expectedBuf.length) return false;
  return crypto2.timingSafeEqual(derived, expectedBuf);
}
function hashToken(token) {
  return crypto2.createHash("sha256").update(token).digest("hex");
}
function sanitizeUser(user) {
  const { passwordHash: _ph, passwordSalt: _ps, ...safe } = user;
  return safe;
}
function generateId(prefix) {
  return `${prefix}-${crypto2.randomUUID().slice(0, 12)}`;
}
var MrcStore = class {
  constructor() {
    this.lock = Promise.resolve();
    this.readOnlyWarned = false;
    this.neonLoadedForUrl = null;
    this.neonRevision = null;
    this.syncPromise = null;
    this.seedTemplate = this.loadReadOnlySeedTemplate();
    if (isNeonConfigured()) {
      this.state = structuredClone(this.seedTemplate);
    } else {
      ensureDirs();
      this.state = this.loadLocal();
    }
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
      if (filePath === DB_FILE && !IS_SERVERLESS && !isNeonConfigured()) {
        const backupPath = `${DB_FILE}.corrupt.${Date.now()}`;
        try {
          fs.copyFileSync(DB_FILE, backupPath);
        } catch {
        }
      }
    }
    return null;
  }
  loadReadOnlySeedTemplate() {
    const bundled = this.tryReadDbFile(BUNDLED_DB_FILE);
    if (bundled) return bundled;
    return createInitialSeed();
  }
  loadLocal() {
    const existing = this.tryReadDbFile(DB_FILE);
    if (existing) return existing;
    if (IS_SERVERLESS) {
      return structuredClone(this.seedTemplate);
    }
    const seeded = createInitialSeed();
    this.persistSync(seeded);
    return seeded;
  }
  persistSync(nextState) {
    if (isNeonConfigured()) {
      return;
    }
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
  isUsingNeon() {
    return isNeonConfigured();
  }
  isNeonSynced() {
    const url = getDatabaseUrl();
    return Boolean(url && this.neonLoadedForUrl === url);
  }
  async ensureFresh(force = false) {
    const url = getDatabaseUrl();
    if (!url) return;
    if (this.syncPromise) {
      await this.syncPromise;
      if (!force) return;
    }
    this.syncPromise = (async () => {
      const needsFullLoad = force || this.neonLoadedForUrl !== url || this.neonRevision === null;
      if (!needsFullLoad) {
        const remoteRev = await getCmsRevisionFromNeon();
        if (remoteRev && remoteRev === this.neonRevision) {
          return;
        }
      }
      const loaded = await loadCmsStateFromNeon(this.seedTemplate);
      this.state = loaded.state;
      this.neonRevision = loaded.revision;
      this.neonLoadedForUrl = url;
    })();
    try {
      await this.syncPromise;
    } finally {
      this.syncPromise = null;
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
      if (isNeonConfigured()) {
        await this.ensureFresh();
        const before = structuredClone(this.state);
        const snapshot2 = structuredClone(this.state);
        const result2 = await fn(snapshot2);
        const nextRev = await persistCmsDiffToNeon(before, snapshot2);
        if (nextRev) {
          this.neonRevision = nextRev;
        }
        this.state = snapshot2;
        return result2;
      }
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
  let diskWritable = true;
  try {
    if (!fs2.existsSync(safeBase)) {
      fs2.mkdirSync(safeBase, { recursive: true });
    }
  } catch (err) {
    const code = typeof err === "object" && err !== null && "code" in err ? String(err.code) : "";
    if (code === "EROFS" || code === "EACCES" || code === "EPERM" || code === "ENOSPC") {
      diskWritable = false;
      console.warn(`[attachments] Storage directory is not writable (${code}); continuing with in-memory email attachment delivery.`);
    } else {
      throw err;
    }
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
      const storedName = `att-${Date.now()}-${crypto3.randomBytes(8).toString("hex")}${ext}`;
      let persistedToDisk = false;
      if (diskWritable) {
        const targetPath = path2.resolve(safeBase, storedName);
        if (!targetPath.startsWith(safeBase + path2.sep)) {
          throw new Error("Invalid attachment destination.");
        }
        try {
          fs2.writeFileSync(targetPath, buf);
          writtenPaths.push(targetPath);
          persistedToDisk = true;
        } catch (err) {
          const code = typeof err === "object" && err !== null && "code" in err ? String(err.code) : "";
          if (code === "EROFS" || code === "EACCES" || code === "EPERM" || code === "ENOSPC") {
            diskWritable = false;
            console.warn(`[attachments] Unable to write attachment to disk (${code}); continuing with in-memory email attachment delivery.`);
          } else {
            throw err;
          }
        }
      }
      saved.push({
        id: generateId("att"),
        fileName: displayName,
        mimeType: rule.mime,
        sizeBytes: buf.length,
        storedName: persistedToDisk ? storedName : "",
        url: persistedToDisk ? `/api/admin/attachments/${storedName}` : ""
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
function loadSavedEmailAttachments(attachments, attachmentsDir) {
  if (!attachments || attachments.length === 0) return [];
  const safeBase = path2.resolve(attachmentsDir);
  const loaded = [];
  let totalBytes = 0;
  for (const att of attachments) {
    const rawName = path2.basename(att.storedName || "");
    if (!/^att-[a-zA-Z0-9._-]+$/.test(rawName)) continue;
    const resolved = path2.resolve(safeBase, rawName);
    if (!resolved.startsWith(safeBase + path2.sep) || !fs2.existsSync(resolved)) continue;
    try {
      const buf = fs2.readFileSync(resolved);
      if (buf.length === 0 || totalBytes + buf.length > EMAIL_ATTACHMENT_MAX_TOTAL_BYTES) continue;
      totalBytes += buf.length;
      loaded.push({
        filename: sanitizeDisplayFileName(att.fileName || rawName),
        content: buf,
        contentType: att.mimeType || "application/octet-stream"
      });
    } catch {
    }
  }
  return loaded;
}
function redactErrorText(err) {
  let raw = "";
  if (err instanceof Error) {
    raw = err.message || err.name;
  } else if (typeof err === "object" && err !== null) {
    const rec = err;
    if (typeof rec.message === "string" && rec.message.trim().length > 0) {
      raw = rec.message;
    } else if (typeof rec.type === "string" && rec.type.trim().length > 0) {
      raw = `ErrorEvent (${rec.type})`;
    } else {
      try {
        raw = JSON.stringify(rec);
      } catch {
        raw = "Unknown error";
      }
    }
  } else {
    raw = String(err ?? "Unknown error");
  }
  let safe = raw.replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, "postgresql://[redacted]").replace(/wss?:\/\/[^\s'"]+/gi, "wss://[redacted]");
  const smtpPass = (process.env.SMTP_PASS || "").trim();
  if (smtpPass.length >= 4) {
    safe = safe.split(smtpPass).join("[redacted]");
  }
  const resendKey = (process.env.RESEND_API_KEY || "").trim();
  if (resendKey.length >= 4) {
    safe = safe.split(resendKey).join("[redacted]");
  }
  const dbUrl = (process.env.DATABASE_URL || "").trim();
  if (dbUrl.length >= 12) {
    safe = safe.split(dbUrl).join("postgresql://[redacted]");
  }
  return safe || "Unknown error";
}

// server/submissions.ts
async function dispatchAndRecordNeon(logDraft, emailSettings, deps, attachments) {
  let reservation;
  try {
    reservation = await reserveEmailLogInNeon(logDraft, deps.pool);
  } catch (err) {
    console.error(
      `[submissions] Email log reservation failed for ${logDraft.referenceNumber} (${logDraft.recipientRole}):`,
      err instanceof Error ? err.message : "Unknown error"
    );
    return { status: "FAILED", skippedDuplicate: false };
  }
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
  try {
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
  } catch (err) {
    console.error(
      `[submissions] Email log status update failed for ${logDraft.referenceNumber} (${logDraft.recipientRole}):`,
      err instanceof Error ? err.message : "Unknown error"
    );
  }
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
  try {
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
  } catch (err) {
    console.error(
      `[submissions] Local email log persistence failed for ${logDraft.referenceNumber} (${logDraft.recipientRole}):`,
      err instanceof Error ? err.message : "Unknown error"
    );
  }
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
    const internalDraft2 = buildQuotationEmailLog(created.quotation, params.emailSettings, params.branding);
    const ackDraft2 = buildQuotationAcknowledgementEmailLog(created.quotation, params.emailSettings, params.branding);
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
  const internalDraft = buildQuotationEmailLog(localResult.quotation, params.emailSettings, params.branding);
  const ackDraft = buildQuotationAcknowledgementEmailLog(localResult.quotation, params.emailSettings, params.branding);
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
    const internalDraft2 = buildEnquiryEmailLog(created.enquiry, params.emailSettings, params.branding);
    const ackDraft2 = buildEnquiryAcknowledgementEmailLog(created.enquiry, params.emailSettings, params.branding);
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
  const internalDraft = buildEnquiryEmailLog(localResult.enquiry, params.emailSettings, params.branding);
  const ackDraft = buildEnquiryAcknowledgementEmailLog(localResult.enquiry, params.emailSettings, params.branding);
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

// shared/defaults.ts
var DEFAULT_LOGO_URL = "/assets/brand/mrc-logo.png";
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
var DEFAULT_HOME_METRICS = [
  {
    id: "metric-experience",
    value: 20,
    suffix: "+",
    label: "Years of Experience",
    detail: "Two decades supplying industrial projects from Ajman Freezone, UAE.",
    accentHex: "#1A4378",
    useLiveCount: "none",
    visible: true
  },
  {
    id: "metric-orgs",
    value: 200,
    suffix: "+",
    label: "Organizations Worldwide",
    detail: "Companies across regions trusting MRC International for sourcing.",
    accentHex: "#C89028",
    useLiveCount: "none",
    visible: true
  },
  {
    id: "metric-manufacturers",
    value: 150,
    suffix: "+",
    label: "Global Manufacturers",
    detail: "International semiconductor and industrial component lines supported.",
    accentHex: "#C93E3C",
    useLiveCount: "none",
    visible: true
  },
  {
    id: "metric-products",
    value: 21,
    suffix: "",
    label: "Core Product Families",
    detail: "Across {categoryCount} dedicated verticals ready for tailored quotations.",
    accentHex: "#1A4378",
    useLiveCount: "products",
    visible: true
  }
];
var DEFAULT_PARTNERSHIPS = [
  {
    id: "partnership-supply",
    index: "01",
    title: "Resourceful Supply Chain",
    body: "Connecting organizations directly with dependable sourcing across semiconductors, power electronics, HVAC fans, motors, tools, measurement devices, and high-voltage safety gear.",
    visible: true
  },
  {
    id: "partnership-stock",
    index: "02",
    title: "Contract-Tailored Stock",
    body: "Supporting recurring operational needs with customer-tailored stock availability backed by structured contractual agreements.",
    visible: true
  },
  {
    id: "partnership-terms",
    index: "03",
    title: "Flexible Commercial Terms",
    body: "Providing technical selection support alongside flexible payment terms designed for industrial buyers and long-term partners.",
    visible: true
  }
];
var DEFAULT_PURPOSE_CARDS = [
  {
    id: "mission",
    index: "01",
    title: "Our Mission",
    tag: "Supply Philosophy",
    quote: "Our principal objective in this business is exhibiting the values of what a resourceful & reliable supply source can do to achieve organizational objectives.",
    accentHex: "#1A4378",
    iconName: "Layers",
    visible: true
  },
  {
    id: "reliable",
    index: "02",
    title: "Reliable",
    tag: "Accountability Standard",
    quote: "We don't just deliver goods & services \u2014 accountability is what we firmly stand for: trust, fairness, and integrity in our professional relationships.",
    accentHex: "#C89028",
    iconName: "TrendingUp",
    visible: true
  },
  {
    id: "growth",
    index: "03",
    title: "Caring Fostering Growth",
    tag: "Partnership Ethos",
    quote: "MRC actively engages with clients to carefully understand their needs & concerns on project objectives, enlivening the belief: \u201CWe all grow together.\u201D",
    accentHex: "#C93E3C",
    iconName: "HeartHandshake",
    visible: true
  }
];
var DEFAULT_CORE_PILLARS = [
  {
    id: "resource",
    number: "01",
    label: "Resource",
    headline: "Resourceful Industrial Sourcing",
    description: "Direct access to 150+ international manufacturers enables us to source fans, motors, power semiconductors, and safety equipment efficiently for demanding project timelines.",
    points: [
      "Multi-brand global sourcing network",
      "Hard-to-find component procurement",
      "Contract-tailored stock availability"
    ],
    accentHex: "#1A4378",
    iconName: "Wrench",
    visible: true
  },
  {
    id: "quality",
    number: "02",
    label: "Quality",
    headline: "Uncompromising Component Quality",
    description: "Every product line we supply is selected from reputable global manufacturers to support reliable industrial operation, durability, and long-term technical performance.",
    points: [
      "Verified manufacturer specifications",
      "Consistent inspection standards",
      "Technical compatibility assurance"
    ],
    accentHex: "#C89028",
    iconName: "Award",
    visible: true
  },
  {
    id: "prestigious",
    number: "03",
    label: "Prestigious",
    headline: "Trusted by 200+ Organizations",
    description: "Backed by over 20 years of industry experience from Ajman Freezone, MRC International has built lasting relationships with respected industrial partners worldwide.",
    points: [
      "Two decades of proven delivery",
      "Cross-regional B2B reputation",
      "Long-term institutional partnerships"
    ],
    accentHex: "#C93E3C",
    iconName: "Medal",
    visible: true
  },
  {
    id: "transparent",
    number: "04",
    label: "Transparent",
    headline: "Clear & Transparent Dealings",
    description: "Straightforward quotations, honest lead times, and open communication at every stage ensure our clients always have complete clarity across procurement decisions.",
    points: [
      "Clear pricing & quotation breakdowns",
      "Honest delivery timelines",
      "Open technical documentation sharing"
    ],
    accentHex: "#1A4378",
    iconName: "FileCheck2",
    visible: true
  },
  {
    id: "confidential",
    number: "05",
    label: "Confidential",
    headline: "Strict Client Confidentiality",
    description: "Project blueprints, procurement volumes, pricing arrangements, and commercial requirements are handled with complete discretion and professional trust.",
    points: [
      "Protected commercial inquiries",
      "Discreet project specification review",
      "Trusted long-term account handling"
    ],
    accentHex: "#C89028",
    iconName: "Lock",
    visible: true
  },
  {
    id: "environmentally",
    number: "06",
    label: "Environmentally",
    headline: "Environmentally Responsible Focus",
    description: "We support high-efficiency motors, modern power electronics, and long-life industrial components that help organizations reduce energy waste and operate responsibly.",
    points: [
      "Energy-efficient blower & motor lines",
      "Upgrade paths for legacy installations",
      "Responsible industrial sourcing focus"
    ],
    accentHex: "#C93E3C",
    iconName: "Leaf",
    visible: true
  }
];
var DEFAULT_PARTNER_BRANDS = [
  {
    id: "ebmpapst",
    name: "ebmpapst",
    categoryLabel: "Fans & Motors",
    accentHex: "#1A4378",
    wordmarkKey: "ebmpapst",
    visible: true
  },
  {
    id: "epcos-tdk",
    name: "EPCOS / TDK",
    categoryLabel: "Semiconductors & Capacitors",
    accentHex: "#1A4378",
    wordmarkKey: "epcos-tdk",
    visible: true
  },
  {
    id: "honeywell-salisbury",
    name: "Honeywell Salisbury",
    categoryLabel: "Personal Safety Equipment",
    accentHex: "#C93E3C",
    wordmarkKey: "honeywell-salisbury",
    visible: true
  },
  {
    id: "psc-thermal",
    name: "PSC Thermal Solutions",
    categoryLabel: "Thermal & Motor Systems",
    accentHex: "#1A4378",
    wordmarkKey: "psc-thermal",
    visible: true
  },
  {
    id: "semikron",
    name: "SEMIKRON",
    categoryLabel: "Power Semiconductors",
    accentHex: "#C93E3C",
    wordmarkKey: "semikron",
    visible: true
  },
  {
    id: "infineon",
    name: "infineon",
    categoryLabel: "Semiconductors & IGBTs",
    accentHex: "#C93E3C",
    wordmarkKey: "infineon",
    visible: true
  },
  {
    id: "teltonika",
    name: "TELTONIKA",
    categoryLabel: "Industrial Electronics",
    accentHex: "#1A4378",
    wordmarkKey: "teltonika",
    visible: true
  }
];
var DEFAULT_SITE_UI_COPY = {
  home: {
    whoWeAreImageAlt: "MRC International FZE engineering workspace",
    exploreCategoryLabel: "Explore Category",
    keyAreasLabel: "Key Areas Covered",
    fullDetailsLabel: "Full Details",
    corePillarPrefix: "Core Pillar",
    metricsAriaLabel: "Company Overview Metrics",
    selectServiceAriaLabel: "Select a Service",
    heroCarouselAriaLabel: "Featured Industrial Categories",
    carouselNavAriaLabel: "Banner slide navigation",
    carouselTabsAriaLabel: "Slides",
    goToSlideLabel: "Go to slide {index}: {title}",
    whyChooseUsAriaLabel: "Why Choose {company}",
    coreStrengthsAriaLabel: "Core Strengths",
    viewPillarLabel: "View {label}",
    partnerBrandsAriaLabel: "Global Industrial Partner Brands",
    viewAllProductsLabel: "View All Products",
    viewAllServicesLabel: "View All Services"
  },
  footer: {
    backToTop: "Back to top",
    headOffice: "Head Office",
    getDirections: "Get Directions",
    emailDesk: "Email Desk",
    sendEmail: "Send Email",
    directMobile: "Direct Mobile",
    callMobile: "Call Mobile",
    officeLandline: "Office Landline",
    callOffice: "Call Office"
  },
  quickConnectUi: {
    messagePlaceholder: "Write your message...",
    whatsappButton: "Send on WhatsApp",
    emailButton: "Email Us",
    callMobileFallback: "Call Mobile",
    messageLabel: "Your message",
    openLabel: "Open {title}",
    closeLabel: "Close {title}"
  },
  services: {
    breadcrumbLabel: "Our Services",
    backToAllLabel: "Back to all services",
    otherServicesHeading: "Explore Other Services",
    viewFullPageLabel: "View full page",
    defaultHeroLabel: "Our Services",
    defaultHeroTitle: "Engineering Support Across Every Stage.",
    defaultHeroBody: "Practical technical support covering consultation, installation, maintenance, equipment upgrades, and operational optimization.",
    tablistAriaLabel: "Services"
  },
  catalogue: {
    title: "Industrial & Technical Catalogue",
    subtitle: "Select equipment to inspect details or add directly to your B2B quotation request.",
    breadcrumbLabel: "All Products",
    searchPlaceholder: "Search products...",
    filterHeading: "Filter Catalogue",
    filterButtonLabel: "Filter",
    clearAllLabel: "Clear all",
    categoryHeading: "Category",
    allProductsLabel: "All Products",
    sortFeatured: "Sort: Featured",
    sortNameAsc: "Sort: Name A\u2013Z",
    sortNameDesc: "Sort: Name Z\u2013A",
    addToQuoteLabel: "Add to Quote",
    addedLabel: "Added",
    detailsLabel: "Details",
    emptyHeading: "Can't find the product you need?",
    emptyFallbackBody: "No products match the current filters.",
    enquireItemLabel: "Enquire About This Item",
    clearFiltersLabel: "Clear Filters",
    clearSearchAriaLabel: "Clear search",
    closeFiltersAriaLabel: "Close filters",
    loadErrorLabel: "Unable to load products.",
    noProductsSearchTemplate: 'No catalogue items matched "{query}". Send your requirement directly to our team.'
  },
  productDetail: {
    manufacturerLabel: "Manufacturer",
    modelNumberLabel: "Model Number",
    skuLabel: "SKU",
    selectVariantLabel: "Select Model / Variant",
    quantityLabel: "Quantity",
    addToQuoteLabel: "Add to Quote",
    addedToQuoteLabel: "Added to Quote",
    enquireProductLabel: "Enquire About This Product",
    downloadDatasheetLabel: "Download Datasheet",
    openQuoteListLabel: "Open quote list",
    quotationNotice: "Products are supplied on a quotation basis. Exact models, availability, and technical documentation are confirmed by our team.",
    overviewHeading: "Product Overview",
    specificationsHeading: "Technical Specifications",
    applicationsHeading: "Typical Applications",
    documentsHeading: "Technical Documents",
    relatedHeading: "Related Products",
    viewCategoryLabel: "View category",
    itemAddedNotice: "Item added.",
    galleryImageAlt: "{name} view {index}"
  },
  forms: {
    defaultCountry: "United Arab Emirates",
    officeAddressLabel: "Office Address",
    openDirectionsLabel: "Open Directions",
    emailLabel: "Email",
    mobileLabel: "Mobile",
    landlineLabel: "Landline",
    enquiryFormHeading: "Send an Enquiry",
    enquiryTypeLabel: "Enquiry Type",
    typeGeneralLabel: "General Enquiry",
    typeProductLabel: "Product Enquiry",
    typeServiceLabel: "Service Enquiry",
    typeQuotationLabel: "Request for Quotation",
    enquiryMessagePlaceholder: "Share your requirements, operating conditions, or questions...",
    enquiryAttachmentLabel: "Attach Documents or Specs (optional)",
    enquirySubmitLabel: "Submit Enquiry",
    enquirySubmittingLabel: "Submitting...",
    rfqBreadcrumbLabel: "Request a Quote",
    rfqHeading: "Request for Quotation",
    rfqPageTitle: "Request a Quotation | MRC International",
    rfqSubtitle: "Complete your contact details below. Submitting a quotation request does not create any payment obligation.",
    rfqContactHeading: "Contact Information",
    rfqNotesPlaceholder: "Share preferred models, delivery destination, target timelines, or application notes...",
    rfqAttachmentLabel: "Attach BOQ, Specs, or Drawings (optional)",
    rfqPrivacyPrefix: "I acknowledge the",
    rfqPrivacyLinkLabel: "Privacy Policy",
    rfqPrivacySuffix: "and understand this request is for a non-binding commercial quotation.",
    rfqSubmitLabel: "Submit Quotation Request",
    rfqSubmittingLabel: "Submitting Request...",
    rfqSelectedHeading: "Selected Products",
    rfqAddMoreLabel: "Add more",
    rfqEmptyText: "Your quote list is currently empty.",
    rfqBrowseProductsLabel: "Browse Products",
    labelFullName: "Full Name",
    labelCompany: "Company Name",
    labelEmail: "Email Address",
    labelPhone: "Phone Number",
    labelCountry: "Country",
    labelAdditionalRequirements: "Additional Requirements",
    labelCountryPlaceholder: "United Arab Emirates",
    labelEmailPlaceholder: "name@company.com",
    labelPhonePlaceholder: "+971 ...",
    labelProductCategory: "Product Category",
    labelAllCategories: "All Categories",
    labelProduct: "Product",
    labelSelectProduct: "Select a product (optional)",
    labelSelectedService: "Selected Service",
    labelSelectService: "Select a service",
    labelMessage: "Message",
    labelQuantity: "Quantity",
    labelModelSku: "Model / SKU",
    labelRemove: "Remove",
    labelTotalUnits: "Total units:",
    labelRequestQuote: "Request a Quote",
    labelContinueBrowsing: "Continue Browsing",
    labelClearQuoteList: "Clear quote list",
    labelConfirmClear: "Confirm clear list",
    labelCancel: "Cancel",
    labelValue: "Value",
    labelUnit: "Unit",
    labelParameter: "Parameter",
    labelExploreCategory: "Explore Category",
    labelFullDetails: "Full Details",
    labelStandardFamily: "Standard family",
    labelFullNamePlaceholder: "Your full name",
    labelCompanyPlaceholder: "Company or organization",
    rfqCompanyPlaceholder: "Organization or business name",
    errorFullName: "Please enter your full name (at least 2 characters).",
    errorEmail: "Please enter a valid email address.",
    errorPhone: "Please enter a valid phone number.",
    errorService: "Please select a service.",
    errorMessageGeneral: "Please enter a brief message describing your requirements (at least 5 characters).",
    errorMessageProduct: "Please select a product or briefly describe the item you need.",
    errorPrivacy: "Please acknowledge the privacy notice to submit your request.",
    errorItems: "Please add at least one product before submitting your quotation request.",
    errorReviewFields: "Please review the highlighted fields.",
    errorSubmitEnquiry: "Unable to submit enquiry. Your details have been preserved.",
    errorSubmitRfq: "Your quotation could not be submitted. Your selected products have been preserved.",
    errorProductNotFound: "Product not found.",
    enquirySearchPrefix: "I am enquiring about: ",
    letsTalkHeroTitle: "Let's Talk.",
    letsTalkHeroBody: "Tell us what you need, and our team will help you explore the available options.",
    ariaDecreaseQuantity: "Decrease quantity",
    ariaIncreaseQuantity: "Increase quantity",
    ariaRemoveItem: "Remove",
    ariaRemoveItemFor: "Remove {name}",
    ariaQuantityFor: "Quantity for {name}",
    ariaDecreaseQuantityFor: "Decrease quantity for {name}",
    ariaIncreaseQuantityFor: "Increase quantity for {name}",
    ariaOpenImageViewer: "Open full-screen image viewer",
    ariaViewImage: "View image {index}",
    ariaCloseImageViewer: "Close image viewer",
    breadcrumbHome: "Home",
    breadcrumbQuoteList: "Quote List",
    breadcrumbProducts: "Products",
    breadcrumbLetsTalk: "Let's Talk",
    breadcrumbServices: "Our Services",
    labelNoProducts: "No products match the current filters.",
    labelNoProductsSearch: 'No catalogue items matched "{query}". Send your requirement directly to our team.',
    labelProductNotFound: "Product Not Found",
    labelProductNotFoundBody: "The requested product could not be located in our catalogue.",
    labelBrowseAllProducts: "Browse All Products",
    labelLoadProductsError: "Unable to load products.",
    labelSortProducts: "Sort products",
    rfqFlowMessage: "You currently have {count} product{plural} in your quote list. Multi-product quotation requests are submitted via our dedicated RFQ workflow.",
    rfqFlowContinue: "Continue to Request Quote",
    rfqFlowBrowse: "Browse Products First",
    acknowledgementEmailSent: "A copy of your {type} has been emailed to you.",
    acknowledgementEmailFailed: "We could not send your confirmation copy right now. Please save the reference number above for your records.",
    ackTypeQuotation: "quotation request",
    ackTypeEnquiry: "enquiry",
    statusInternalNotified: "Our commercial team at {email} has been notified.",
    statusInternalFailed: "Your request is saved with the reference number above, but our automated email notification could not be delivered right now.",
    statusInternalQueued: "Your request is saved and queued for our commercial team at {email}. Email confirmation is temporarily pending.",
    statusUrgentAssist: "Need urgent assistance? Contact us directly:",
    confirmationRfqTitle: "Quotation Request Received",
    confirmationEnquiryTitle: "Enquiry Received",
    serviceFallbackCta: "Enquire Now",
    attachmentLabel: "Attachments (optional)",
    attachmentHelper: "PDF, Word, Excel, CSV, TXT, or images (JPG, PNG, WebP) \xB7 Up to 5 files, 3 MB total.",
    attachmentErrorMaxFiles: "Maximum {max} files allowed.",
    attachmentErrorType: '"{name}" is not a supported file type.',
    attachmentErrorEmpty: '"{name}" is empty.',
    attachmentErrorSize: '"{name}" exceeds the {max} MB limit.',
    attachmentErrorTotal: "Combined attachments cannot exceed {max} MB.",
    attachmentErrorRead: 'Could not read "{name}".',
    attachmentDragDrop: "Drag & drop files here, or",
    attachmentBrowse: "browse",
    attachmentAddFiles: "Add Files",
    attachmentAttached: "attached"
  },
  quoteList: {
    breadcrumbLabel: "My Quote List",
    heading: "My Quote List",
    subtitle: "Review your selected products and adjust quantities before submitting your quotation request.",
    emptyHeading: "No products selected yet",
    emptyBody: "Browse our industrial catalogue to add fans and motors, semiconductors, or personal safety equipment.",
    exploreProductsLabel: "Explore Products",
    continueBrowsingLabel: "Continue Browsing",
    requestQuoteLabel: "Request a Quote",
    labelProduct: "Product",
    labelModelSku: "Model / SKU",
    labelQuantity: "Quantity",
    labelRemove: "Remove",
    labelConfirmClear: "Confirm clear list",
    labelCancel: "Cancel",
    labelClearQuoteList: "Clear quote list",
    labelTotalUnits: "Total units:"
  },
  quoteDrawer: {
    heading: "Quote List",
    emptyHeading: "Your quote list is empty.",
    emptyBody: "Browse industrial products and add the items you wish to include in a quotation request.",
    exploreProductsLabel: "Explore Products",
    noObligationNotice: "No payment obligation is created when submitting a quotation request.",
    proceedLabel: "Proceed to Request Quote",
    reviewFullListLabel: "Review full list",
    clearListLabel: "Clear list",
    labelConfirmClear: "Confirm clear",
    labelCancel: "Cancel",
    ariaLabel: "Quotation list drawer",
    closeLabel: "Close quote list",
    summaryTemplate: "{items} {itemNoun} \xB7 {units} {unitNoun}",
    itemNoun: "product",
    itemNounPlural: "products",
    unitNoun: "total unit",
    unitNounPlural: "total units"
  },
  confirmation: {
    rfqBadge: "Quotation Request Recorded",
    enquiryBadge: "Enquiry Recorded",
    thankYouHeading: "Thank you for reaching out.",
    duplicateHeading: "Your request is already on file.",
    rfqBody: "Your multi-product quotation request has been recorded with the reference below. Submitting a quotation request does not create a payment obligation.",
    enquiryBody: "Your enquiry has been recorded and assigned for review by our team in Ajman, United Arab Emirates.",
    duplicateNotice: "We detected a duplicate submission and kept your original request without creating a second copy.",
    referenceLabel: "Reference Number",
    urgentAssistLabel: "Need urgent assistance? Contact us directly:",
    followUpSubjectTemplate: "Follow-up: {ref}",
    browseProductsLabel: "Browse Products",
    returnHomeLabel: "Return Home"
  },
  notFound: {
    code: "404",
    heading: "Page Not Found",
    body: "The page you are looking for may have been moved or is no longer available.",
    returnHomeLabel: "Return Home",
    exploreProductsLabel: "Explore Products"
  },
  common: {
    loadErrorMessage: "Unable to load website content.",
    addedToQuoteMessage: "Added {productName} to your quote list.",
    legalPrivacyTitle: "Privacy Policy",
    legalTermsTitle: "Terms and Conditions",
    legalGenericTitle: "Page",
    lastUpdatedPrefix: "Last updated:",
    brandHomeLabel: "{brand} Home",
    breadcrumbAriaLabel: "Breadcrumb",
    navOpenMenuLabel: "Open menu",
    navCloseMenuLabel: "Close menu",
    navPrimaryAriaLabel: "Primary Navigation",
    navMobileAriaLabel: "Mobile Navigation",
    navMobileLinksAriaLabel: "Mobile Links",
    footerCompanyNavAriaLabel: "Footer company navigation",
    footerLegalNavAriaLabel: "Footer legal navigation",
    ariaDecreaseQuantity: "Decrease quantity",
    ariaIncreaseQuantity: "Increase quantity",
    ariaRemoveItemTemplate: "Remove {name}",
    ariaQuantityForTemplate: "Quantity for {name}",
    maintenanceTitle: "Under Maintenance",
    maintenanceBody: "Our website is temporarily unavailable while we perform scheduled maintenance. Please check back soon or contact us directly for assistance."
  }
};
var HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
function cleanHex(value, fallback) {
  if (typeof value === "string" && HEX_COLOR_RE.test(value.trim())) {
    return value.trim().toUpperCase();
  }
  return fallback;
}
function cleanStr(value, fallback) {
  if (typeof value === "string" && value.trim().length > 0) {
    return value.trim();
  }
  return fallback;
}
function cleanOptionalUrl(value) {
  if (typeof value !== "string") return void 0;
  const trimmed = value.trim();
  if (!trimmed) return void 0;
  if (trimmed.startsWith("/")) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return void 0;
}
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
function resolveHomeMetrics(input) {
  if (!Array.isArray(input) || input.length === 0) {
    return DEFAULT_HOME_METRICS;
  }
  const allowedSources = /* @__PURE__ */ new Set(["none", "products", "categories", "services"]);
  const valid = input.filter((m) => m && typeof m.label === "string" && m.label.trim().length > 0).map((m, i) => ({
    id: typeof m.id === "string" && m.id.trim() ? m.id.trim() : `metric-${i + 1}`,
    value: typeof m.value === "number" && Number.isFinite(m.value) && m.value >= 0 ? Math.round(m.value) : 0,
    suffix: typeof m.suffix === "string" ? m.suffix : "",
    label: m.label.trim(),
    detail: typeof m.detail === "string" ? m.detail.trim() : "",
    accentHex: cleanHex(m.accentHex, "#1A4378"),
    useLiveCount: m.useLiveCount && allowedSources.has(m.useLiveCount) ? m.useLiveCount : "none",
    visible: typeof m.visible === "boolean" ? m.visible : true
  }));
  return valid.length > 0 ? valid : DEFAULT_HOME_METRICS;
}
function resolvePartnerships(input) {
  if (!Array.isArray(input) || input.length === 0) {
    return DEFAULT_PARTNERSHIPS;
  }
  const valid = input.filter((p) => p && typeof p.title === "string" && p.title.trim().length > 0).map((p, i) => ({
    id: typeof p.id === "string" && p.id.trim() ? p.id.trim() : `partnership-${i + 1}`,
    index: typeof p.index === "string" && p.index.trim() ? p.index.trim() : String(i + 1).padStart(2, "0"),
    title: p.title.trim(),
    body: typeof p.body === "string" ? p.body.trim() : "",
    visible: typeof p.visible === "boolean" ? p.visible : true
  }));
  return valid.length > 0 ? valid : DEFAULT_PARTNERSHIPS;
}
function resolvePurposeCards(input) {
  if (!Array.isArray(input) || input.length === 0) {
    return DEFAULT_PURPOSE_CARDS;
  }
  const valid = input.filter((c) => c && typeof c.title === "string" && c.title.trim().length > 0).map((c, i) => ({
    id: typeof c.id === "string" && c.id.trim() ? c.id.trim() : `purpose-${i + 1}`,
    index: typeof c.index === "string" && c.index.trim() ? c.index.trim() : String(i + 1).padStart(2, "0"),
    title: c.title.trim(),
    tag: typeof c.tag === "string" ? c.tag.trim() : "",
    quote: typeof c.quote === "string" ? c.quote.trim() : "",
    accentHex: cleanHex(c.accentHex, "#1A4378"),
    iconName: typeof c.iconName === "string" && c.iconName.trim() ? c.iconName.trim() : "Layers",
    visible: typeof c.visible === "boolean" ? c.visible : true
  }));
  return valid.length > 0 ? valid : DEFAULT_PURPOSE_CARDS;
}
function resolveCorePillars(input) {
  if (!Array.isArray(input) || input.length === 0) {
    return DEFAULT_CORE_PILLARS;
  }
  const valid = input.filter((p) => p && typeof p.label === "string" && p.label.trim().length > 0).map((p, i) => ({
    id: typeof p.id === "string" && p.id.trim() ? p.id.trim() : `pillar-${i + 1}`,
    number: typeof p.number === "string" && p.number.trim() ? p.number.trim() : String(i + 1).padStart(2, "0"),
    label: p.label.trim(),
    headline: typeof p.headline === "string" && p.headline.trim() ? p.headline.trim() : p.label.trim(),
    description: typeof p.description === "string" ? p.description.trim() : "",
    points: Array.isArray(p.points) ? p.points.filter((pt) => typeof pt === "string" && pt.trim().length > 0).map((pt) => pt.trim()) : [],
    accentHex: cleanHex(p.accentHex, "#1A4378"),
    iconName: typeof p.iconName === "string" && p.iconName.trim() ? p.iconName.trim() : "Wrench",
    visible: typeof p.visible === "boolean" ? p.visible : true
  }));
  return valid.length > 0 ? valid : DEFAULT_CORE_PILLARS;
}
function resolvePartnerBrands(input) {
  if (!Array.isArray(input) || input.length === 0) {
    return DEFAULT_PARTNER_BRANDS;
  }
  const valid = input.filter((b) => b && typeof b.name === "string" && b.name.trim().length > 0).map((b, i) => ({
    id: typeof b.id === "string" && b.id.trim() ? b.id.trim() : `brand-${i + 1}`,
    name: b.name.trim(),
    categoryLabel: typeof b.categoryLabel === "string" ? b.categoryLabel.trim() : "",
    accentHex: cleanHex(b.accentHex, "#1A4378"),
    wordmarkKey: typeof b.wordmarkKey === "string" && b.wordmarkKey.trim() ? b.wordmarkKey.trim() : void 0,
    logoImageUrl: cleanOptionalUrl(b.logoImageUrl),
    websiteUrl: cleanOptionalUrl(b.websiteUrl),
    visible: typeof b.visible === "boolean" ? b.visible : true
  }));
  return valid.length > 0 ? valid : DEFAULT_PARTNER_BRANDS;
}
function mergeGroup(defaults, input) {
  const result = { ...defaults };
  if (!input || typeof input !== "object") return result;
  for (const key of Object.keys(defaults)) {
    const candidate = input[key];
    result[key] = cleanStr(candidate, defaults[key]);
  }
  return result;
}
function resolveSiteUiCopy(input) {
  const src = input && typeof input === "object" ? input : {};
  return {
    home: mergeGroup(DEFAULT_SITE_UI_COPY.home, src.home),
    footer: mergeGroup(DEFAULT_SITE_UI_COPY.footer, src.footer),
    quickConnectUi: mergeGroup(DEFAULT_SITE_UI_COPY.quickConnectUi, src.quickConnectUi),
    services: mergeGroup(DEFAULT_SITE_UI_COPY.services, src.services),
    catalogue: mergeGroup(DEFAULT_SITE_UI_COPY.catalogue, src.catalogue),
    productDetail: mergeGroup(DEFAULT_SITE_UI_COPY.productDetail, src.productDetail),
    forms: mergeGroup(DEFAULT_SITE_UI_COPY.forms, src.forms),
    quoteList: mergeGroup(DEFAULT_SITE_UI_COPY.quoteList, src.quoteList),
    quoteDrawer: mergeGroup(DEFAULT_SITE_UI_COPY.quoteDrawer, src.quoteDrawer),
    confirmation: mergeGroup(DEFAULT_SITE_UI_COPY.confirmation, src.confirmation),
    notFound: mergeGroup(DEFAULT_SITE_UI_COPY.notFound, src.notFound),
    common: mergeGroup(DEFAULT_SITE_UI_COPY.common, src.common)
  };
}
var DEFAULT_SEO_SETTINGS = {
  siteName: "MRC International",
  defaultOgTitle: "MRC International \u2014 Industrial Engineering & Safety Equipment",
  defaultOgDescription: "MRC International, based in Ajman, United Arab Emirates, supplies industrial fans and motors, semiconductor components, and personal safety equipment.",
  defaultOgImage: DEFAULT_LOGO_URL,
  faviconUrl: DEFAULT_LOGO_URL,
  twitterCard: "summary_large_image",
  twitterHandle: "",
  searchIndexingEnabled: false,
  allowSitemap: false,
  updatedAt: ""
};
var DEFAULT_HOME_MODULES = [
  { id: "module-hero", type: "hero", visible: true, displayOrder: 1 },
  { id: "module-metrics", type: "metrics", visible: true, displayOrder: 2 },
  { id: "module-who-we-are", type: "who_we_are", visible: true, displayOrder: 3 },
  { id: "module-categories", type: "categories", visible: true, displayOrder: 4 },
  { id: "module-services", type: "services", visible: true, displayOrder: 5 },
  { id: "module-why-choose-us", type: "why_choose_us", visible: true, displayOrder: 6 },
  { id: "module-partners", type: "partners", visible: true, displayOrder: 7 },
  { id: "module-contact-cta", type: "contact_cta", visible: true, displayOrder: 8 },
  { id: "module-custom-sections", type: "custom_sections", visible: true, displayOrder: 9 }
];
var DEFAULT_REFERENCE_PREFIXES = {
  rfq: "MRC-RFQ",
  enquiry: "MRC-ENQ"
};
var DEFAULT_WEBSITE_SETTINGS = {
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
  footerCreditText: DEFAULT_FOOTER_CREDIT,
  partnersEyebrow: DEFAULT_PARTNERS_COPY.eyebrow,
  partnersHeadline: DEFAULT_PARTNERS_COPY.headline,
  partnersDescription: DEFAULT_PARTNERS_COPY.description,
  partnersEnabled: true,
  partnerBrands: DEFAULT_PARTNER_BRANDS,
  whyChooseUsEyebrow: DEFAULT_WHY_CHOOSE_COPY.eyebrow,
  whyChooseUsHeadline: DEFAULT_WHY_CHOOSE_COPY.headline,
  whyChooseUsDescription: DEFAULT_WHY_CHOOSE_COPY.description,
  whyChooseUsEnabled: true,
  purposeCards: DEFAULT_PURPOSE_CARDS,
  corePillars: DEFAULT_CORE_PILLARS,
  homeMetrics: DEFAULT_HOME_METRICS,
  partnerships: DEFAULT_PARTNERSHIPS,
  uiCopy: DEFAULT_SITE_UI_COPY,
  quickConnect: DEFAULT_QUICK_CONNECT,
  maintenanceMode: false,
  defaultSeoTitle: "MRC International \u2014 Industrial Engineering & Safety Equipment",
  defaultSeoDescription: "MRC International, based in Ajman, United Arab Emirates, supplies industrial fans and motors, semiconductor components, and personal safety equipment.",
  canonicalBaseUrl: "",
  seo: DEFAULT_SEO_SETTINGS,
  homeModules: DEFAULT_HOME_MODULES,
  referencePrefixes: DEFAULT_REFERENCE_PREFIXES,
  updatedAt: ""
};
function cleanBool(value, fallback) {
  return typeof value === "boolean" ? value : fallback;
}
function cleanNumber(value, fallback, min, max) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
var HOME_MODULE_TYPES = /* @__PURE__ */ new Set([
  "hero",
  "metrics",
  "who_we_are",
  "categories",
  "services",
  "why_choose_us",
  "partners",
  "contact_cta",
  "custom_sections"
]);
function resolveSeoSettings(input) {
  const d = DEFAULT_SEO_SETTINGS;
  if (!input || typeof input !== "object") return { ...d };
  return {
    siteName: cleanStr(input.siteName, d.siteName),
    defaultOgTitle: cleanStr(input.defaultOgTitle, d.defaultOgTitle),
    defaultOgDescription: cleanStr(input.defaultOgDescription, d.defaultOgDescription),
    defaultOgImage: cleanOptionalUrl(input.defaultOgImage) || d.defaultOgImage,
    faviconUrl: cleanOptionalUrl(input.faviconUrl) || d.faviconUrl,
    twitterCard: input.twitterCard === "summary" ? "summary" : "summary_large_image",
    twitterHandle: cleanStr(input.twitterHandle, d.twitterHandle).replace(/^@+/, ""),
    searchIndexingEnabled: cleanBool(input.searchIndexingEnabled, d.searchIndexingEnabled),
    allowSitemap: cleanBool(input.allowSitemap, d.allowSitemap),
    updatedAt: typeof input.updatedAt === "string" ? input.updatedAt : ""
  };
}
function resolveHomeModules(input) {
  if (!Array.isArray(input) || input.length === 0) return DEFAULT_HOME_MODULES.map((m) => ({ ...m }));
  const seen = /* @__PURE__ */ new Set();
  const valid = input.map((raw, index) => {
    if (!raw || typeof raw !== "object") return null;
    const type = String(raw.type || "");
    if (!HOME_MODULE_TYPES.has(type)) return null;
    const id = cleanStr(raw.id, `module-${type}-${index + 1}`);
    if (seen.has(id)) return null;
    seen.add(id);
    return {
      id,
      type,
      visible: cleanBool(raw.visible, true),
      displayOrder: cleanNumber(raw.displayOrder, index + 1, 0, 999)
    };
  }).filter((m) => Boolean(m)).sort((a, b) => a.displayOrder - b.displayOrder);
  return valid.length > 0 ? valid : DEFAULT_HOME_MODULES.map((m) => ({ ...m }));
}
function resolveReferencePrefixes(input) {
  const d = DEFAULT_REFERENCE_PREFIXES;
  if (!input || typeof input !== "object") return { ...d };
  const clean = (v, fallback) => {
    const s = cleanStr(v, fallback).toUpperCase().replace(/[^A-Z0-9-]/g, "");
    return s || fallback;
  };
  return {
    rfq: clean(input.rfq, d.rfq),
    enquiry: clean(input.enquiry, d.enquiry)
  };
}

// shared/navigation.ts
function normalizeLocationOrders(items, location) {
  let order = 1;
  return items.map((item) => {
    if (item.location !== location) return item;
    return { ...item, displayOrder: order++ };
  });
}
function addNavItem(items, next) {
  const existingInLoc = items.filter((i) => i.location === next.location);
  const created = {
    ...next,
    label: next.label.trim(),
    url: next.url.trim(),
    displayOrder: existingInLoc.length + 1
  };
  return normalizeLocationOrders([...items, created], next.location);
}
function updateNavItem(items, id, patch) {
  const prev = items.find((i) => i.id === id);
  if (!prev) return items;
  const updated = items.map((item) => item.id === id ? { ...item, ...patch, id: item.id } : item);
  let result = normalizeLocationOrders(updated, prev.location);
  if (patch.location && patch.location !== prev.location) {
    result = normalizeLocationOrders(result, patch.location);
  }
  return result;
}
function removeNavItem(items, id) {
  const target = items.find((i) => i.id === id);
  if (!target) return items;
  const remaining = items.filter((item) => item.id !== id).map((item) => item.parentId === id ? { ...item, parentId: void 0 } : item);
  return normalizeLocationOrders(remaining, target.location);
}
function moveNavItem(items, id, direction) {
  const target = items.find((i) => i.id === id);
  if (!target) return items;
  const locItems = items.filter((i) => i.location === target.location).sort((a, b) => a.displayOrder - b.displayOrder);
  const others = items.filter((i) => i.location !== target.location);
  const idx = locItems.findIndex((i) => i.id === id);
  const swapIdx = direction === "up" ? idx - 1 : idx + 1;
  if (idx < 0 || swapIdx < 0 || swapIdx >= locItems.length) {
    return items;
  }
  const reordered = [...locItems];
  const [moved] = reordered.splice(idx, 1);
  reordered.splice(swapIdx, 0, moved);
  const reindexed = reordered.map((item, i) => ({ ...item, displayOrder: i + 1 }));
  return [...others, ...reindexed];
}

// server/auth.ts
import crypto4 from "node:crypto";
var SESSION_INACTIVITY_MS = 60 * 60 * 1e3;
var SESSION_TOUCH_THROTTLE_MS = 60 * 1e3;
function createSessionExpiry(nowMs = Date.now()) {
  return new Date(nowMs + SESSION_INACTIVITY_MS).toISOString();
}
function isSessionExpired(session, nowMs = Date.now()) {
  if (!session) return true;
  const expiresMs = new Date(session.expiresAt).getTime();
  if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) {
    return true;
  }
  if (session.lastActivityAt) {
    const lastActiveMs = new Date(session.lastActivityAt).getTime();
    if (!Number.isFinite(lastActiveMs) || lastActiveMs + SESSION_INACTIVITY_MS <= nowMs) {
      return true;
    }
  }
  return false;
}
function shouldTouchSession(session, nowMs = Date.now()) {
  if (!session.lastActivityAt) return true;
  const lastActiveMs = new Date(session.lastActivityAt).getTime();
  if (!Number.isFinite(lastActiveMs)) return true;
  return nowMs - lastActiveMs >= SESSION_TOUCH_THROTTLE_MS;
}
function touchSessionRecord(session, nowMs = Date.now()) {
  return {
    ...session,
    lastActivityAt: new Date(nowMs).toISOString(),
    expiresAt: createSessionExpiry(nowMs)
  };
}
function deriveSessionSigningKey(secretMaterial) {
  return crypto4.createHash("sha256").update(`mrc-cms-session:v1:${secretMaterial}`).digest();
}
function signStatelessSessionToken(payload, secretMaterial) {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto4.createHmac("sha256", deriveSessionSigningKey(secretMaterial)).update(body).digest("base64url");
  return `v1.${body}.${sig}`;
}
function parseStatelessSessionPayload(token) {
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return null;
  try {
    const raw = Buffer.from(parts[1], "base64url").toString("utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.uid !== "string" || typeof parsed.email !== "string" || typeof parsed.name !== "string" || typeof parsed.role !== "string" || typeof parsed.iat !== "number" || typeof parsed.exp !== "number") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
function verifyStatelessSessionToken(token, secretMaterial, nowMs = Date.now()) {
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return null;
  const payload = parseStatelessSessionPayload(token);
  if (!payload || payload.exp <= nowMs) return null;
  if (!secretMaterial) return null;
  const expectedSig = crypto4.createHmac("sha256", deriveSessionSigningKey(secretMaterial)).update(parts[1]).digest();
  let actualSig;
  try {
    actualSig = Buffer.from(parts[2], "base64url");
  } catch {
    return null;
  }
  if (actualSig.length !== expectedSig.length) return null;
  if (!crypto4.timingSafeEqual(actualSig, expectedSig)) return null;
  return payload;
}

// server/mediaStorage.ts
import crypto5 from "crypto";
import fs3 from "fs";
import path3 from "path";
function getActiveMediaProvider() {
  const hasCloudinary = Boolean(
    process.env.CLOUDINARY_CLOUD_NAME?.trim() && process.env.CLOUDINARY_API_KEY?.trim() && process.env.CLOUDINARY_API_SECRET?.trim()
  );
  if (hasCloudinary) return "cloudinary";
  const hasS3 = Boolean(
    process.env.S3_BUCKET?.trim() && process.env.S3_REGION?.trim() && process.env.S3_ACCESS_KEY_ID?.trim() && process.env.S3_SECRET_ACCESS_KEY?.trim()
  );
  if (hasS3) return "s3";
  return "local";
}
function isDurableMediaConfigured() {
  return getActiveMediaProvider() !== "local";
}
function cloudinaryResourceType(mimeType) {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("video/")) return "video";
  return "raw";
}
async function uploadToCloudinary(buffer, fileName, mimeType, fetchFn) {
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || "").trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || "").trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || "").trim();
  const folder = "mrc-international";
  const timestamp = String(Math.floor(Date.now() / 1e3));
  const resourceType = cloudinaryResourceType(mimeType);
  const signaturePayload = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto5.createHash("sha1").update(signaturePayload).digest("hex");
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(buffer)], { type: mimeType }), fileName);
  form.append("api_key", apiKey);
  form.append("timestamp", timestamp);
  form.append("folder", folder);
  form.append("signature", signature);
  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resourceType}/upload`;
  const res = await fetchFn(endpoint, { method: "POST", body: form });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Cloudinary upload failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  const data = await res.json();
  if (!data.secure_url) {
    throw new Error("Cloudinary upload did not return a secure URL.");
  }
  return {
    url: data.secure_url,
    provider: "cloudinary",
    storageKey: `${resourceType}:${data.public_id || ""}`
  };
}
async function deleteFromCloudinary(storageKey, fetchFn) {
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || "").trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || "").trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || "").trim();
  if (!cloudName || !apiKey || !apiSecret) return;
  const sepIdx = storageKey.indexOf(":");
  const resourceType = sepIdx > 0 ? storageKey.slice(0, sepIdx) : "image";
  const publicId = sepIdx > 0 ? storageKey.slice(sepIdx + 1) : storageKey;
  if (!publicId) return;
  const timestamp = String(Math.floor(Date.now() / 1e3));
  const signature = crypto5.createHash("sha1").update(`public_id=${publicId}&timestamp=${timestamp}${apiSecret}`).digest("hex");
  const body = new URLSearchParams({
    public_id: publicId,
    timestamp,
    api_key: apiKey,
    signature
  });
  await fetchFn(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${encodeURIComponent(resourceType)}/destroy`,
    { method: "POST", body }
  ).catch(() => {
  });
}
function hmacSha256(key, msg) {
  return crypto5.createHmac("sha256", key).update(msg, "utf8").digest();
}
function sha256Hex(data) {
  return crypto5.createHash("sha256").update(data).digest("hex");
}
function buildS3SigV4Headers(params) {
  const now = /* @__PURE__ */ new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const service = "s3";
  const headerPairs = [
    ["host", params.host],
    ["x-amz-content-sha256", params.payloadHash],
    ["x-amz-date", amzDate]
  ];
  if (params.contentType) {
    headerPairs.push(["content-type", params.contentType]);
  }
  headerPairs.sort((a, b) => a[0].localeCompare(b[0]));
  const canonicalHeaders = headerPairs.map(([k, v]) => `${k}:${v}
`).join("");
  const signedHeaders = headerPairs.map(([k]) => k).join(";");
  const canonicalRequest = [
    params.method,
    params.canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    params.payloadHash
  ].join("\n");
  const credentialScope = `${dateStamp}/${params.region}/${service}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest)
  ].join("\n");
  const kDate = hmacSha256(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, params.region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = crypto5.createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");
  const headers = {
    Authorization: `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    "x-amz-content-sha256": params.payloadHash,
    "x-amz-date": amzDate
  };
  if (params.contentType) {
    headers["Content-Type"] = params.contentType;
  }
  return headers;
}
async function uploadToS3(buffer, fileName, mimeType, fetchFn) {
  const bucket = (process.env.S3_BUCKET || "").trim();
  const region = (process.env.S3_REGION || "").trim();
  const accessKeyId = (process.env.S3_ACCESS_KEY_ID || "").trim();
  const secretAccessKey = (process.env.S3_SECRET_ACCESS_KEY || "").trim();
  const safeKey = `mrc-media/${Date.now()}-${crypto5.randomUUID().slice(0, 8)}-${path3.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  const host = `${bucket}.s3.${region}.amazonaws.com`;
  const canonicalUri = `/${safeKey.split("/").map(encodeURIComponent).join("/")}`;
  const payloadHash = sha256Hex(buffer);
  const headers = buildS3SigV4Headers({
    method: "PUT",
    host,
    canonicalUri,
    region,
    accessKeyId,
    secretAccessKey,
    payloadHash,
    contentType: mimeType
  });
  const url = `https://${host}${canonicalUri}`;
  const res = await fetchFn(url, {
    method: "PUT",
    headers,
    body: new Uint8Array(buffer)
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`S3 upload failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  return {
    url,
    provider: "s3",
    storageKey: safeKey
  };
}
async function deleteFromS3(storageKey, fetchFn) {
  const bucket = (process.env.S3_BUCKET || "").trim();
  const region = (process.env.S3_REGION || "").trim();
  const accessKeyId = (process.env.S3_ACCESS_KEY_ID || "").trim();
  const secretAccessKey = (process.env.S3_SECRET_ACCESS_KEY || "").trim();
  if (!bucket || !region || !accessKeyId || !secretAccessKey || !storageKey) return;
  const host = `${bucket}.s3.${region}.amazonaws.com`;
  const canonicalUri = `/${storageKey.split("/").map(encodeURIComponent).join("/")}`;
  const headers = buildS3SigV4Headers({
    method: "DELETE",
    host,
    canonicalUri,
    region,
    accessKeyId,
    secretAccessKey,
    payloadHash: sha256Hex("")
  });
  await fetchFn(`https://${host}${canonicalUri}`, { method: "DELETE", headers }).catch(() => {
  });
}
async function uploadMediaAsset(buffer, fileName, mimeType, ext, options) {
  const provider = getActiveMediaProvider();
  const fetchFn = options?.fetchFn || fetch;
  if (provider === "cloudinary") {
    return uploadToCloudinary(buffer, fileName, mimeType, fetchFn);
  }
  if (provider === "s3") {
    return uploadToS3(buffer, fileName, mimeType, fetchFn);
  }
  if (options?.isServerless) {
    throw new Error(
      "Durable media storage is not configured. Set Cloudinary (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET) or S3 (S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY) environment variables, or add an external HTTPS media URL."
    );
  }
  const storedName = `${Date.now()}-${crypto5.randomBytes(6).toString("hex")}${ext}`;
  const targetPath = path3.resolve(UPLOADS_DIR, storedName);
  if (!targetPath.startsWith(UPLOADS_DIR + path3.sep)) {
    throw new Error("Invalid upload target path.");
  }
  fs3.mkdirSync(UPLOADS_DIR, { recursive: true });
  fs3.writeFileSync(targetPath, buffer);
  return {
    url: `/uploads/${storedName}`,
    provider: "local",
    storageKey: storedName
  };
}
async function deleteStoredMediaObject(asset, fetchFn = fetch) {
  if (asset.storageProvider === "cloudinary" && asset.storageKey) {
    await deleteFromCloudinary(asset.storageKey, fetchFn);
    return;
  }
  if (asset.storageProvider === "s3" && asset.storageKey) {
    await deleteFromS3(asset.storageKey, fetchFn);
    return;
  }
  if (asset.url.startsWith("/uploads/")) {
    const fileName = path3.basename(asset.url);
    const resolved = path3.resolve(UPLOADS_DIR, fileName);
    if (resolved.startsWith(UPLOADS_DIR + path3.sep) && fs3.existsSync(resolved)) {
      fs3.unlinkSync(resolved);
    }
  }
}
function findMediaAssetReferences(state, targetUrl) {
  const url = targetUrl.trim();
  if (!url) return [];
  const refs = [];
  for (const cat of state.categories) {
    if (cat.imageUrl === url) refs.push({ type: "Category", id: cat.id, label: cat.name });
  }
  for (const prod of state.products) {
    if (prod.imageUrl === url || prod.gallery.includes(url) || prod.documents.some((d) => d.url === url)) {
      refs.push({ type: "Product", id: prod.id, label: prod.name });
    }
  }
  for (const srv of state.services) {
    if (srv.imageUrl === url) refs.push({ type: "Service", id: srv.id, label: srv.title });
  }
  for (const slide of state.banners) {
    if (slide.desktopImageUrl === url || slide.mobileImageUrl === url || slide.videoUrl === url || slide.videoPosterUrl === url) {
      refs.push({ type: "Banner", id: slide.id, label: slide.headline });
    }
  }
  for (const page of state.pages) {
    if (page.sections.some((s) => s.imageUrl === url)) {
      refs.push({ type: "Page", id: page.id, label: page.name });
    }
  }
  if (state.theme.logoImageUrl === url) {
    refs.push({ type: "Theme", id: "theme", label: "Brand Logo" });
  }
  return refs;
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
var DISCOVERY_PATHS = /* @__PURE__ */ new Set([
  "/sitemap.xml",
  "/sitemap_index.xml",
  "/rss.xml",
  "/feed.xml",
  "/atom.xml",
  "/llms.txt",
  "/llms-full.txt",
  "/ai.txt"
]);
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

// server/apiApp.ts
var SESSION_TTL_MS = SESSION_INACTIVITY_MS;
function rateLimit(keyPrefix, maxRequests, windowMs) {
  return createBoundedRateLimiter({ keyPrefix, maxRequests, windowMs });
}
function isSafeUrl(url) {
  if (!url || !url.trim()) return true;
  const trimmed = url.trim();
  if (trimmed.startsWith("/")) return true;
  if (trimmed.startsWith("#")) return true;
  try {
    const parsed = new URL(trimmed);
    return ["http:", "https:", "mailto:", "tel:"].includes(parsed.protocol);
  } catch {
    return false;
  }
}
function slugify(input) {
  return input.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 96);
}
function csvCell(val) {
  const s = String(val ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replaceAll('"', '""')}"`;
}
function getBearerToken(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  return token.length >= 20 ? token : null;
}
function getSigningSecret(userPasswordHash) {
  const envSecret = (process.env.SESSION_SECRET || "").trim();
  if (envSecret.length >= 12) return envSecret;
  const envPasscode = (process.env.ADMIN_BOOTSTRAP_PASSCODE || "").trim();
  if (envPasscode.length > 0) return `passcode:${envPasscode}:${userPasswordHash || ""}`;
  return userPasswordHash ? `user:${userPasswordHash}` : "";
}
function issueSessionToken(user, nowMs, expiresAtMs) {
  const secret = getSigningSecret(user.passwordHash);
  if (secret) {
    return signStatelessSessionToken(
      {
        uid: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        iat: nowMs,
        exp: expiresAtMs
      },
      secret
    );
  }
  return crypto6.randomBytes(32).toString("base64url");
}
function requireAuth(allowedRoles) {
  return async (req, res, next) => {
    const token = getBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: "Authentication required." });
    }
    const tokenHash = hashToken(token);
    const state = store.getState();
    const nowMs = Date.now();
    const isServerlessRuntime = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
    if (token.startsWith("v1.")) {
      const unverified = parseStatelessSessionPayload(token);
      if (!unverified) {
        return res.status(401).json({ error: "Session expired due to inactivity. Please sign in again." });
      }
      const matchedUser = state.users.find((u) => u.id === unverified.uid && u.active);
      const envPasscode = (process.env.ADMIN_BOOTSTRAP_PASSCODE || "").trim();
      let secret = "";
      let resolvedUser = null;
      if (matchedUser) {
        secret = getSigningSecret(matchedUser.passwordHash);
        resolvedUser = sanitizeUser(matchedUser);
      } else if (unverified.uid === "usr-env-admin" && envPasscode) {
        secret = getSigningSecret("");
        resolvedUser = {
          id: "usr-env-admin",
          name: unverified.name || "Super Administrator",
          email: unverified.email || defaultMailboxAddress("admin"),
          role: "SUPER_ADMIN",
          active: true,
          createdAt: new Date(unverified.iat).toISOString(),
          updatedAt: new Date(unverified.iat).toISOString(),
          lastLoginAt: new Date(unverified.iat).toISOString()
        };
      }
      const verified = resolvedUser && secret ? verifyStatelessSessionToken(token, secret, nowMs) : null;
      if (!verified || !resolvedUser) {
        return res.status(401).json({ error: "Session expired due to inactivity. Please sign in again." });
      }
      const session2 = state.sessions.find((s) => s.tokenHash === tokenHash);
      if (!isServerlessRuntime && (!session2 || isSessionExpired(session2, nowMs))) {
        return res.status(401).json({ error: "Session expired due to inactivity. Please sign in again." });
      }
      if (allowedRoles && !allowedRoles.includes(resolvedUser.role)) {
        return res.status(403).json({ error: "You do not have permission to perform this action." });
      }
      let nextExpiresAt2 = new Date(verified.exp).toISOString();
      if (session2 && shouldTouchSession(session2, nowMs)) {
        try {
          nextExpiresAt2 = await store.mutate((draft) => {
            const targetIdx = draft.sessions.findIndex((s) => s.tokenHash === tokenHash);
            if (targetIdx === -1) return new Date(verified.exp).toISOString();
            const touched = touchSessionRecord(draft.sessions[targetIdx], nowMs);
            draft.sessions[targetIdx] = touched;
            return touched.expiresAt;
          });
        } catch {
          nextExpiresAt2 = new Date(verified.exp).toISOString();
        }
      }
      req.adminUser = resolvedUser;
      req.sessionTokenHash = tokenHash;
      req.sessionExpiresAt = nextExpiresAt2;
      return next();
    }
    const session = state.sessions.find((s) => s.tokenHash === tokenHash);
    if (!session || isSessionExpired(session, nowMs)) {
      if (session) {
        await store.mutate((draft) => {
          draft.sessions = draft.sessions.filter((s) => !isSessionExpired(s, nowMs));
        }).catch(() => {
        });
      }
      return res.status(401).json({ error: "Session expired due to inactivity. Please sign in again." });
    }
    const user = state.users.find((u) => u.id === session.userId && u.active);
    if (!user) {
      return res.status(401).json({ error: "Account unavailable. Please sign in again." });
    }
    if (allowedRoles && !allowedRoles.includes(user.role)) {
      return res.status(403).json({ error: "You do not have permission to perform this action." });
    }
    let nextExpiresAt = session.expiresAt;
    if (shouldTouchSession(session, nowMs)) {
      try {
        nextExpiresAt = await store.mutate((draft) => {
          const targetIdx = draft.sessions.findIndex((s) => s.tokenHash === tokenHash);
          if (targetIdx === -1) return createSessionExpiry(nowMs);
          const touched = touchSessionRecord(draft.sessions[targetIdx], nowMs);
          draft.sessions[targetIdx] = touched;
          return touched.expiresAt;
        });
      } catch {
        nextExpiresAt = createSessionExpiry(nowMs);
      }
    }
    req.adminUser = sanitizeUser(user);
    req.sessionTokenHash = tokenHash;
    req.sessionExpiresAt = nextExpiresAt;
    return next();
  };
}
var CAN_VIEW_ADMIN = ["SUPER_ADMIN", "CONTENT_ADMIN", "SALES_USER", "READ_ONLY"];
var CAN_EDIT_CONTENT = ["SUPER_ADMIN", "CONTENT_ADMIN"];
var CAN_MANAGE_SALES = ["SUPER_ADMIN", "SALES_USER"];
var ONLY_SUPER_ADMIN = ["SUPER_ADMIN"];
var safeUrlSchema = z2.string().max(500).refine((v) => isSafeUrl(v), { message: "URL must use http, https, mailto, tel, or a relative path." });
var ATTACHMENTS_DIR = path4.resolve(UPLOADS_DIR, "attachments");
var setupSchema = z2.object({
  name: z2.string().trim().min(2).max(100),
  email: z2.string().trim().email().max(180),
  password: z2.string().min(10, "Password must be at least 10 characters.").max(128)
});
var loginSchema = z2.object({
  email: z2.string().trim().email().optional().default(""),
  password: z2.string().min(1).max(200)
});
var forgotPasswordSchema = z2.object({
  email: z2.string().trim().email().max(180)
});
var resetPasswordSchema = z2.object({
  token: z2.string().trim().min(20).max(240),
  password: z2.string().min(10, "Password must be at least 10 characters.").max(128)
});
var changePasswordSchema = z2.object({
  currentPassword: z2.string().min(1).max(200),
  newPassword: z2.string().min(10, "Password must be at least 10 characters.").max(128)
});
var PASSWORD_RESET_TTL_MS = 30 * 60 * 1e3;
var ALLOWED_UPLOAD_MIMES = {
  "image/jpeg": { ext: ".jpg", kind: "IMAGE", maxBytes: 8 * 1024 * 1024 },
  "image/png": { ext: ".png", kind: "IMAGE", maxBytes: 8 * 1024 * 1024 },
  "image/webp": { ext: ".webp", kind: "IMAGE", maxBytes: 8 * 1024 * 1024 },
  "image/gif": { ext: ".gif", kind: "IMAGE", maxBytes: 6 * 1024 * 1024 },
  "application/pdf": { ext: ".pdf", kind: "DOCUMENT", maxBytes: 12 * 1024 * 1024 },
  "video/mp4": { ext: ".mp4", kind: "VIDEO", maxBytes: 16 * 1024 * 1024 },
  "video/webm": { ext: ".webm", kind: "VIDEO", maxBytes: 16 * 1024 * 1024 }
};
function createApiApp(options = {}) {
  const app2 = express();
  app2.disable("x-powered-by");
  app2.set("trust proxy", 1);
  app2.use((req, res, next) => {
    const isPublicPage = req.method === "GET" && !req.path.startsWith("/api") && !req.path.startsWith("/admin");
    const indexingEnabled = isPublicPage && resolveSeoSettings(store.getState().settings.seo).searchIndexingEnabled;
    if (!indexingEnabled) {
      antiIndexMiddleware(req, res, next);
      return;
    }
    res.removeHeader("X-Robots-Tag");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    next();
  });
  app2.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    next();
  });
  app2.use(botProtectionMiddleware);
  app2.use((req, res, next) => {
    const p = (req.path || "").toLowerCase();
    if (DISCOVERY_PATHS.has(p)) {
      res.setHeader("Cache-Control", "no-store");
      const sitemapAllowed = process.env.ALLOW_SITEMAP === "true" || resolveSeoSettings(store.getState().settings.seo).allowSitemap;
      if (p === "/sitemap.xml" && sitemapAllowed) {
        return next();
      }
      return res.status(410).type("text/plain").send("Not available.");
    }
    return next();
  });
  app2.use(express.json({ limit: "20mb" }));
  const publicBurstLimit = rateLimit("public-burst", 25, 5 * 1e3);
  const publicReadLimit = rateLimit("public-read", 90, 60 * 1e3);
  const publicSearchLimit = rateLimit("public-search", 45, 60 * 1e3);
  if (options.mountExtraRoutes) {
    options.mountExtraRoutes(app2);
  }
  app2.use("/api", async (req, res, next) => {
    if (req.path === "/health" || !isNeonConfigured()) {
      return next();
    }
    try {
      await store.ensureFresh();
      return next();
    } catch (err) {
      const hint = describeDbErrorHint(err);
      console.error("[api] Neon CMS sync failed:", redactErrorText(err));
      return res.status(500).json({ error: `Unable to load data from the database. ${hint}` });
    }
  });
  app2.use("/api/public", publicApiHeadersMiddleware, publicBurstLimit, publicReadLimit);
  app2.get("/api/public/products", publicSearchLimit);
  app2.get("/api/health", (_req, res) => {
    const emailSettings = resolveRuntimeEmailSettings(store.getState().emailSettings);
    const provider = resolveActiveProvider(emailSettings.provider);
    const smtp = resolveSmtpConfig();
    const neonConfigured = isNeonConfigured();
    return res.json({
      ok: true,
      authAvailable: true,
      storageMode: neonConfigured ? "neon" : "local",
      neonConfigured,
      mediaStorage: getActiveMediaProvider(),
      durableMediaConfigured: isDurableMediaConfigured(),
      smtpConfigured: Boolean(smtp && (!smtp.isGmail || smtp.user && smtp.pass)),
      emailProviderActive: provider.provider !== "none"
    });
  });
  const SITEMAP_STATIC_PATHS = ["/", "/products", "/services", "/lets-talk", "/request-quote"];
  const SITEMAP_RESERVED_SLUGS = /* @__PURE__ */ new Set([
    "admin",
    "api",
    "products",
    "services",
    "lets-talk",
    "quote-list",
    "request-quote",
    "confirmation",
    "pages",
    "uploads",
    "assets"
  ]);
  function escapeXmlText(value) {
    return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
  }
  app2.get("/sitemap.xml", async (req, res) => {
    try {
      await store.ensureFresh();
    } catch {
    }
    const state = store.getState();
    const seo = resolveSeoSettings(state.settings.seo);
    if (!seo.allowSitemap || !seo.searchIndexingEnabled) {
      return res.status(410).type("text/plain").send("Not available.");
    }
    const base = (process.env.APP_URL || state.settings.canonicalBaseUrl || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "");
    const entries = [];
    for (const p of SITEMAP_STATIC_PATHS) {
      entries.push({ loc: `${base}${p === "/" ? "/" : p}`, priority: p === "/" ? "1.0" : "0.8" });
    }
    for (const cat of state.categories.filter((c) => c.status === "PUBLISHED")) {
      entries.push({
        loc: `${base}/products/category/${encodeURIComponent(cat.slug)}`,
        lastmod: cat.updatedAt,
        priority: "0.7"
      });
    }
    for (const product of state.products.filter((p) => p.status === "PUBLISHED")) {
      entries.push({
        loc: `${base}/products/${encodeURIComponent(product.slug)}`,
        lastmod: product.updatedAt,
        priority: "0.8"
      });
    }
    for (const service of state.services.filter((s) => s.status === "PUBLISHED")) {
      entries.push({
        loc: `${base}/services/${encodeURIComponent(service.slug)}`,
        lastmod: service.updatedAt,
        priority: "0.7"
      });
    }
    for (const page of state.pages.filter((p) => p.status === "PUBLISHED")) {
      if (SITEMAP_RESERVED_SLUGS.has(page.slug)) continue;
      entries.push({
        loc: `${base}/${encodeURIComponent(page.slug)}`,
        lastmod: page.updatedAt,
        priority: "0.5"
      });
    }
    const body = entries.map(
      (e) => `  <url>
    <loc>${escapeXmlText(e.loc)}</loc>${e.lastmod ? `
    <lastmod>${escapeXmlText(e.lastmod.slice(0, 10))}</lastmod>` : ""}
    <changefreq>weekly</changefreq>
    <priority>${e.priority}</priority>
  </url>`
    ).join("\n");
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</urlset>
`);
  });
  function buildPublicBootstrap(includeDrafts) {
    const state = store.getState();
    const relevantProducts = includeDrafts ? state.products : state.products.filter((p) => p.status === "PUBLISHED");
    const categories = state.categories.filter((c) => includeDrafts || c.status === "PUBLISHED").sort((a, b) => a.displayOrder - b.displayOrder).map((cat) => ({
      ...cat,
      productCount: relevantProducts.filter((p) => p.categoryId === cat.id).length
    }));
    const services = state.services.filter((s) => includeDrafts || s.status === "PUBLISHED").sort((a, b) => a.displayOrder - b.displayOrder);
    const banners = state.banners.filter((b) => includeDrafts || b.status === "PUBLISHED").sort((a, b) => a.displayOrder - b.displayOrder);
    const navigation = state.navigation.filter((n) => includeDrafts || n.visible).sort((a, b) => a.displayOrder - b.displayOrder);
    const pagesMap = {};
    for (const page of state.pages.filter((p) => includeDrafts || p.status === "PUBLISHED")) {
      const { revisions: _rev, ...rest } = page;
      pagesMap[page.slug] = {
        ...rest,
        sections: [...rest.sections].filter((s) => includeDrafts || s.visible).sort((a, b) => a.displayOrder - b.displayOrder)
      };
    }
    const theme = {
      ...state.theme,
      logoImageUrl: state.theme.logoImageUrl || DEFAULT_LOGO_URL,
      colorMode: state.theme.colorMode || "light"
    };
    const settings = enrichSettingsForResponse(state.settings);
    return {
      settings,
      theme,
      navigation,
      banners,
      bannerConfig: state.bannerConfig,
      categories,
      services,
      pages: pagesMap
    };
  }
  app2.get("/api/public/bootstrap", (_req, res) => {
    return res.json(buildPublicBootstrap(false));
  });
  app2.get("/api/admin/preview/bootstrap", requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    return res.json({ ...buildPublicBootstrap(true), isPreview: true });
  });
  app2.get("/api/public/categories", (_req, res) => {
    const state = store.getState();
    const publishedProducts = state.products.filter((p) => p.status === "PUBLISHED");
    const categories = state.categories.filter((c) => c.status === "PUBLISHED").sort((a, b) => a.displayOrder - b.displayOrder).map((cat) => ({
      ...cat,
      productCount: publishedProducts.filter((p) => p.categoryId === cat.id).length
    }));
    return res.json({ categories });
  });
  app2.get("/api/public/products", (req, res) => {
    const state = store.getState();
    const search = String(req.query.q || "").trim().toLowerCase();
    const categorySlug = String(req.query.category || "").trim().toLowerCase();
    const sort = String(req.query.sort || "order");
    const featured = req.query.featured === "true";
    const catById = new Map(state.categories.filter((c) => c.status === "PUBLISHED").map((c) => [c.id, c]));
    let list = state.products.filter((p) => p.status === "PUBLISHED" && catById.has(p.categoryId));
    if (categorySlug && categorySlug !== "all") {
      const matchedCat = Array.from(catById.values()).find((c) => c.slug.toLowerCase() === categorySlug);
      if (matchedCat) {
        list = list.filter((p) => p.categoryId === matchedCat.id);
      } else {
        list = [];
      }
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
  app2.get("/api/public/products/:slug", (req, res) => {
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
  app2.get("/api/public/services", (_req, res) => {
    const services = store.getState().services.filter((s) => s.status === "PUBLISHED").sort((a, b) => a.displayOrder - b.displayOrder);
    return res.json({ services });
  });
  app2.get("/api/public/services/:slug", (req, res) => {
    const service = store.getState().services.find((s) => s.slug === req.params.slug && s.status === "PUBLISHED");
    if (!service) return res.status(404).json({ error: "Service not found." });
    return res.json({ service });
  });
  app2.post("/api/public/rfq", rateLimit("rfq", 15, 10 * 60 * 1e3), async (req, res) => {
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
      const state = store.getState();
      const emailSettings = resolveRuntimeEmailSettings(state.emailSettings);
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
        emailSettings,
        branding: {
          companyName: state.settings.companyName,
          companyAddress: state.settings.address,
          colors: themeToEmailColors(state.theme)
        }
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
  app2.post("/api/public/enquiries", rateLimit("enq", 20, 10 * 60 * 1e3), async (req, res) => {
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
      const state = store.getState();
      const emailSettings = resolveRuntimeEmailSettings(state.emailSettings);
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
        emailSettings,
        branding: {
          companyName: state.settings.companyName,
          companyAddress: state.settings.address,
          colors: themeToEmailColors(state.theme)
        }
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
  app2.get("/api/auth/status", (_req, res) => {
    const state = store.getState();
    const hasEnvPasscode = Boolean(process.env.ADMIN_BOOTSTRAP_PASSCODE && process.env.ADMIN_BOOTSTRAP_PASSCODE.trim());
    const hasUsers = state.users.length > 0;
    return res.json({
      needsSetup: !hasUsers && !hasEnvPasscode,
      hasEnvPasscode
    });
  });
  app2.post("/api/auth/setup", rateLimit("auth-setup", 10, 15 * 60 * 1e3), async (req, res) => {
    const hasEnvPasscode = Boolean(process.env.ADMIN_BOOTSTRAP_PASSCODE && process.env.ADMIN_BOOTSTRAP_PASSCODE.trim());
    if (hasEnvPasscode) {
      return res.status(409).json({
        error: "An administrator passcode is configured in server environment variables. Please sign in directly."
      });
    }
    const parsed = setupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid setup data." });
    }
    try {
      const created = await store.mutate((draft) => {
        if (draft.users.length > 0) {
          throw new Error("ALREADY_CLAIMED");
        }
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const { hash, salt } = hashPassword(parsed.data.password);
        const user = {
          id: generateId("usr"),
          name: parsed.data.name,
          email: parsed.data.email.toLowerCase(),
          role: "SUPER_ADMIN",
          active: true,
          passwordHash: hash,
          passwordSalt: salt,
          createdAt: now,
          updatedAt: now,
          lastLoginAt: now
        };
        draft.users.push(user);
        const nowMs = Date.now();
        const expiresAtMs = nowMs + SESSION_TTL_MS;
        const token = issueSessionToken(user, nowMs, expiresAtMs);
        const expiresAt = new Date(expiresAtMs).toISOString();
        draft.sessions.push({
          tokenHash: hashToken(token),
          userId: user.id,
          createdAt: now,
          lastActivityAt: now,
          expiresAt
        });
        store.appendAudit(draft, sanitizeUser(user), "SETUP", "USER", "Initial Super Admin account claimed.", user.id);
        return { token, user: sanitizeUser(user), expiresAt, inactivityTimeoutMs: SESSION_TTL_MS };
      });
      return res.status(201).json(created);
    } catch (err) {
      if (err instanceof Error && err.message === "ALREADY_CLAIMED") {
        return res.status(409).json({ error: "Administrator setup has already been completed. Please sign in." });
      }
      return res.status(500).json({ error: "Unable to complete administrator setup." });
    }
  });
  app2.post("/api/auth/login", rateLimit("auth-login", 15, 10 * 60 * 1e3), async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Please enter valid credentials." });
    }
    const { email, password } = parsed.data;
    const envPasscode = (process.env.ADMIN_BOOTSTRAP_PASSCODE || "").trim();
    try {
      if (envPasscode && password.length === envPasscode.length) {
        const a = Buffer.from(password, "utf8");
        const b = Buffer.from(envPasscode, "utf8");
        if (crypto6.timingSafeEqual(a, b)) {
          const result2 = await store.mutate((draft) => {
            const nowMs = Date.now();
            const now = new Date(nowMs).toISOString();
            let user = draft.users.find((u) => u.role === "SUPER_ADMIN");
            if (!user) {
              const { hash, salt } = hashPassword(crypto6.randomBytes(24).toString("hex"));
              user = {
                id: "usr-env-admin",
                name: "Super Administrator",
                email: email.toLowerCase() || defaultMailboxAddress("admin"),
                role: "SUPER_ADMIN",
                active: true,
                passwordHash: hash,
                passwordSalt: salt,
                createdAt: now,
                updatedAt: now,
                lastLoginAt: now
              };
              draft.users.push(user);
            } else {
              user.lastLoginAt = now;
            }
            const expiresAtMs = nowMs + SESSION_TTL_MS;
            const token = issueSessionToken(user, nowMs, expiresAtMs);
            const expiresAt = new Date(expiresAtMs).toISOString();
            draft.sessions.push({
              tokenHash: hashToken(token),
              userId: user.id,
              createdAt: now,
              lastActivityAt: now,
              expiresAt
            });
            store.appendAudit(draft, sanitizeUser(user), "LOGIN", "SESSION", "Administrator signed in.");
            return { token, user: sanitizeUser(user), expiresAt, inactivityTimeoutMs: SESSION_TTL_MS };
          });
          return res.json(result2);
        }
      }
      const state = store.getState();
      const matched = state.users.find((u) => u.email.toLowerCase() === email.toLowerCase() && u.active);
      if (!matched || !verifyPassword(password, matched.passwordHash, matched.passwordSalt)) {
        return res.status(401).json({ error: "Invalid email or password." });
      }
      const result = await store.mutate((draft) => {
        const nowMs = Date.now();
        const now = new Date(nowMs).toISOString();
        const user = draft.users.find((u) => u.id === matched.id);
        if (!user) throw new Error("User not found");
        user.lastLoginAt = now;
        draft.sessions = draft.sessions.filter((s) => !isSessionExpired(s, nowMs));
        const expiresAtMs = nowMs + SESSION_TTL_MS;
        const token = issueSessionToken(user, nowMs, expiresAtMs);
        const expiresAt = new Date(expiresAtMs).toISOString();
        draft.sessions.push({
          tokenHash: hashToken(token),
          userId: user.id,
          createdAt: now,
          lastActivityAt: now,
          expiresAt
        });
        store.appendAudit(draft, sanitizeUser(user), "LOGIN", "SESSION", "User signed in to CMS.");
        return { token, user: sanitizeUser(user), expiresAt, inactivityTimeoutMs: SESSION_TTL_MS };
      });
      return res.json(result);
    } catch (err) {
      console.error("[api] /api/auth/login failed:", redactErrorText(err));
      return res.status(500).json({ error: `Unable to complete sign-in. ${describeDbErrorHint(err)}` });
    }
  });
  app2.post("/api/auth/forgot-password", rateLimit("auth-forgot", 8, 15 * 60 * 1e3), async (req, res) => {
    const parsed = forgotPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Please enter a valid email address." });
    }
    const email = parsed.data.email.toLowerCase();
    const state = store.getState();
    const user = state.users.find((u) => u.email.toLowerCase() === email && u.active);
    if (!user) {
      return res.json({
        ok: true,
        message: "If an account exists for that email, a password reset link has been sent."
      });
    }
    const rawToken = crypto6.randomBytes(32).toString("base64url");
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + PASSWORD_RESET_TTL_MS).toISOString();
    const tokenId = generateId("prt");
    try {
      await store.mutate((draft) => {
        draft.passwordResetTokens = draft.passwordResetTokens.filter(
          (t) => t.userId !== user.id || t.usedAt || new Date(t.expiresAt).getTime() <= nowMs
        );
        draft.passwordResetTokens.push({
          id: tokenId,
          userId: user.id,
          email: user.email,
          tokenHash: hashToken(rawToken),
          createdAt: now,
          expiresAt
        });
        store.appendAudit(
          draft,
          { name: user.name, email: user.email, role: user.role },
          "PASSWORD_RESET_REQUESTED",
          "USER",
          `Password reset requested for ${user.email}.`,
          user.id
        );
      });
      const settings = store.getState().settings;
      const baseUrl = (process.env.APP_URL || settings.canonicalBaseUrl || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "");
      const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
      const emailSettings = resolveRuntimeEmailSettings(store.getState().emailSettings);
      const subject = `${settings.companyName || DEFAULT_WEBSITE_SETTINGS.companyName} | CMS Password Reset`;
      const htmlBody = buildPasswordResetEmailHtml({
        resetUrl,
        expiresAt: new Date(expiresAt).toUTCString(),
        userName: user.name,
        companyName: settings.companyName,
        companyAddress: settings.address,
        colors: themeToEmailColors(store.getState().theme)
      });
      const result = await dispatchEmail({
        settings: emailSettings,
        to: [user.email],
        subject,
        htmlBody
      });
      if (result.status !== "SENT") {
        console.warn("[api/auth/forgot-password] Reset email not sent:", result.errorMessage || result.status);
      }
      try {
        const logBase = {
          relatedType: "PASSWORD_RESET",
          relatedId: tokenId,
          referenceNumber: `PWD-${tokenId.slice(-8).toUpperCase()}`,
          recipientRole: "USER",
          dedupeKey: `PASSWORD_RESET:${tokenId}:USER`,
          to: [user.email],
          cc: [],
          subject,
          htmlBody
        };
        if (isNeonConfigured()) {
          const reserved = await reserveEmailLogInNeon(logBase);
          if (reserved.log) {
            await updateEmailLogResultInNeon({
              logId: reserved.log.id,
              relatedType: "PASSWORD_RESET",
              relatedId: tokenId,
              recipientRole: "USER",
              status: result.status,
              providerUsed: result.providerUsed,
              providerMessageId: result.providerMessageId,
              errorMessage: result.errorMessage,
              attemptsUsed: result.attemptsUsed
            });
          }
        } else {
          const logTime = (/* @__PURE__ */ new Date()).toISOString();
          await store.mutate((draft) => {
            draft.emailLogs.unshift({
              id: generateId("eml"),
              ...logBase,
              status: result.status,
              providerUsed: result.providerUsed,
              providerMessageId: result.providerMessageId,
              errorMessage: result.errorMessage,
              attempts: result.attemptsUsed,
              createdAt: logTime,
              lastAttemptAt: logTime,
              sentAt: result.status === "SENT" ? logTime : void 0
            });
          });
        }
      } catch (logErr) {
        console.error("[api/auth/forgot-password] Failed to record email log:", redactErrorText(logErr));
      }
    } catch (err) {
      console.error("[api/auth/forgot-password] failed:", redactErrorText(err));
      return res.status(500).json({ error: `Unable to process password reset request. ${describeDbErrorHint(err)}` });
    }
    return res.json({
      ok: true,
      message: "If an account exists for that email, a password reset link has been sent."
    });
  });
  app2.post("/api/auth/reset-password", rateLimit("auth-reset", 10, 15 * 60 * 1e3), async (req, res) => {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid reset request." });
    }
    const tokenHash = hashToken(parsed.data.token);
    const nowMs = Date.now();
    const record = store.getState().passwordResetTokens.find((t) => t.tokenHash === tokenHash && !t.usedAt && new Date(t.expiresAt).getTime() > nowMs);
    if (!record) {
      return res.status(400).json({ error: "This password reset link is invalid or has expired." });
    }
    try {
      const session = await store.mutate((draft) => {
        const idx = draft.passwordResetTokens.findIndex((t) => t.id === record.id && !t.usedAt);
        if (idx === -1 || new Date(draft.passwordResetTokens[idx].expiresAt).getTime() <= Date.now()) {
          throw new Error("INVALID_TOKEN");
        }
        const user = draft.users.find((u) => u.id === record.userId && u.active);
        if (!user) throw new Error("USER_NOT_FOUND");
        const { hash, salt } = hashPassword(parsed.data.password);
        user.passwordHash = hash;
        user.passwordSalt = salt;
        user.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        draft.passwordResetTokens[idx].usedAt = (/* @__PURE__ */ new Date()).toISOString();
        draft.sessions = draft.sessions.filter((s) => s.userId !== user.id);
        const sessionNowMs = Date.now();
        const sessionNow = new Date(sessionNowMs).toISOString();
        const sessionExpiresAtMs = sessionNowMs + SESSION_TTL_MS;
        const sessionToken = issueSessionToken(user, sessionNowMs, sessionExpiresAtMs);
        const sessionExpiresAt = new Date(sessionExpiresAtMs).toISOString();
        draft.sessions.push({
          tokenHash: hashToken(sessionToken),
          userId: user.id,
          createdAt: sessionNow,
          lastActivityAt: sessionNow,
          expiresAt: sessionExpiresAt
        });
        store.appendAudit(
          draft,
          { name: user.name, email: user.email, role: user.role },
          "PASSWORD_RESET",
          "USER",
          `Password reset completed for ${user.email}.`,
          user.id
        );
        store.appendAudit(draft, sanitizeUser(user), "LOGIN", "SESSION", "User signed in after password reset.");
        return { token: sessionToken, user: sanitizeUser(user), expiresAt: sessionExpiresAt, inactivityTimeoutMs: SESSION_TTL_MS };
      });
      return res.json({ ok: true, message: "Password updated. Signing you in\u2026", ...session });
    } catch (err) {
      if (err instanceof Error && (err.message === "INVALID_TOKEN" || err.message === "USER_NOT_FOUND")) {
        return res.status(400).json({ error: "This password reset link is invalid or has expired." });
      }
      console.error("[api/auth/reset-password] failed:", redactErrorText(err));
      return res.status(500).json({ error: `Unable to reset password. ${describeDbErrorHint(err)}` });
    }
  });
  app2.post("/api/auth/logout", requireAuth(CAN_VIEW_ADMIN), async (req, res) => {
    try {
      await store.mutate((draft) => {
        draft.sessions = draft.sessions.filter((s) => s.tokenHash !== req.sessionTokenHash);
        if (req.adminUser) {
          store.appendAudit(draft, req.adminUser, "LOGOUT", "SESSION", "User signed out of CMS.");
        }
      });
      return res.json({ ok: true });
    } catch (err) {
      console.error("[api] /api/auth/logout failed:", redactErrorText(err));
      return res.status(500).json({ error: `Unable to sign out cleanly. ${describeDbErrorHint(err)}` });
    }
  });
  app2.get("/api/auth/me", requireAuth(CAN_VIEW_ADMIN), (req, res) => {
    return res.json({
      user: req.adminUser,
      expiresAt: req.sessionExpiresAt,
      inactivityTimeoutMs: SESSION_TTL_MS
    });
  });
  app2.post("/api/auth/change-password", rateLimit("auth-change-password", 10, 15 * 60 * 1e3), requireAuth(CAN_VIEW_ADMIN), async (req, res) => {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid password update request." });
    }
    const state = store.getState();
    const user = state.users.find((u) => u.id === req.adminUser?.id);
    if (!user) {
      return res.status(404).json({ error: "User account not found." });
    }
    const envPasscode = (process.env.ADMIN_BOOTSTRAP_PASSCODE || "").trim();
    let currentPasswordValid = Boolean(user.passwordHash && verifyPassword(parsed.data.currentPassword, user.passwordHash, user.passwordSalt));
    if (!currentPasswordValid && envPasscode && user.role === "SUPER_ADMIN" && parsed.data.currentPassword.length === envPasscode.length) {
      const a = Buffer.from(parsed.data.currentPassword, "utf8");
      const b = Buffer.from(envPasscode, "utf8");
      currentPasswordValid = crypto6.timingSafeEqual(a, b);
    }
    if (!currentPasswordValid) {
      return res.status(400).json({ error: "Current password is incorrect." });
    }
    try {
      const result = await store.mutate((draft) => {
        const target = draft.users.find((u) => u.id === user.id);
        if (!target) throw new Error("USER_NOT_FOUND");
        const { hash, salt } = hashPassword(parsed.data.newPassword);
        target.passwordHash = hash;
        target.passwordSalt = salt;
        target.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        draft.sessions = draft.sessions.filter((s) => s.userId !== target.id);
        const nowMs = Date.now();
        const expiresAtMs = nowMs + SESSION_TTL_MS;
        const token = issueSessionToken(target, nowMs, expiresAtMs);
        const expiresAt = new Date(expiresAtMs).toISOString();
        const now = new Date(nowMs).toISOString();
        draft.sessions.push({
          tokenHash: hashToken(token),
          userId: target.id,
          createdAt: now,
          lastActivityAt: now,
          expiresAt
        });
        store.appendAudit(
          draft,
          req.adminUser,
          "PASSWORD_CHANGE",
          "USER",
          `Password changed for ${target.email}.`,
          target.id
        );
        return { token, user: sanitizeUser(target), expiresAt, inactivityTimeoutMs: SESSION_TTL_MS };
      });
      return res.json({ ok: true, message: "Password updated successfully.", ...result });
    } catch (err) {
      console.error("[api/auth/change-password] failed:", redactErrorText(err));
      return res.status(500).json({ error: `Unable to update password. ${describeDbErrorHint(err)}` });
    }
  });
  app2.get("/api/admin/dashboard", requireAuth(CAN_VIEW_ADMIN), async (_req, res) => {
    const state = store.getState();
    let enquiries = state.enquiries;
    let quotations = state.quotations;
    if (isNeonConfigured()) {
      try {
        [enquiries, quotations] = await Promise.all([
          listEnquiriesFromNeon(),
          listQuotationsFromNeon()
        ]);
      } catch (err) {
        const hint = describeDbErrorHint(err);
        console.error("[api/admin/dashboard] Neon read failed:", err instanceof Error ? err.message : err);
        return res.status(500).json({ error: `Unable to load dashboard metrics from the database. ${hint}` });
      }
    }
    const totalProducts = state.products.length;
    const publishedProducts = state.products.filter((p) => p.status === "PUBLISHED").length;
    const totalCategories = state.categories.length;
    const totalServices = state.services.length;
    const totalEnquiries = enquiries.length;
    const newEnquiries = enquiries.filter((e) => e.status === "NEW").length;
    const pendingQuotations = quotations.filter(
      (q) => q.status === "NEW" || q.status === "UNDER_REVIEW" || q.status === "QUOTED"
    ).length;
    const closedQuotations = quotations.filter((q) => q.status === "CLOSED" || q.status === "ACCEPTED").length;
    const productCounts = /* @__PURE__ */ new Map();
    for (const q of quotations) {
      for (const item of q.items) {
        const cur = productCounts.get(item.productName) || { name: item.productName, count: 0 };
        cur.count += item.quantity;
        productCounts.set(item.productName, cur);
      }
    }
    for (const e of enquiries) {
      if (e.productName) {
        const cur = productCounts.get(e.productName) || { name: e.productName, count: 0 };
        cur.count += 1;
        productCounts.set(e.productName, cur);
      }
    }
    const serviceCounts = /* @__PURE__ */ new Map();
    for (const e of enquiries) {
      if (e.serviceName) {
        const cur = serviceCounts.get(e.serviceName) || { name: e.serviceName, count: 0 };
        cur.count += 1;
        serviceCounts.set(e.serviceName, cur);
      }
    }
    const trendDays = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = /* @__PURE__ */ new Date();
      d.setDate(d.getDate() - i);
      const dayKey = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
      trendDays.push({
        date: label,
        enquiries: enquiries.filter((e) => e.createdAt.slice(0, 10) === dayKey).length,
        quotations: quotations.filter((q) => q.createdAt.slice(0, 10) === dayKey).length
      });
    }
    const recentSubmissions = [
      ...quotations.slice(0, 6).map((q) => ({
        id: q.id,
        type: "QUOTATION",
        referenceNumber: q.referenceNumber,
        customerName: q.fullName,
        companyName: q.companyName || "",
        status: q.status,
        summary: `${q.items.length} item${q.items.length === 1 ? "" : "s"} requested`,
        createdAt: q.createdAt
      })),
      ...enquiries.slice(0, 6).map((e) => ({
        id: e.id,
        type: "ENQUIRY",
        referenceNumber: e.referenceNumber,
        customerName: e.fullName,
        companyName: e.companyName || "",
        status: e.status,
        summary: e.serviceName || e.productName || `${e.enquiryType} enquiry`,
        createdAt: e.createdAt
      }))
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8);
    return res.json({
      metrics: {
        totalProducts,
        publishedProducts,
        totalCategories,
        totalServices,
        totalEnquiries,
        newEnquiries,
        pendingQuotations,
        closedQuotations
      },
      trends: trendDays,
      topProducts: Array.from(productCounts.values()).sort((a, b) => b.count - a.count).slice(0, 5),
      topServices: Array.from(serviceCounts.values()).sort((a, b) => b.count - a.count).slice(0, 5),
      recentSubmissions
    });
  });
  app2.get("/api/admin/categories", requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    const state = store.getState();
    const list = [...state.categories].sort((a, b) => a.displayOrder - b.displayOrder).map((c) => ({
      ...c,
      productCount: state.products.filter((p) => p.categoryId === c.id).length
    }));
    return res.json({ categories: list });
  });
  app2.post("/api/admin/categories", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    const hexColorSchema = z2.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Accent color must be a valid 6-digit hex color (e.g. #RRGGBB).").optional();
    const schema = z2.object({
      name: z2.string().trim().min(2).max(100),
      slug: z2.string().trim().optional(),
      shortDescription: z2.string().trim().max(500).default(""),
      imageUrl: safeUrlSchema.default(""),
      accentHex: hexColorSchema,
      accentTextHex: hexColorSchema,
      displayOrder: z2.number().int().min(0).default(1),
      status: z2.enum(["PUBLISHED", "DRAFT", "ARCHIVED"]).default("PUBLISHED"),
      seoTitle: z2.string().trim().max(160).optional(),
      seoDescription: z2.string().trim().max(320).optional()
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid category." });
    const created = await store.mutate((draft) => {
      const slug = slugify(parsed.data.slug || parsed.data.name);
      if (!slug) throw new Error("Invalid category slug.");
      const exists = draft.categories.some((c) => c.slug === slug);
      const finalSlug = exists ? `${slug}-${Date.now().toString().slice(-4)}` : slug;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const category = {
        id: generateId("cat"),
        slug: finalSlug,
        name: parsed.data.name,
        shortDescription: parsed.data.shortDescription,
        imageUrl: parsed.data.imageUrl,
        accentHex: parsed.data.accentHex,
        accentTextHex: parsed.data.accentTextHex,
        displayOrder: parsed.data.displayOrder,
        status: parsed.data.status,
        seoTitle: parsed.data.seoTitle,
        seoDescription: parsed.data.seoDescription,
        createdAt: now,
        updatedAt: now
      };
      draft.categories.push(category);
      store.appendAudit(draft, req.adminUser, "CREATE", "CATEGORY", `Created category "${category.name}".`, category.id);
      return category;
    });
    return res.status(201).json({ category: created });
  });
  app2.put("/api/admin/categories/:id", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    const hexColorSchema = z2.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Accent color must be a valid 6-digit hex color (e.g. #RRGGBB).").optional();
    const schema = z2.object({
      name: z2.string().trim().min(2).max(100),
      slug: z2.string().trim().optional(),
      shortDescription: z2.string().trim().max(500).default(""),
      imageUrl: safeUrlSchema.default(""),
      accentHex: hexColorSchema,
      accentTextHex: hexColorSchema,
      displayOrder: z2.number().int().min(0).default(1),
      status: z2.enum(["PUBLISHED", "DRAFT", "ARCHIVED"]).default("PUBLISHED"),
      seoTitle: z2.string().trim().max(160).optional(),
      seoDescription: z2.string().trim().max(320).optional()
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid category." });
    try {
      const updated = await store.mutate((draft) => {
        const cat = draft.categories.find((c) => c.id === req.params.id);
        if (!cat) throw new Error("NOT_FOUND");
        cat.name = parsed.data.name;
        if (parsed.data.slug) cat.slug = slugify(parsed.data.slug) || cat.slug;
        cat.shortDescription = parsed.data.shortDescription;
        cat.imageUrl = parsed.data.imageUrl;
        cat.accentHex = parsed.data.accentHex;
        cat.accentTextHex = parsed.data.accentTextHex;
        cat.displayOrder = parsed.data.displayOrder;
        cat.status = parsed.data.status;
        cat.seoTitle = parsed.data.seoTitle;
        cat.seoDescription = parsed.data.seoDescription;
        cat.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        store.appendAudit(draft, req.adminUser, "UPDATE", "CATEGORY", `Updated category "${cat.name}".`, cat.id);
        return cat;
      });
      return res.json({ category: updated });
    } catch {
      return res.status(404).json({ error: "Category not found." });
    }
  });
  app2.delete("/api/admin/categories/:id", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    try {
      await store.mutate((draft) => {
        const hasProducts = draft.products.some((p) => p.categoryId === req.params.id && p.status !== "ARCHIVED");
        if (hasProducts) {
          throw new Error("HAS_PRODUCTS");
        }
        const idx = draft.categories.findIndex((c) => c.id === req.params.id);
        if (idx === -1) throw new Error("NOT_FOUND");
        const [removed] = draft.categories.splice(idx, 1);
        store.appendAudit(draft, req.adminUser, "DELETE", "CATEGORY", `Deleted category "${removed.name}".`, removed.id);
      });
      return res.json({ ok: true });
    } catch (err) {
      if (err instanceof Error && err.message === "HAS_PRODUCTS") {
        return res.status(409).json({ error: "Archive or reassign products in this category before deleting it." });
      }
      return res.status(404).json({ error: "Category not found." });
    }
  });
  const productSchema = z2.object({
    name: z2.string().trim().min(2).max(160),
    slug: z2.string().trim().optional(),
    categoryId: z2.string().trim().min(1),
    shortName: z2.string().trim().max(40).optional().default(""),
    acronyms: z2.array(z2.string().trim().max(40)).optional().default([]),
    manufacturer: z2.string().trim().max(100).optional().default(""),
    modelNumber: z2.string().trim().max(100).optional().default(""),
    sku: z2.string().trim().max(100).optional().default(""),
    shortDescription: z2.string().trim().max(500).default(""),
    description: z2.string().trim().max(5e3).default(""),
    applications: z2.array(z2.string().trim().max(200)).optional().default([]),
    imageUrl: safeUrlSchema.default(""),
    gallery: z2.array(safeUrlSchema).optional().default([]),
    imageFocalPosition: z2.string().trim().max(40).optional(),
    imageStyleKey: z2.string().trim().max(60).optional(),
    variants: z2.array(
      z2.object({
        id: z2.string().trim().min(1),
        label: z2.string().trim().min(1).max(120),
        modelNumber: z2.string().trim().max(100).optional(),
        sku: z2.string().trim().max(100).optional()
      })
    ).optional().default([]),
    specifications: z2.array(
      z2.object({
        id: z2.string().trim().min(1),
        name: z2.string().trim().min(1).max(120),
        value: z2.string().trim().min(1).max(240),
        unit: z2.string().trim().max(40).optional(),
        displayOrder: z2.number().int().min(0).default(0)
      })
    ).optional().default([]),
    documents: z2.array(
      z2.object({
        id: z2.string().trim().min(1),
        title: z2.string().trim().min(1).max(160),
        url: safeUrlSchema,
        fileType: z2.string().trim().max(20).default("PDF"),
        fileSizeLabel: z2.string().trim().max(30).optional()
      })
    ).optional().default([]),
    relatedProductIds: z2.array(z2.string().trim()).optional().default([]),
    featured: z2.boolean().optional().default(false),
    displayOrder: z2.number().int().min(0).default(1),
    status: z2.enum(["PUBLISHED", "DRAFT", "ARCHIVED"]).default("DRAFT"),
    seoTitle: z2.string().trim().max(160).optional(),
    seoDescription: z2.string().trim().max(320).optional()
  });
  app2.get("/api/admin/products", requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    const state = store.getState();
    const list = [...state.products].sort((a, b) => a.displayOrder - b.displayOrder).map((p) => ({
      ...p,
      categoryName: state.categories.find((c) => c.id === p.categoryId)?.name || "Unassigned"
    }));
    return res.json({ products: list });
  });
  app2.post("/api/admin/products", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    const parsed = productSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid product." });
    try {
      const created = await store.mutate((draft) => {
        if (!draft.categories.some((c) => c.id === parsed.data.categoryId)) {
          throw new Error("INVALID_CATEGORY");
        }
        const baseSlug = slugify(parsed.data.slug || parsed.data.name) || `product-${Date.now()}`;
        const finalSlug = draft.products.some((p) => p.slug === baseSlug) ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const product = {
          id: generateId("prod"),
          slug: finalSlug,
          ...parsed.data,
          createdAt: now,
          updatedAt: now
        };
        draft.products.push(product);
        store.appendAudit(draft, req.adminUser, "CREATE", "PRODUCT", `Created product "${product.name}".`, product.id);
        return product;
      });
      return res.status(201).json({ product: created });
    } catch {
      return res.status(400).json({ error: "Selected category does not exist." });
    }
  });
  app2.put("/api/admin/products/:id", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    const parsed = productSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid product." });
    try {
      const updated = await store.mutate((draft) => {
        const prod = draft.products.find((p) => p.id === req.params.id);
        if (!prod) throw new Error("NOT_FOUND");
        if (!draft.categories.some((c) => c.id === parsed.data.categoryId)) throw new Error("INVALID_CATEGORY");
        const nextSlug = parsed.data.slug ? slugify(parsed.data.slug) || prod.slug : prod.slug;
        Object.assign(prod, parsed.data, {
          slug: nextSlug,
          updatedAt: (/* @__PURE__ */ new Date()).toISOString()
        });
        store.appendAudit(draft, req.adminUser, "UPDATE", "PRODUCT", `Updated product "${prod.name}".`, prod.id);
        return prod;
      });
      return res.json({ product: updated });
    } catch (err) {
      if (err instanceof Error && err.message === "INVALID_CATEGORY") {
        return res.status(400).json({ error: "Selected category does not exist." });
      }
      return res.status(404).json({ error: "Product not found." });
    }
  });
  app2.post("/api/admin/products/:id/duplicate", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    try {
      const dup = await store.mutate((draft) => {
        const src = draft.products.find((p) => p.id === req.params.id);
        if (!src) throw new Error("NOT_FOUND");
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const copy = {
          ...structuredClone(src),
          id: generateId("prod"),
          name: `${src.name} (Copy)`,
          slug: `${src.slug}-copy-${Date.now().toString().slice(-4)}`,
          status: "DRAFT",
          createdAt: now,
          updatedAt: now
        };
        draft.products.push(copy);
        store.appendAudit(draft, req.adminUser, "DUPLICATE", "PRODUCT", `Duplicated product "${src.name}".`, copy.id);
        return copy;
      });
      return res.status(201).json({ product: dup });
    } catch (err) {
      if (err instanceof Error && err.message === "NOT_FOUND") {
        return res.status(404).json({ error: "Product not found." });
      }
      return res.status(500).json({ error: `Unable to duplicate product. ${describeDbErrorHint(err)}` });
    }
  });
  app2.delete("/api/admin/products/:id", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    try {
      await store.mutate((draft) => {
        const idx = draft.products.findIndex((p) => p.id === req.params.id);
        if (idx === -1) throw new Error("NOT_FOUND");
        const [removed] = draft.products.splice(idx, 1);
        for (const p of draft.products) {
          if (p.relatedProductIds.includes(removed.id)) {
            p.relatedProductIds = p.relatedProductIds.filter((rid) => rid !== removed.id);
          }
        }
        store.appendAudit(draft, req.adminUser, "DELETE", "PRODUCT", `Deleted product "${removed.name}".`, removed.id);
      });
      return res.json({ ok: true });
    } catch (err) {
      if (err instanceof Error && err.message === "NOT_FOUND") {
        return res.status(404).json({ error: "Product not found." });
      }
      return res.status(500).json({ error: `Unable to delete product. ${describeDbErrorHint(err)}` });
    }
  });
  const serviceSchema = z2.object({
    numberLabel: z2.string().trim().max(10).default("01"),
    title: z2.string().trim().min(2).max(160),
    slug: z2.string().trim().optional(),
    shortDescription: z2.string().trim().max(600).default(""),
    detailedDescription: z2.string().trim().max(5e3).default(""),
    highlights: z2.array(z2.string().trim().max(200)).optional().default([]),
    imageUrl: safeUrlSchema.default(""),
    iconName: z2.string().trim().max(50).default("Compass"),
    ctaLabel: z2.string().trim().max(60).default("Enquire Now"),
    displayOrder: z2.number().int().min(0).default(1),
    status: z2.enum(["PUBLISHED", "DRAFT", "ARCHIVED"]).default("PUBLISHED"),
    seoTitle: z2.string().trim().max(160).optional(),
    seoDescription: z2.string().trim().max(320).optional()
  });
  app2.get("/api/admin/services", requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    const services = [...store.getState().services].sort((a, b) => a.displayOrder - b.displayOrder);
    return res.json({ services });
  });
  app2.post("/api/admin/services", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    const parsed = serviceSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid service." });
    const created = await store.mutate((draft) => {
      const slug = slugify(parsed.data.slug || parsed.data.title) || `service-${Date.now()}`;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const service = {
        id: generateId("srv"),
        slug: draft.services.some((s) => s.slug === slug) ? `${slug}-${Date.now().toString().slice(-4)}` : slug,
        ...parsed.data,
        createdAt: now,
        updatedAt: now
      };
      draft.services.push(service);
      store.appendAudit(draft, req.adminUser, "CREATE", "SERVICE", `Created service "${service.title}".`, service.id);
      return service;
    });
    return res.status(201).json({ service: created });
  });
  app2.put("/api/admin/services/:id", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    const parsed = serviceSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid service." });
    try {
      const updated = await store.mutate((draft) => {
        const srv = draft.services.find((s) => s.id === req.params.id);
        if (!srv) throw new Error("NOT_FOUND");
        Object.assign(srv, parsed.data, {
          slug: parsed.data.slug ? slugify(parsed.data.slug) || srv.slug : srv.slug,
          updatedAt: (/* @__PURE__ */ new Date()).toISOString()
        });
        store.appendAudit(draft, req.adminUser, "UPDATE", "SERVICE", `Updated service "${srv.title}".`, srv.id);
        return srv;
      });
      return res.json({ service: updated });
    } catch (err) {
      if (err instanceof Error && err.message === "NOT_FOUND") {
        return res.status(404).json({ error: "Service not found." });
      }
      return res.status(500).json({ error: `Unable to update service. ${describeDbErrorHint(err)}` });
    }
  });
  app2.delete("/api/admin/services/:id", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    try {
      await store.mutate((draft) => {
        const idx = draft.services.findIndex((s) => s.id === req.params.id);
        if (idx === -1) throw new Error("NOT_FOUND");
        const [removed] = draft.services.splice(idx, 1);
        store.appendAudit(draft, req.adminUser, "DELETE", "SERVICE", `Deleted service "${removed.title}".`, removed.id);
      });
      return res.json({ ok: true });
    } catch (err) {
      if (err instanceof Error && err.message === "NOT_FOUND") {
        return res.status(404).json({ error: "Service not found." });
      }
      return res.status(500).json({ error: `Unable to delete service. ${describeDbErrorHint(err)}` });
    }
  });
  const bannerSchema = z2.object({
    label: z2.string().trim().max(80).default(""),
    headline: z2.string().trim().min(2).max(160),
    description: z2.string().trim().max(500).default(""),
    mediaType: z2.enum(["IMAGE", "VIDEO"]).default("IMAGE"),
    desktopImageUrl: safeUrlSchema.default(""),
    mobileImageUrl: safeUrlSchema.optional().default(""),
    videoUrl: safeUrlSchema.optional().default(""),
    videoPosterUrl: safeUrlSchema.optional().default(""),
    primaryCtaLabel: z2.string().trim().max(60).default("Explore Products"),
    primaryCtaLink: safeUrlSchema.default("/products"),
    secondaryCtaLabel: z2.string().trim().max(60).default("Request a Quote"),
    secondaryCtaLink: safeUrlSchema.default("/request-quote"),
    textAlignment: z2.enum(["left", "center"]).default("left"),
    overlayOpacity: z2.number().min(0).max(0.95).default(0.75),
    transitionDurationMs: z2.number().int().min(300).max(2e3).default(900),
    animationStyle: z2.enum(["crossfade", "zoom", "slide"]).default("crossfade"),
    displayOrder: z2.number().int().min(0).default(1),
    status: z2.enum(["PUBLISHED", "DRAFT", "ARCHIVED"]).default("PUBLISHED")
  });
  app2.get("/api/admin/banners", requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    const state = store.getState();
    return res.json({
      banners: [...state.banners].sort((a, b) => a.displayOrder - b.displayOrder),
      config: state.bannerConfig
    });
  });
  app2.post("/api/admin/banners", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    const parsed = bannerSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid banner." });
    const created = await store.mutate((draft) => {
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const banner = { id: generateId("banner"), ...parsed.data, createdAt: now, updatedAt: now };
      draft.banners.push(banner);
      store.appendAudit(draft, req.adminUser, "CREATE", "BANNER", `Created banner "${banner.headline}".`, banner.id);
      return banner;
    });
    return res.status(201).json({ banner: created });
  });
  app2.put("/api/admin/banners/config", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    const schema = z2.object({
      autoplay: z2.boolean(),
      intervalMs: z2.number().int().min(3e3).max(2e4),
      pauseOnHover: z2.boolean()
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid banner configuration." });
    const config = await store.mutate((draft) => {
      draft.bannerConfig = parsed.data;
      store.appendAudit(draft, req.adminUser, "UPDATE", "BANNER_CONFIG", "Updated hero banner slider settings.");
      return draft.bannerConfig;
    });
    return res.json({ config });
  });
  app2.put("/api/admin/banners/:id", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    const parsed = bannerSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid banner." });
    try {
      const updated = await store.mutate((draft) => {
        const b = draft.banners.find((x) => x.id === req.params.id);
        if (!b) throw new Error("NOT_FOUND");
        Object.assign(b, parsed.data, { updatedAt: (/* @__PURE__ */ new Date()).toISOString() });
        store.appendAudit(draft, req.adminUser, "UPDATE", "BANNER", `Updated banner "${b.headline}".`, b.id);
        return b;
      });
      return res.json({ banner: updated });
    } catch {
      return res.status(404).json({ error: "Banner not found." });
    }
  });
  app2.delete("/api/admin/banners/:id", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    await store.mutate((draft) => {
      const idx = draft.banners.findIndex((b) => b.id === req.params.id);
      if (idx !== -1) {
        const [removed] = draft.banners.splice(idx, 1);
        store.appendAudit(draft, req.adminUser, "DELETE", "BANNER", `Deleted banner "${removed.headline}".`, removed.id);
      }
    });
    return res.json({ ok: true });
  });
  const PROTECTED_PAGE_SLUGS = /* @__PURE__ */ new Set(["home", "privacy-policy", "terms-and-conditions"]);
  app2.get("/api/admin/pages", requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    return res.json({ pages: store.getState().pages });
  });
  app2.post("/api/admin/pages", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    const schema = z2.object({
      name: z2.string().trim().min(2).max(120),
      slug: z2.string().trim().min(1).max(120).optional(),
      title: z2.string().trim().min(2).max(200),
      seoTitle: z2.string().trim().max(200).optional().default(""),
      seoDescription: z2.string().trim().max(400).optional().default(""),
      status: z2.enum(["PUBLISHED", "DRAFT", "ARCHIVED"]).optional().default("DRAFT")
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid page data." });
    }
    try {
      const created = await store.mutate((draft) => {
        const cleanSlug = slugify(parsed.data.slug || parsed.data.name);
        if (!cleanSlug) throw new Error("INVALID_SLUG");
        if (draft.pages.some((p) => p.slug === cleanSlug)) throw new Error("DUPLICATE_SLUG");
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const page = {
          id: generateId("page"),
          slug: cleanSlug,
          name: parsed.data.name,
          title: parsed.data.title,
          seoTitle: parsed.data.seoTitle || `${parsed.data.title} | ${draft.settings.companyName || DEFAULT_WEBSITE_SETTINGS.companyName}`,
          seoDescription: parsed.data.seoDescription,
          status: parsed.data.status,
          sections: [
            {
              id: generateId("sec"),
              key: "intro",
              label: "Introduction",
              title: parsed.data.title,
              body: "",
              visible: true,
              displayOrder: 1
            }
          ],
          updatedAt: now,
          revisions: []
        };
        draft.pages.push(page);
        store.appendAudit(draft, req.adminUser, "CREATE", "PAGE", `Created page "${page.name}".`, page.id);
        return page;
      });
      return res.status(201).json({ page: created });
    } catch (err) {
      if (err instanceof Error && err.message === "INVALID_SLUG") {
        return res.status(400).json({ error: "Please provide a valid page slug." });
      }
      if (err instanceof Error && err.message === "DUPLICATE_SLUG") {
        return res.status(409).json({ error: "A page with this slug already exists." });
      }
      return res.status(500).json({ error: `Unable to create page. ${describeDbErrorHint(err)}` });
    }
  });
  app2.delete("/api/admin/pages/:id", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    try {
      await store.mutate((draft) => {
        const idx = draft.pages.findIndex((p) => p.id === req.params.id);
        if (idx === -1) throw new Error("NOT_FOUND");
        if (PROTECTED_PAGE_SLUGS.has(draft.pages[idx].slug)) throw new Error("PROTECTED_PAGE");
        const [removed] = draft.pages.splice(idx, 1);
        store.appendAudit(draft, req.adminUser, "DELETE", "PAGE", `Deleted page "${removed.name}".`, removed.id);
      });
      return res.json({ ok: true });
    } catch (err) {
      if (err instanceof Error && err.message === "NOT_FOUND") {
        return res.status(404).json({ error: "Page not found." });
      }
      if (err instanceof Error && err.message === "PROTECTED_PAGE") {
        return res.status(409).json({ error: "Core system pages cannot be deleted; unpublish or edit them instead." });
      }
      return res.status(500).json({ error: `Unable to delete page. ${describeDbErrorHint(err)}` });
    }
  });
  app2.put("/api/admin/pages/:id", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    const schema = z2.object({
      title: z2.string().trim().min(1).max(200),
      seoTitle: z2.string().trim().max(200).default(""),
      seoDescription: z2.string().trim().max(400).default(""),
      status: z2.enum(["PUBLISHED", "DRAFT", "ARCHIVED"]).default("PUBLISHED"),
      revisionNote: z2.string().trim().max(200).optional(),
      sections: z2.array(
        z2.object({
          id: z2.string().trim().min(1),
          key: z2.string().trim().min(1),
          type: z2.enum(["text", "hero", "media_text", "cards", "gallery", "cta_band", "stats"]).optional(),
          title: z2.string().trim().max(200).default(""),
          subtitle: z2.string().trim().max(400).optional(),
          label: z2.string().trim().max(100).optional(),
          body: z2.string().trim().max(5e3).optional(),
          secondaryBody: z2.string().trim().max(5e3).optional(),
          imageUrl: safeUrlSchema.optional(),
          ctaLabel: z2.string().trim().max(80).optional(),
          ctaLink: safeUrlSchema.optional(),
          secondaryCtaLabel: z2.string().trim().max(80).optional(),
          secondaryCtaLink: safeUrlSchema.optional(),
          items: z2.array(z2.object({
            id: z2.string().trim().min(1),
            title: z2.string().trim().max(200).default(""),
            body: z2.string().trim().max(2e3).optional(),
            detail: z2.string().trim().max(500).optional(),
            value: z2.string().trim().max(120).optional(),
            suffix: z2.string().trim().max(40).optional(),
            imageUrl: safeUrlSchema.optional(),
            iconName: z2.string().trim().max(80).optional(),
            accentHex: z2.string().trim().max(20).optional(),
            ctaLabel: z2.string().trim().max(80).optional(),
            ctaLink: safeUrlSchema.optional(),
            visible: z2.boolean().optional()
          })).max(50).optional(),
          columns: z2.union([z2.literal(1), z2.literal(2), z2.literal(3), z2.literal(4)]).optional(),
          align: z2.enum(["left", "center"]).optional(),
          background: z2.enum(["default", "surface", "dark"]).optional(),
          visible: z2.boolean().default(true),
          displayOrder: z2.number().int().min(0).default(1)
        })
      )
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid page data." });
    try {
      const updated = await store.mutate((draft) => {
        const page = draft.pages.find((p) => p.id === req.params.id);
        if (!page) throw new Error("NOT_FOUND");
        const now = (/* @__PURE__ */ new Date()).toISOString();
        page.revisions.unshift({
          id: generateId("rev"),
          pageId: page.id,
          savedAt: now,
          savedBy: req.adminUser.name,
          note: parsed.data.revisionNote || "Updated page content",
          snapshot: {
            title: page.title,
            seoTitle: page.seoTitle,
            seoDescription: page.seoDescription,
            status: page.status,
            sections: structuredClone(page.sections)
          }
        });
        if (page.revisions.length > 25) page.revisions = page.revisions.slice(0, 25);
        page.title = parsed.data.title;
        page.seoTitle = parsed.data.seoTitle;
        page.seoDescription = parsed.data.seoDescription;
        page.status = parsed.data.status;
        page.sections = parsed.data.sections;
        page.updatedAt = now;
        store.appendAudit(draft, req.adminUser, "UPDATE", "PAGE", `Updated page "${page.name}".`, page.id);
        return page;
      });
      return res.json({ page: updated });
    } catch {
      return res.status(404).json({ error: "Page not found." });
    }
  });
  app2.post("/api/admin/pages/:id/restore/:revId", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    try {
      const restored = await store.mutate((draft) => {
        const page = draft.pages.find((p) => p.id === req.params.id);
        if (!page) throw new Error("NOT_FOUND");
        const rev = page.revisions.find((r) => r.id === req.params.revId);
        if (!rev) throw new Error("REV_NOT_FOUND");
        page.title = rev.snapshot.title;
        page.seoTitle = rev.snapshot.seoTitle;
        page.seoDescription = rev.snapshot.seoDescription;
        page.status = rev.snapshot.status;
        page.sections = structuredClone(rev.snapshot.sections);
        page.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        store.appendAudit(draft, req.adminUser, "RESTORE", "PAGE", `Restored revision on "${page.name}".`, page.id);
        return page;
      });
      return res.json({ page: restored });
    } catch {
      return res.status(404).json({ error: "Revision not found." });
    }
  });
  app2.get("/api/admin/enquiries", requireAuth(CAN_VIEW_ADMIN), async (req, res) => {
    const type = String(req.query.type || "ALL");
    const status = String(req.query.status || "ALL");
    const search = String(req.query.q || "").trim();
    if (isNeonConfigured()) {
      try {
        const list2 = await listEnquiriesFromNeon({ type, status, search });
        return res.json({ enquiries: list2 });
      } catch (err) {
        const hint = describeDbErrorHint(err);
        console.error("[api/admin/enquiries] Neon read failed:", err instanceof Error ? err.message : err);
        return res.status(500).json({ error: `Unable to retrieve enquiries. ${hint}` });
      }
    }
    const state = store.getState();
    const q = search.toLowerCase();
    let list = [...state.enquiries];
    if (type !== "ALL") list = list.filter((e) => e.enquiryType === type);
    if (status !== "ALL") list = list.filter((e) => e.status === status);
    if (q) {
      list = list.filter(
        (e) => [e.referenceNumber, e.fullName, e.companyName || "", e.email, e.productName || "", e.serviceName || "", e.message].join(" ").toLowerCase().includes(q)
      );
    }
    return res.json({ enquiries: list });
  });
  app2.get("/api/admin/enquiries/export.csv", requireAuth(["SUPER_ADMIN", "SALES_USER", "READ_ONLY"]), async (_req, res) => {
    let list = store.getState().enquiries;
    if (isNeonConfigured()) {
      try {
        list = await listEnquiriesFromNeon();
      } catch (err) {
        return res.status(500).json({ error: `Unable to export enquiries. ${describeDbErrorHint(err)}` });
      }
    }
    const rows = [
      ["Reference", "Type", "Status", "Full Name", "Company", "Email", "Phone", "Country", "Product", "Service", "Email Status", "Ack Status", "Submitted"],
      ...list.map((e) => [
        e.referenceNumber,
        e.enquiryType,
        e.status,
        e.fullName,
        e.companyName || "",
        e.email,
        e.phone || "",
        e.country || "",
        e.productName || "",
        e.serviceName || "",
        e.emailStatus,
        e.ackEmailStatus || "",
        e.createdAt
      ])
    ];
    const csv = rows.map((r) => r.map(csvCell).join(",")).join("\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="mrc-enquiries.csv"');
    return res.send(csv);
  });
  app2.put("/api/admin/enquiries/:id", requireAuth(CAN_MANAGE_SALES), async (req, res) => {
    const schema = z2.object({
      status: z2.enum(["NEW", "ASSIGNED", "IN_PROGRESS", "AWAITING_CUSTOMER", "RESOLVED", "CLOSED"]).optional(),
      assignedUserId: z2.string().trim().optional(),
      followUpDate: z2.string().trim().optional(),
      noteText: z2.string().trim().max(2e3).optional()
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid update payload." });
    if (isNeonConfigured()) {
      try {
        const updated = await updateEnquiryInNeon(req.params.id, parsed.data, req.adminUser.name);
        if (!updated) return res.status(404).json({ error: "Enquiry not found." });
        await store.mutate((draft) => {
          store.appendAudit(draft, req.adminUser, "UPDATE", "ENQUIRY", `Updated enquiry ${updated.referenceNumber}.`, updated.id);
        }).catch(() => {
        });
        return res.json({ enquiry: updated });
      } catch (err) {
        const hint = describeDbErrorHint(err);
        console.error("[api/admin/enquiries/:id] Neon update failed:", err instanceof Error ? err.message : err);
        return res.status(500).json({ error: `Unable to update enquiry. ${hint}` });
      }
    }
    try {
      const updated = await store.mutate((draft) => {
        const enq = draft.enquiries.find((e) => e.id === req.params.id);
        if (!enq) throw new Error("NOT_FOUND");
        const now = (/* @__PURE__ */ new Date()).toISOString();
        if (parsed.data.status && parsed.data.status !== enq.status) {
          enq.statusHistory.unshift({
            id: generateId("sh"),
            fromStatus: enq.status,
            toStatus: parsed.data.status,
            changedBy: req.adminUser.name,
            changedAt: now
          });
          enq.status = parsed.data.status;
        }
        if (parsed.data.assignedUserId !== void 0) enq.assignedUserId = parsed.data.assignedUserId || void 0;
        if (parsed.data.followUpDate !== void 0) enq.followUpDate = parsed.data.followUpDate || void 0;
        if (parsed.data.noteText) {
          enq.internalNotes.unshift({
            id: generateId("note"),
            authorName: req.adminUser.name,
            text: parsed.data.noteText,
            createdAt: now
          });
        }
        enq.updatedAt = now;
        store.appendAudit(draft, req.adminUser, "UPDATE", "ENQUIRY", `Updated enquiry ${enq.referenceNumber}.`, enq.id);
        return enq;
      });
      return res.json({ enquiry: updated });
    } catch {
      return res.status(404).json({ error: "Enquiry not found." });
    }
  });
  app2.get("/api/admin/quotations", requireAuth(CAN_VIEW_ADMIN), async (req, res) => {
    const status = String(req.query.status || "ALL");
    const search = String(req.query.q || "").trim();
    if (isNeonConfigured()) {
      try {
        const list2 = await listQuotationsFromNeon({ status, search });
        return res.json({ quotations: list2 });
      } catch (err) {
        const hint = describeDbErrorHint(err);
        console.error("[api/admin/quotations] Neon read failed:", err instanceof Error ? err.message : err);
        return res.status(500).json({ error: `Unable to retrieve quotations. ${hint}` });
      }
    }
    const state = store.getState();
    const qLower = search.toLowerCase();
    let list = [...state.quotations];
    if (status !== "ALL") list = list.filter((q) => q.status === status);
    if (qLower) {
      list = list.filter(
        (q) => [
          q.referenceNumber,
          q.fullName,
          q.companyName || "",
          q.email,
          ...q.items.map((i) => i.productName)
        ].join(" ").toLowerCase().includes(qLower)
      );
    }
    return res.json({ quotations: list });
  });
  app2.get("/api/admin/quotations/export.csv", requireAuth(["SUPER_ADMIN", "SALES_USER", "READ_ONLY"]), async (_req, res) => {
    let list = store.getState().quotations;
    if (isNeonConfigured()) {
      try {
        list = await listQuotationsFromNeon();
      } catch (err) {
        return res.status(500).json({ error: `Unable to export quotations. ${describeDbErrorHint(err)}` });
      }
    }
    const rows = [
      ["Reference", "Status", "Full Name", "Company", "Email", "Phone", "Country", "Items", "Email Status", "Ack Status", "Submitted"],
      ...list.map((q) => [
        q.referenceNumber,
        q.status,
        q.fullName,
        q.companyName || "",
        q.email,
        q.phone || "",
        q.country || "",
        q.items.map((i) => `${i.productName} x${i.quantity}`).join("; "),
        q.emailStatus,
        q.ackEmailStatus || "",
        q.createdAt
      ])
    ];
    const csv = rows.map((r) => r.map(csvCell).join(",")).join("\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="mrc-quotations.csv"');
    return res.send(csv);
  });
  app2.put("/api/admin/quotations/:id", requireAuth(CAN_MANAGE_SALES), async (req, res) => {
    const schema = z2.object({
      status: z2.enum(["NEW", "UNDER_REVIEW", "QUOTED", "ACCEPTED", "DECLINED", "CLOSED"]).optional(),
      assignedUserId: z2.string().trim().optional(),
      followUpDate: z2.string().trim().optional(),
      noteText: z2.string().trim().max(2e3).optional()
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid update payload." });
    if (isNeonConfigured()) {
      try {
        const updated = await updateQuotationInNeon(req.params.id, parsed.data, req.adminUser.name);
        if (!updated) return res.status(404).json({ error: "Quotation not found." });
        await store.mutate((draft) => {
          store.appendAudit(draft, req.adminUser, "UPDATE", "QUOTATION", `Updated quotation ${updated.referenceNumber}.`, updated.id);
        }).catch(() => {
        });
        return res.json({ quotation: updated });
      } catch (err) {
        const hint = describeDbErrorHint(err);
        console.error("[api/admin/quotations/:id] Neon update failed:", err instanceof Error ? err.message : err);
        return res.status(500).json({ error: `Unable to update quotation. ${hint}` });
      }
    }
    try {
      const updated = await store.mutate((draft) => {
        const q = draft.quotations.find((x) => x.id === req.params.id);
        if (!q) throw new Error("NOT_FOUND");
        const now = (/* @__PURE__ */ new Date()).toISOString();
        if (parsed.data.status && parsed.data.status !== q.status) {
          q.statusHistory.unshift({
            id: generateId("sh"),
            fromStatus: q.status,
            toStatus: parsed.data.status,
            changedBy: req.adminUser.name,
            changedAt: now
          });
          q.status = parsed.data.status;
        }
        if (parsed.data.assignedUserId !== void 0) q.assignedUserId = parsed.data.assignedUserId || void 0;
        if (parsed.data.followUpDate !== void 0) q.followUpDate = parsed.data.followUpDate || void 0;
        if (parsed.data.noteText) {
          q.internalNotes.unshift({
            id: generateId("note"),
            authorName: req.adminUser.name,
            text: parsed.data.noteText,
            createdAt: now
          });
        }
        q.updatedAt = now;
        store.appendAudit(draft, req.adminUser, "UPDATE", "QUOTATION", `Updated quotation ${q.referenceNumber}.`, q.id);
        return q;
      });
      return res.json({ quotation: updated });
    } catch {
      return res.status(404).json({ error: "Quotation not found." });
    }
  });
  app2.get("/api/admin/customers", requireAuth(CAN_VIEW_ADMIN), async (req, res) => {
    const search = String(req.query.q || "").trim();
    if (isNeonConfigured()) {
      try {
        const customers2 = await listCustomersFromNeon(search);
        return res.json({ customers: customers2 });
      } catch (err) {
        const hint = describeDbErrorHint(err);
        console.error("[api/admin/customers] Neon read failed:", err instanceof Error ? err.message : err);
        return res.status(500).json({ error: `Unable to retrieve customer records. ${hint}` });
      }
    }
    const state = store.getState();
    const map = /* @__PURE__ */ new Map();
    for (const e of state.enquiries) {
      const key = e.email.toLowerCase();
      const prev = map.get(key);
      if (prev) {
        prev.enquiryCount += 1;
        if (e.createdAt > (prev.lastSubmissionAt || "")) {
          prev.lastSubmissionAt = e.createdAt;
          prev.updatedAt = e.updatedAt;
          prev.fullName = e.fullName;
          if (e.companyName) prev.companyName = e.companyName;
          if (e.phone) prev.phone = e.phone;
          if (e.country) prev.country = e.country;
        }
        if (e.createdAt < prev.createdAt) prev.createdAt = e.createdAt;
      } else {
        map.set(key, {
          id: `cust-${key}`,
          email: key,
          fullName: e.fullName,
          companyName: e.companyName,
          phone: e.phone,
          country: e.country,
          enquiryCount: 1,
          quotationCount: 0,
          lastSubmissionAt: e.createdAt,
          createdAt: e.createdAt,
          updatedAt: e.updatedAt
        });
      }
    }
    for (const q of state.quotations) {
      const key = q.email.toLowerCase();
      const prev = map.get(key);
      if (prev) {
        prev.quotationCount += 1;
        if (q.createdAt > (prev.lastSubmissionAt || "")) {
          prev.lastSubmissionAt = q.createdAt;
          prev.updatedAt = q.updatedAt;
          prev.fullName = q.fullName;
          if (q.companyName) prev.companyName = q.companyName;
          if (q.phone) prev.phone = q.phone;
          if (q.country) prev.country = q.country;
        }
        if (q.createdAt < prev.createdAt) prev.createdAt = q.createdAt;
      } else {
        map.set(key, {
          id: `cust-${key}`,
          email: key,
          fullName: q.fullName,
          companyName: q.companyName,
          phone: q.phone,
          country: q.country,
          enquiryCount: 0,
          quotationCount: 1,
          lastSubmissionAt: q.createdAt,
          createdAt: q.createdAt,
          updatedAt: q.updatedAt
        });
      }
    }
    let customers = Array.from(map.values()).sort(
      (a, b) => (b.lastSubmissionAt || "").localeCompare(a.lastSubmissionAt || "")
    );
    if (search) {
      const s = search.toLowerCase();
      customers = customers.filter(
        (c) => [c.email, c.fullName, c.companyName || "", c.phone || ""].join(" ").toLowerCase().includes(s)
      );
    }
    return res.json({ customers });
  });
  app2.get("/api/admin/attachments/:storedName", requireAuth(CAN_VIEW_ADMIN), async (req, res) => {
    const rawName = path4.basename(req.params.storedName);
    if (!/^att-[a-zA-Z0-9._-]+$/.test(rawName)) {
      return res.status(400).json({ error: "Invalid attachment reference." });
    }
    const resolved = path4.resolve(ATTACHMENTS_DIR, rawName);
    if (!resolved.startsWith(ATTACHMENTS_DIR + path4.sep)) {
      return res.status(400).json({ error: "Invalid attachment path." });
    }
    if (!fs4.existsSync(resolved)) {
      return res.status(404).json({ error: "Attachment not found." });
    }
    let match = isNeonConfigured() ? await findAttachmentInNeon(rawName) : null;
    if (!match) {
      const state = store.getState();
      match = state.enquiries.flatMap((e) => e.attachments || []).find((a) => a.storedName === rawName) || state.quotations.flatMap((q) => q.attachments || []).find((a) => a.storedName === rawName) || null;
    }
    const downloadName = sanitizeDisplayFileName(match?.fileName || rawName);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Disposition", `attachment; filename="${downloadName.replaceAll('"', "")}"`);
    if (match?.mimeType) {
      res.setHeader("Content-Type", match.mimeType);
    }
    return res.sendFile(resolved);
  });
  app2.get("/api/admin/media", requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    return res.json({
      media: store.getState().media,
      storageProvider: getActiveMediaProvider(),
      durableMediaConfigured: isDurableMediaConfigured()
    });
  });
  app2.post("/api/admin/media/upload", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    const schema = z2.object({
      title: z2.string().trim().min(1).max(160),
      mimeType: z2.string().trim(),
      dataBase64: z2.string().min(1),
      altText: z2.string().trim().max(240).optional().default("")
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid upload payload." });
    const rule = ALLOWED_UPLOAD_MIMES[parsed.data.mimeType];
    if (!rule) {
      return res.status(400).json({ error: "Unsupported file type. Upload JPG, PNG, WebP, GIF, PDF, MP4, or WebM." });
    }
    const base64Clean = parsed.data.dataBase64.replace(/^data:[^;]+;base64,/, "");
    const buffer = Buffer.from(base64Clean, "base64");
    if (buffer.length === 0 || buffer.length > rule.maxBytes) {
      return res.status(400).json({
        error: `File size exceeds limit (${Math.round(rule.maxBytes / (1024 * 1024))} MB).`
      });
    }
    let uploaded;
    try {
      uploaded = await uploadMediaAsset(
        buffer,
        `${slugify(parsed.data.title) || "asset"}${rule.ext}`,
        parsed.data.mimeType,
        rule.ext,
        { isServerless: Boolean(options.isServerless || process.env.VERCEL || process.env.VERCEL_ENV) }
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to upload media file.";
      const status = msg.includes("Durable media storage is not configured") ? 503 : 500;
      return res.status(status).json({ error: msg });
    }
    const asset = await store.mutate((draft) => {
      const entry = {
        id: generateId("media"),
        title: parsed.data.title,
        url: uploaded.url,
        mimeType: parsed.data.mimeType,
        kind: rule.kind,
        sizeBytes: buffer.length,
        altText: parsed.data.altText,
        source: "UPLOADED",
        storageProvider: uploaded.provider,
        storageKey: uploaded.storageKey,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      draft.media.unshift(entry);
      store.appendAudit(
        draft,
        req.adminUser,
        "UPLOAD",
        "MEDIA",
        `Uploaded media "${entry.title}" (${uploaded.provider}).`,
        entry.id
      );
      return entry;
    });
    return res.status(201).json({ asset });
  });
  app2.post("/api/admin/media/external", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    const schema = z2.object({
      title: z2.string().trim().min(1).max(160),
      url: safeUrlSchema.refine((v) => v.startsWith("https://") || v.startsWith("http://") || v.startsWith("/"), {
        message: "Enter a valid https://, http://, or relative URL."
      }),
      kind: z2.enum(["IMAGE", "VIDEO", "DOCUMENT"]).default("IMAGE"),
      mimeType: z2.string().trim().max(100).optional().default(""),
      altText: z2.string().trim().max(240).optional().default("")
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid external media URL." });
    const mimeType = parsed.data.mimeType || (parsed.data.kind === "VIDEO" ? "video/mp4" : parsed.data.kind === "DOCUMENT" ? "application/pdf" : "image/jpeg");
    const asset = await store.mutate((draft) => {
      const entry = {
        id: generateId("media"),
        title: parsed.data.title,
        url: parsed.data.url,
        mimeType,
        kind: parsed.data.kind,
        altText: parsed.data.altText,
        source: "EXTERNAL",
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      draft.media.unshift(entry);
      store.appendAudit(draft, req.adminUser, "CREATE", "MEDIA", `Registered external media "${entry.title}".`, entry.id);
      return entry;
    });
    return res.status(201).json({ asset });
  });
  app2.put("/api/admin/media/:id", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    const schema = z2.object({
      title: z2.string().trim().min(1).max(160),
      altText: z2.string().trim().max(240).optional().default("")
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid media metadata." });
    try {
      const updated = await store.mutate((draft) => {
        const asset = draft.media.find((m) => m.id === req.params.id);
        if (!asset) throw new Error("NOT_FOUND");
        asset.title = parsed.data.title;
        asset.altText = parsed.data.altText;
        store.appendAudit(draft, req.adminUser, "UPDATE", "MEDIA", `Updated media metadata for "${asset.title}".`, asset.id);
        return asset;
      });
      return res.json({ asset: updated });
    } catch (err) {
      if (err instanceof Error && err.message === "NOT_FOUND") {
        return res.status(404).json({ error: "Media asset not found." });
      }
      return res.status(500).json({ error: `Unable to update media asset. ${describeDbErrorHint(err)}` });
    }
  });
  app2.get("/api/admin/media/:id/usage", requireAuth(CAN_VIEW_ADMIN), (req, res) => {
    const state = store.getState();
    const asset = state.media.find((m) => m.id === req.params.id);
    if (!asset) return res.status(404).json({ error: "Media asset not found." });
    const references = findMediaAssetReferences(state, asset.url);
    return res.json({ references });
  });
  app2.delete("/api/admin/media/:id", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    const force = req.query.force === "true";
    try {
      const state = store.getState();
      const target = state.media.find((m) => m.id === req.params.id);
      if (!target) return res.status(404).json({ error: "Media asset not found." });
      const references = findMediaAssetReferences(state, target.url);
      if (references.length > 0 && !force) {
        return res.status(409).json({
          error: `This asset is currently used in ${references.length} place(s). Remove its references or confirm forced deletion.`,
          references
        });
      }
      await deleteStoredMediaObject(target);
      await store.mutate((draft) => {
        const idx = draft.media.findIndex((m) => m.id === req.params.id);
        if (idx !== -1) {
          const [removed] = draft.media.splice(idx, 1);
          store.appendAudit(draft, req.adminUser, "DELETE", "MEDIA", `Removed media "${removed.title}".`, removed.id);
        }
      });
      return res.json({ ok: true });
    } catch (err) {
      return res.status(500).json({ error: `Unable to delete media asset. ${describeDbErrorHint(err)}` });
    }
  });
  const navItemSchema = z2.object({
    id: z2.string().trim().min(1).max(80),
    label: z2.string().trim().min(1).max(60),
    url: safeUrlSchema.refine((v) => v.trim().length > 0, { message: "Link URL is required." }),
    location: z2.enum(["HEADER", "FOOTER_COMPANY", "FOOTER_LEGAL"]),
    description: z2.string().trim().max(200).optional(),
    parentId: z2.string().trim().max(80).optional(),
    displayOrder: z2.number().int().min(0),
    visible: z2.boolean(),
    openInNewTab: z2.boolean().optional(),
    isCta: z2.boolean().optional()
  });
  app2.get("/api/admin/navigation", requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    return res.json({ navigation: store.getState().navigation });
  });
  app2.put("/api/admin/navigation", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    const schema = z2.object({ items: z2.array(navItemSchema) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid navigation." });
    const navigation = await store.mutate((draft) => {
      let normalized = parsed.data.items;
      normalized = normalizeLocationOrders(normalized, "HEADER");
      normalized = normalizeLocationOrders(normalized, "FOOTER_COMPANY");
      normalized = normalizeLocationOrders(normalized, "FOOTER_LEGAL");
      draft.navigation = normalized;
      store.appendAudit(draft, req.adminUser, "UPDATE", "NAVIGATION", "Updated site navigation links.");
      return draft.navigation;
    });
    return res.json({ navigation });
  });
  app2.post("/api/admin/navigation/items", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    const createSchema = navItemSchema.omit({ id: true, displayOrder: true }).extend({
      id: z2.string().trim().min(1).max(80).optional()
    });
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid navigation item." });
    const id = parsed.data.id || generateId("nav");
    const result = await store.mutate((draft) => {
      const nextList = addNavItem(draft.navigation, { ...parsed.data, id });
      draft.navigation = nextList;
      const item = draft.navigation.find((n) => n.id === id);
      store.appendAudit(draft, req.adminUser, "CREATE", "NAVIGATION", `Added navigation item "${item.label}".`, id);
      return { item, navigation: draft.navigation };
    });
    return res.status(201).json(result);
  });
  app2.put("/api/admin/navigation/items/:id", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    const patchSchema = navItemSchema.partial().omit({ id: true });
    const parsed = patchSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid navigation item." });
    const direction = req.body?.direction;
    const id = req.params.id;
    const result = await store.mutate((draft) => {
      if (!draft.navigation.some((n) => n.id === id)) return null;
      let nextList = updateNavItem(draft.navigation, id, parsed.data);
      if (direction === "up" || direction === "down") {
        nextList = moveNavItem(nextList, id, direction);
      }
      draft.navigation = nextList;
      const item = draft.navigation.find((n) => n.id === id);
      store.appendAudit(draft, req.adminUser, "UPDATE", "NAVIGATION", `Updated navigation item "${item.label}".`, id);
      return { item, navigation: draft.navigation };
    });
    if (!result) return res.status(404).json({ error: "Navigation item not found." });
    return res.json(result);
  });
  app2.delete("/api/admin/navigation/items/:id", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    const id = req.params.id;
    const result = await store.mutate((draft) => {
      const target = draft.navigation.find((n) => n.id === id);
      if (!target) return null;
      draft.navigation = removeNavItem(draft.navigation, id);
      store.appendAudit(draft, req.adminUser, "DELETE", "NAVIGATION", `Removed navigation item "${target.label}".`, id);
      return { navigation: draft.navigation };
    });
    if (!result) return res.status(404).json({ error: "Navigation item not found." });
    return res.json(result);
  });
  app2.get("/api/admin/theme", requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    return res.json({
      theme: {
        ...store.getState().theme,
        logoImageUrl: store.getState().theme.logoImageUrl || DEFAULT_LOGO_URL,
        colorMode: store.getState().theme.colorMode || "light"
      }
    });
  });
  app2.put("/api/admin/theme", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    const hexSchema = z2.string().regex(/^#[0-9A-Fa-f]{6}$/, "Colors must be 6-digit hex codes.");
    const schema = z2.object({
      ivoryBg: hexSchema,
      ivoryWarmBg: hexSchema,
      sandBg: hexSchema,
      champagneGold: hexSchema,
      primaryRed: hexSchema,
      primaryRedHover: hexSchema,
      primaryRedPressed: hexSchema,
      accentRed: hexSchema.optional(),
      accentRedHover: hexSchema.optional(),
      accentRedPressed: hexSchema.optional(),
      accentRedTint: hexSchema.optional(),
      inkColor: hexSchema.optional(),
      textSecondaryColor: hexSchema.optional(),
      textMutedColor: hexSchema.optional(),
      borderColor: hexSchema.optional(),
      buttonRadiusPx: z2.number().int().min(0).max(24),
      headingFont: z2.string().trim().min(2).max(80),
      bodyFont: z2.string().trim().min(2).max(80),
      headerStyle: z2.enum(["transparent_hero", "solid_ivory"]),
      footerBg: hexSchema,
      animationsEnabled: z2.boolean(),
      logoText: z2.string().trim().min(2).max(80),
      logoImageUrl: safeUrlSchema.optional(),
      colorMode: z2.enum(["light", "dark"]).optional().default("light")
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid theme." });
    const theme = await store.mutate((draft) => {
      draft.theme = { ...draft.theme, ...parsed.data, updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
      store.appendAudit(draft, req.adminUser, "UPDATE", "THEME", "Updated site theme and appearance.");
      return draft.theme;
    });
    return res.json({ theme });
  });
  function enrichSettingsForResponse(s) {
    return {
      ...s,
      footerCreditText: s.footerCreditText ?? DEFAULT_FOOTER_CREDIT,
      partnersEyebrow: s.partnersEyebrow ?? DEFAULT_PARTNERS_COPY.eyebrow,
      partnersHeadline: s.partnersHeadline ?? DEFAULT_PARTNERS_COPY.headline,
      partnersDescription: s.partnersDescription ?? DEFAULT_PARTNERS_COPY.description,
      partnersEnabled: s.partnersEnabled ?? true,
      partnerBrands: resolvePartnerBrands(s.partnerBrands),
      whyChooseUsEyebrow: s.whyChooseUsEyebrow ?? DEFAULT_WHY_CHOOSE_COPY.eyebrow,
      whyChooseUsHeadline: s.whyChooseUsHeadline ?? DEFAULT_WHY_CHOOSE_COPY.headline,
      whyChooseUsDescription: s.whyChooseUsDescription ?? DEFAULT_WHY_CHOOSE_COPY.description,
      whyChooseUsEnabled: s.whyChooseUsEnabled ?? true,
      purposeCards: resolvePurposeCards(s.purposeCards),
      corePillars: resolveCorePillars(s.corePillars),
      homeMetrics: resolveHomeMetrics(s.homeMetrics),
      partnerships: resolvePartnerships(s.partnerships),
      uiCopy: resolveSiteUiCopy(s.uiCopy),
      quickConnect: resolveQuickConnect(s.quickConnect),
      seo: resolveSeoSettings(s.seo),
      homeModules: resolveHomeModules(s.homeModules),
      referencePrefixes: resolveReferencePrefixes(s.referencePrefixes)
    };
  }
  app2.get("/api/admin/settings", requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    return res.json({
      settings: enrichSettingsForResponse(store.getState().settings)
    });
  });
  app2.put("/api/admin/settings", requireAuth(CAN_EDIT_CONTENT), async (req, res) => {
    const hexColorSchema = z2.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Accent color must be a valid 6-digit hex color (e.g. #RRGGBB).");
    const optionalHttpUrlSchema = z2.string().trim().max(500).refine((v) => v === "" || v.startsWith("/") || /^https?:\/\//i.test(v), {
      message: "URL must start with https://, http://, or /."
    }).optional();
    const homeMetricSchema = z2.object({
      id: z2.string().trim().min(1).max(80),
      value: z2.number().finite().min(0).max(1e6),
      suffix: z2.string().max(16).default(""),
      label: z2.string().trim().min(1).max(120),
      detail: z2.string().trim().max(260).default(""),
      accentHex: hexColorSchema,
      useLiveCount: z2.enum(["none", "products", "categories", "services"]).optional().default("none"),
      visible: z2.boolean().default(true)
    });
    const partnershipSchema = z2.object({
      id: z2.string().trim().min(1).max(80),
      index: z2.string().trim().min(1).max(12),
      title: z2.string().trim().min(1).max(120),
      body: z2.string().trim().max(600).default(""),
      visible: z2.boolean().default(true)
    });
    const purposeCardSchema = z2.object({
      id: z2.string().trim().min(1).max(80),
      index: z2.string().trim().min(1).max(12),
      title: z2.string().trim().min(1).max(100),
      tag: z2.string().trim().max(80).default(""),
      quote: z2.string().trim().max(600).default(""),
      accentHex: hexColorSchema,
      iconName: z2.string().trim().min(1).max(40).default("Layers"),
      visible: z2.boolean().default(true)
    });
    const corePillarSchema = z2.object({
      id: z2.string().trim().min(1).max(80),
      number: z2.string().trim().min(1).max(12),
      label: z2.string().trim().min(1).max(60),
      headline: z2.string().trim().min(1).max(140),
      description: z2.string().trim().max(700).default(""),
      points: z2.array(z2.string().trim().max(160)).max(8).default([]),
      accentHex: hexColorSchema,
      iconName: z2.string().trim().min(1).max(40).default("Wrench"),
      visible: z2.boolean().default(true)
    });
    const partnerBrandSchema = z2.object({
      id: z2.string().trim().min(1).max(80),
      name: z2.string().trim().min(1).max(100),
      categoryLabel: z2.string().trim().max(100).default(""),
      accentHex: hexColorSchema,
      wordmarkKey: z2.string().trim().max(60).optional(),
      logoImageUrl: optionalHttpUrlSchema,
      websiteUrl: optionalHttpUrlSchema,
      visible: z2.boolean().default(true)
    });
    const uiCopySchema = z2.object({
      home: z2.record(z2.string(), z2.string().trim().max(300)).optional(),
      footer: z2.record(z2.string(), z2.string().trim().max(200)).optional(),
      quickConnectUi: z2.record(z2.string(), z2.string().trim().max(200)).optional(),
      services: z2.record(z2.string(), z2.string().trim().max(500)).optional(),
      catalogue: z2.record(z2.string(), z2.string().trim().max(300)).optional(),
      productDetail: z2.record(z2.string(), z2.string().trim().max(400)).optional(),
      forms: z2.record(z2.string(), z2.string().trim().max(400)).optional(),
      quoteList: z2.record(z2.string(), z2.string().trim().max(400)).optional(),
      quoteDrawer: z2.record(z2.string(), z2.string().trim().max(400)).optional(),
      confirmation: z2.record(z2.string(), z2.string().trim().max(500)).optional(),
      notFound: z2.record(z2.string(), z2.string().trim().max(400)).optional(),
      common: z2.record(z2.string(), z2.string().trim().max(300)).optional()
    }).optional();
    const quickConnectTopicSchema = z2.object({
      id: z2.string().trim().min(1).max(80),
      label: z2.string().trim().min(1).max(80),
      text: z2.string().trim().min(1).max(400)
    });
    const quickConnectSchema = z2.object({
      enabled: z2.boolean(),
      title: z2.string().trim().min(1).max(60),
      statusText: z2.string().trim().min(1).max(80),
      greeting: z2.string().trim().max(400),
      whatsappNumber: z2.string().trim().max(30),
      whatsappDisplay: z2.string().trim().max(40),
      email: z2.union([z2.literal(""), z2.string().trim().email()]),
      mobile: z2.string().trim().max(40),
      mobileHref: safeUrlSchema,
      defaultMessage: z2.string().trim().max(400),
      topics: z2.array(quickConnectTopicSchema).max(10)
    });
    const seoSchema = z2.object({
      siteName: z2.string().trim().min(2).max(120),
      defaultOgTitle: z2.string().trim().min(2).max(200),
      defaultOgDescription: z2.string().trim().max(400),
      defaultOgImage: safeUrlSchema,
      faviconUrl: safeUrlSchema,
      twitterCard: z2.enum(["summary", "summary_large_image"]),
      twitterHandle: z2.string().trim().max(80),
      searchIndexingEnabled: z2.boolean(),
      allowSitemap: z2.boolean()
    }).optional();
    const homeModuleSchema = z2.object({
      id: z2.string().trim().min(1).max(80),
      type: z2.enum(["hero", "metrics", "who_we_are", "categories", "services", "why_choose_us", "partners", "contact_cta", "custom_sections"]),
      visible: z2.boolean(),
      displayOrder: z2.number().int().min(0).max(999)
    });
    const referencePrefixesSchema = z2.object({
      rfq: z2.string().trim().min(2).max(30),
      enquiry: z2.string().trim().min(2).max(30)
    }).optional();
    const schema = z2.object({
      companyName: z2.string().trim().min(2).max(120),
      companyIntro: z2.string().trim().max(600),
      address: z2.string().trim().max(240),
      directionsUrl: safeUrlSchema,
      email: z2.string().trim().email(),
      mobile: z2.string().trim().max(40),
      mobileHref: safeUrlSchema,
      landline: z2.string().trim().max(40),
      landlineHref: safeUrlSchema,
      copyrightText: z2.string().trim().max(200),
      footerCreditText: z2.string().trim().max(200).optional(),
      partnersEyebrow: z2.string().trim().max(100).optional(),
      partnersHeadline: z2.string().trim().max(240).optional(),
      partnersDescription: z2.string().trim().max(500).optional(),
      partnersEnabled: z2.boolean().optional(),
      partnerBrands: z2.array(partnerBrandSchema).max(30).optional(),
      whyChooseUsEyebrow: z2.string().trim().max(100).optional(),
      whyChooseUsHeadline: z2.string().trim().max(240).optional(),
      whyChooseUsDescription: z2.string().trim().max(500).optional(),
      whyChooseUsEnabled: z2.boolean().optional(),
      purposeCards: z2.array(purposeCardSchema).max(12).optional(),
      corePillars: z2.array(corePillarSchema).max(12).optional(),
      homeMetrics: z2.array(homeMetricSchema).max(12).optional(),
      partnerships: z2.array(partnershipSchema).max(12).optional(),
      uiCopy: uiCopySchema,
      quickConnect: quickConnectSchema.optional(),
      maintenanceMode: z2.boolean(),
      defaultSeoTitle: z2.string().trim().max(200),
      defaultSeoDescription: z2.string().trim().max(400),
      canonicalBaseUrl: safeUrlSchema,
      seo: seoSchema,
      homeModules: z2.array(homeModuleSchema).max(20).optional(),
      referencePrefixes: referencePrefixesSchema
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid settings." });
    const settings = await store.mutate((draft) => {
      draft.settings = {
        ...draft.settings,
        ...parsed.data,
        partnersEnabled: parsed.data.partnersEnabled ?? draft.settings.partnersEnabled ?? true,
        partnerBrands: parsed.data.partnerBrands ? resolvePartnerBrands(parsed.data.partnerBrands) : draft.settings.partnerBrands,
        whyChooseUsEnabled: parsed.data.whyChooseUsEnabled ?? draft.settings.whyChooseUsEnabled ?? true,
        purposeCards: parsed.data.purposeCards ? resolvePurposeCards(parsed.data.purposeCards) : draft.settings.purposeCards,
        corePillars: parsed.data.corePillars ? resolveCorePillars(parsed.data.corePillars) : draft.settings.corePillars,
        homeMetrics: parsed.data.homeMetrics ? resolveHomeMetrics(parsed.data.homeMetrics) : draft.settings.homeMetrics,
        partnerships: parsed.data.partnerships ? resolvePartnerships(parsed.data.partnerships) : draft.settings.partnerships,
        uiCopy: parsed.data.uiCopy ? resolveSiteUiCopy(parsed.data.uiCopy) : draft.settings.uiCopy,
        quickConnect: parsed.data.quickConnect ? resolveQuickConnect(parsed.data.quickConnect) : resolveQuickConnect(draft.settings.quickConnect),
        seo: parsed.data.seo ? resolveSeoSettings({ ...draft.settings.seo, ...parsed.data.seo }) : resolveSeoSettings(draft.settings.seo),
        homeModules: parsed.data.homeModules ? resolveHomeModules(parsed.data.homeModules) : resolveHomeModules(draft.settings.homeModules),
        referencePrefixes: parsed.data.referencePrefixes ? resolveReferencePrefixes({ ...draft.settings.referencePrefixes, ...parsed.data.referencePrefixes }) : resolveReferencePrefixes(draft.settings.referencePrefixes),
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      store.appendAudit(draft, req.adminUser, "UPDATE", "SETTINGS", "Updated global company, homepage modules, Quick Connect, UI copy, and SEO settings.");
      return enrichSettingsForResponse(draft.settings);
    });
    return res.json({ settings });
  });
  app2.get("/api/admin/email-settings", requireAuth(CAN_VIEW_ADMIN), (_req, res) => {
    const state = store.getState();
    const emailSettings = resolveRuntimeEmailSettings(state.emailSettings);
    const smtpCfg = resolveSmtpConfig();
    const resolution = resolveActiveProvider(emailSettings.provider);
    const envConfigured = resolution.provider !== "none";
    return res.json({
      emailSettings,
      envConfigured,
      detectedProvider: resolution.provider === "none" ? "none" : resolution.providerUsed,
      smtpConfigured: Boolean(smtpCfg && (!smtpCfg.isGmail || smtpCfg.user && smtpCfg.pass)),
      neonConfigured: isNeonConfigured()
    });
  });
  app2.put("/api/admin/email-settings", requireAuth(ONLY_SUPER_ADMIN), async (req, res) => {
    const ruleSchema = z2.object({
      to: z2.array(z2.string().trim().email()).min(1),
      cc: z2.array(z2.string().trim().email()).default([]),
      subjectTemplate: z2.string().trim().min(3).max(200),
      sendAcknowledgement: z2.boolean(),
      acknowledgementSubject: z2.string().trim().min(3).max(200)
    });
    const schema = z2.object({
      provider: z2.enum(["none", "smtp", "resend"]),
      fromName: z2.string().trim().max(100),
      fromEmail: z2.string().trim().email(),
      routing: z2.object({
        GENERAL: ruleSchema,
        PRODUCT: ruleSchema,
        SERVICE: ruleSchema,
        QUOTATION: ruleSchema
      })
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid email settings." });
    const emailSettings = await store.mutate((draft) => {
      draft.emailSettings = { ...parsed.data, updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
      store.appendAudit(draft, req.adminUser, "UPDATE", "EMAIL_SETTINGS", "Updated email routing settings.");
      return draft.emailSettings;
    });
    return res.json({ emailSettings });
  });
  app2.get("/api/admin/email-logs", requireAuth(CAN_VIEW_ADMIN), async (_req, res) => {
    if (isNeonConfigured()) {
      try {
        const logs = await listEmailLogsFromNeon();
        return res.json({ logs });
      } catch (err) {
        const hint = describeDbErrorHint(err);
        console.error("[api/admin/email-logs] Neon read failed:", err instanceof Error ? err.message : err);
        return res.status(500).json({ error: `Unable to retrieve email delivery logs. ${hint}` });
      }
    }
    return res.json({ logs: store.getState().emailLogs });
  });
  app2.post("/api/admin/email-logs/:id/retry", requireAuth(["SUPER_ADMIN", "SALES_USER"]), async (req, res) => {
    if (isNeonConfigured()) {
      try {
        const log2 = await getEmailLogByIdFromNeon(req.params.id);
        if (!log2) return res.status(404).json({ error: "Email log not found." });
        if (log2.status === "SENT") {
          return res.json({ log: log2, alreadySent: true });
        }
        const relatedAttachments2 = log2.recipientRole === "INTERNAL" && (log2.relatedType === "ENQUIRY" || log2.relatedType === "QUOTATION") ? await getSubmissionAttachmentsFromNeon(log2.relatedType, log2.relatedId) : void 0;
        const result2 = await dispatchEmail({
          settings: resolveRuntimeEmailSettings(store.getState().emailSettings),
          to: log2.to,
          cc: log2.cc,
          replyTo: log2.replyTo,
          subject: log2.subject,
          htmlBody: log2.htmlBody,
          attachments: loadSavedEmailAttachments(relatedAttachments2, ATTACHMENTS_DIR)
        });
        const updated2 = await updateEmailLogResultInNeon({
          logId: log2.id,
          relatedType: log2.relatedType,
          relatedId: log2.relatedId,
          recipientRole: log2.recipientRole,
          status: result2.status,
          providerUsed: result2.providerUsed,
          providerMessageId: result2.providerMessageId,
          errorMessage: result2.errorMessage,
          attemptsUsed: result2.attemptsUsed
        });
        await store.mutate((draft) => {
          store.appendAudit(draft, req.adminUser, "RETRY_EMAIL", "EMAIL", `Retried notification ${log2.referenceNumber} (${result2.status}).`, log2.id);
        }).catch(() => {
        });
        return res.json({ log: updated2 ?? log2 });
      } catch (err) {
        console.error("[api/admin/email-logs/:id/retry] Error:", err instanceof Error ? err.message : err);
        return res.status(500).json({ error: "Unable to retry email notification." });
      }
    }
    const log = store.getState().emailLogs.find((l) => l.id === req.params.id);
    if (!log) return res.status(404).json({ error: "Email log not found." });
    if (log.status === "SENT") {
      return res.json({ log, alreadySent: true });
    }
    const stateSnapshot = store.getState();
    const relatedAttachments = log.recipientRole === "INTERNAL" ? log.relatedType === "QUOTATION" ? stateSnapshot.quotations.find((q) => q.id === log.relatedId)?.attachments : log.relatedType === "ENQUIRY" ? stateSnapshot.enquiries.find((e) => e.id === log.relatedId)?.attachments : void 0 : void 0;
    const result = await dispatchEmail({
      settings: resolveRuntimeEmailSettings(stateSnapshot.emailSettings),
      to: log.to,
      cc: log.cc,
      replyTo: log.replyTo,
      subject: log.subject,
      htmlBody: log.htmlBody,
      attachments: loadSavedEmailAttachments(relatedAttachments, ATTACHMENTS_DIR)
    });
    const updated = await store.mutate((draft) => {
      const target = draft.emailLogs.find((l) => l.id === log.id);
      if (!target) throw new Error("NOT_FOUND");
      const now = (/* @__PURE__ */ new Date()).toISOString();
      target.status = result.status;
      target.providerUsed = result.providerUsed;
      if (result.providerMessageId) target.providerMessageId = result.providerMessageId;
      target.errorMessage = result.errorMessage;
      target.attempts += result.attemptsUsed;
      target.lastAttemptAt = now;
      if (result.status === "SENT") target.sentAt = now;
      if (target.relatedType === "QUOTATION") {
        const q = draft.quotations.find((x) => x.id === target.relatedId);
        if (q) {
          if (target.recipientRole === "CUSTOMER") {
            q.ackEmailStatus = result.status;
          } else {
            q.emailStatus = result.status;
          }
        }
      } else if (target.relatedType === "ENQUIRY") {
        const e = draft.enquiries.find((x) => x.id === target.relatedId);
        if (e) {
          if (target.recipientRole === "CUSTOMER") {
            e.ackEmailStatus = result.status;
          } else {
            e.emailStatus = result.status;
          }
        }
      }
      store.appendAudit(draft, req.adminUser, "RETRY_EMAIL", "EMAIL", `Retried notification ${target.referenceNumber} (${result.status}).`, target.id);
      return target;
    });
    return res.json({ log: updated });
  });
  app2.post("/api/admin/email/test", requireAuth(ONLY_SUPER_ADMIN), async (req, res) => {
    const schema = z2.object({ toEmail: z2.string().trim().email() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Please enter a valid recipient email address." });
    const companyName = store.getState().settings.companyName || DEFAULT_WEBSITE_SETTINGS.companyName;
    const testSubject = `${companyName} | Email Configuration Test`;
    const htmlBody = buildBrandedEmailHtml({
      eyebrow: "Verification Check",
      heading: "Email Configuration Test",
      referenceNumber: "TEST-CHECK",
      submittedAt: (/* @__PURE__ */ new Date()).toUTCString(),
      intro: `This is a verification message sent from the ${companyName} CMS.`,
      companyName,
      colors: themeToEmailColors(store.getState().theme),
      rows: [{ label: "Initiated By", value: req.adminUser.name }],
      nextSteps: "If you received this email, outbound delivery is properly configured."
    });
    const result = await dispatchEmail({
      settings: resolveRuntimeEmailSettings(store.getState().emailSettings),
      to: [parsed.data.toEmail],
      subject: testSubject,
      htmlBody
    });
    if (isNeonConfigured()) {
      try {
        const reserved = await reserveEmailLogInNeon({
          relatedType: "TEST",
          relatedId: "test",
          referenceNumber: "TEST-CHECK",
          recipientRole: "TEST",
          to: [parsed.data.toEmail],
          cc: [],
          subject: testSubject,
          htmlBody
        });
        if (reserved.log) {
          await updateEmailLogResultInNeon({
            logId: reserved.log.id,
            relatedType: "TEST",
            relatedId: "test",
            recipientRole: "TEST",
            status: result.status,
            providerUsed: result.providerUsed,
            providerMessageId: result.providerMessageId,
            errorMessage: result.errorMessage,
            attemptsUsed: result.attemptsUsed
          });
        }
      } catch (err) {
        console.error("[api/admin/email/test] Failed to persist test log in Neon:", err instanceof Error ? err.message : err);
      }
    } else {
      await store.mutate((draft) => {
        const now = (/* @__PURE__ */ new Date()).toISOString();
        draft.emailLogs.unshift({
          id: generateId("eml"),
          relatedType: "TEST",
          relatedId: "test",
          referenceNumber: "TEST-CHECK",
          recipientRole: "TEST",
          to: [parsed.data.toEmail],
          cc: [],
          subject: testSubject,
          htmlBody,
          status: result.status,
          providerUsed: result.providerUsed,
          providerMessageId: result.providerMessageId,
          errorMessage: result.errorMessage,
          attempts: result.attemptsUsed,
          createdAt: now,
          lastAttemptAt: now,
          sentAt: result.status === "SENT" ? now : void 0
        });
      });
    }
    return res.json({ result });
  });
  app2.get("/api/admin/users", requireAuth(ONLY_SUPER_ADMIN), (_req, res) => {
    return res.json({ users: store.getState().users.map(sanitizeUser) });
  });
  app2.post("/api/admin/users", requireAuth(ONLY_SUPER_ADMIN), async (req, res) => {
    const schema = z2.object({
      name: z2.string().trim().min(2).max(100),
      email: z2.string().trim().email().max(180),
      role: z2.enum(["SUPER_ADMIN", "CONTENT_ADMIN", "SALES_USER", "READ_ONLY"]),
      password: z2.string().min(10).max(128)
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid user data." });
    try {
      const user = await store.mutate((draft) => {
        if (draft.users.some((u) => u.email.toLowerCase() === parsed.data.email.toLowerCase())) {
          throw new Error("DUPLICATE_EMAIL");
        }
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const { hash, salt } = hashPassword(parsed.data.password);
        const record = {
          id: generateId("usr"),
          name: parsed.data.name,
          email: parsed.data.email.toLowerCase(),
          role: parsed.data.role,
          active: true,
          passwordHash: hash,
          passwordSalt: salt,
          createdAt: now,
          updatedAt: now
        };
        draft.users.push(record);
        store.appendAudit(draft, req.adminUser, "CREATE", "USER", `Added user ${record.email} (${record.role}).`, record.id);
        return sanitizeUser(record);
      });
      return res.status(201).json({ user });
    } catch (err) {
      if (err instanceof Error && err.message === "DUPLICATE_EMAIL") {
        return res.status(409).json({ error: "A user with this email already exists." });
      }
      return res.status(500).json({ error: `Unable to create user. ${describeDbErrorHint(err)}` });
    }
  });
  app2.put("/api/admin/users/:id", requireAuth(ONLY_SUPER_ADMIN), async (req, res) => {
    const schema = z2.object({
      name: z2.string().trim().min(2).max(100),
      email: z2.string().trim().email().max(180).optional(),
      role: z2.enum(["SUPER_ADMIN", "CONTENT_ADMIN", "SALES_USER", "READ_ONLY"]),
      active: z2.boolean(),
      newPassword: z2.string().min(10).max(128).optional().or(z2.literal(""))
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid user update." });
    try {
      const user = await store.mutate((draft) => {
        const record = draft.users.find((u) => u.id === req.params.id);
        if (!record) throw new Error("NOT_FOUND");
        if (record.id === req.adminUser.id && (!parsed.data.active || parsed.data.role !== "SUPER_ADMIN")) {
          throw new Error("SELF_PROTECT");
        }
        const activeSuperAdmins = draft.users.filter((u) => u.role === "SUPER_ADMIN" && u.active);
        if (record.role === "SUPER_ADMIN" && record.active && (!parsed.data.active || parsed.data.role !== "SUPER_ADMIN") && activeSuperAdmins.length <= 1) {
          throw new Error("LAST_SUPER_ADMIN");
        }
        if (parsed.data.email) {
          const nextEmail = parsed.data.email.toLowerCase();
          const emailTaken = draft.users.some(
            (u) => u.id !== record.id && u.email.toLowerCase() === nextEmail
          );
          if (emailTaken) throw new Error("EMAIL_TAKEN");
          record.email = nextEmail;
        }
        record.name = parsed.data.name;
        record.role = parsed.data.role;
        record.active = parsed.data.active;
        if (parsed.data.newPassword) {
          const { hash, salt } = hashPassword(parsed.data.newPassword);
          record.passwordHash = hash;
          record.passwordSalt = salt;
        }
        record.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        if (!record.active) {
          draft.sessions = draft.sessions.filter((s) => s.userId !== record.id);
        }
        store.appendAudit(draft, req.adminUser, "UPDATE", "USER", `Updated user ${record.email}.`, record.id);
        return sanitizeUser(record);
      });
      return res.json({ user });
    } catch (err) {
      if (err instanceof Error && err.message === "NOT_FOUND") {
        return res.status(404).json({ error: "User not found." });
      }
      if (err instanceof Error && err.message === "SELF_PROTECT") {
        return res.status(409).json({ error: "You cannot deactivate or demote your own account." });
      }
      if (err instanceof Error && err.message === "EMAIL_TAKEN") {
        return res.status(409).json({ error: "That email address is already used by another account." });
      }
      if (err instanceof Error && err.message === "LAST_SUPER_ADMIN") {
        return res.status(409).json({ error: "At least one active Super Admin account must remain." });
      }
      return res.status(500).json({ error: `Unable to update user. ${describeDbErrorHint(err)}` });
    }
  });
  app2.delete("/api/admin/users/:id", requireAuth(ONLY_SUPER_ADMIN), async (req, res) => {
    try {
      await store.mutate((draft) => {
        const idx = draft.users.findIndex((u) => u.id === req.params.id);
        if (idx === -1) throw new Error("NOT_FOUND");
        const target = draft.users[idx];
        if (target.id === req.adminUser.id) throw new Error("SELF_PROTECT");
        const activeSuperAdmins = draft.users.filter((u) => u.role === "SUPER_ADMIN" && u.active);
        if (target.role === "SUPER_ADMIN" && target.active && activeSuperAdmins.length <= 1) {
          throw new Error("LAST_SUPER_ADMIN");
        }
        draft.users.splice(idx, 1);
        draft.sessions = draft.sessions.filter((s) => s.userId !== target.id);
        store.appendAudit(draft, req.adminUser, "DELETE", "USER", `Deleted user ${target.email}.`, target.id);
      });
      return res.json({ ok: true });
    } catch (err) {
      if (err instanceof Error && err.message === "NOT_FOUND") {
        return res.status(404).json({ error: "User not found." });
      }
      if (err instanceof Error && err.message === "SELF_PROTECT") {
        return res.status(409).json({ error: "You cannot delete your own active account." });
      }
      if (err instanceof Error && err.message === "LAST_SUPER_ADMIN") {
        return res.status(409).json({ error: "At least one active Super Admin account must remain." });
      }
      return res.status(500).json({ error: `Unable to delete user. ${describeDbErrorHint(err)}` });
    }
  });
  app2.get("/api/admin/audit-logs", requireAuth(ONLY_SUPER_ADMIN), (_req, res) => {
    return res.json({ logs: store.getState().auditLogs });
  });
  app2.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });
  app2.use((err, req, res, next) => {
    const status = typeof err === "object" && err !== null && "status" in err && Number.isInteger(err.status) ? Number(err.status) : 500;
    const isApiOrBodyError = req.path.startsWith("/api") || status === 400 || status === 413;
    if (!isApiOrBodyError) {
      return next(err);
    }
    console.error("[api] Unhandled error:", redactErrorText(err));
    if (res.headersSent) return;
    return res.status(status >= 400 && status < 600 ? status : 500).json({
      error: status === 413 ? "Request payload is too large." : status === 400 ? "Invalid request body." : "Server error. Please try again shortly."
    });
  });
  return app2;
}

// server/vercelApp.ts
var app = createApiApp({ isServerless: true });
var vercelApp_default = app;
export {
  vercelApp_default as default
};
