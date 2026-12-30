import nodemailer from 'nodemailer';
import type {
  EmailDeliveryLog,
  EmailSettings,
  EnquiryRecord,
  QuotationRequest,
} from '../shared/types.ts';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => vars[key] ?? '');
}

export function buildBrandedEmailHtml(params: {
  heading: string;
  referenceNumber: string;
  submittedAt: string;
  intro: string;
  rows: Array<{ label: string; value: string }>;
  items?: Array<{ productName: string; modelLabel?: string; sku?: string; quantity: number }>;
  messageLabel?: string;
  messageBody?: string;
}): string {
  const detailsRows = params.rows
    .filter((r) => r.value.trim().length > 0)
    .map(
      (r) => `
      <tr>
        <td style="padding:10px 14px;border-bottom:1px solid #DED3C4;color:#645C54;font-size:13px;font-weight:600;width:34%;">${escapeHtml(r.label)}</td>
        <td style="padding:10px 14px;border-bottom:1px solid #DED3C4;color:#282421;font-size:14px;">${escapeHtml(r.value)}</td>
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

  return `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#FAF7F0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#282421;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;margin:0 auto;background:#FFFEFA;border:1px solid #DED3C4;border-radius:10px;overflow:hidden;">
    <tr>
      <td style="padding:26px 28px;background:#EDE2D0;border-bottom:2px solid #C5A36A;">
        <div style="font-family:Georgia,serif;font-size:22px;color:#282421;font-weight:600;">MRC International</div>
        <div style="font-size:12px;color:#645C54;margin-top:4px;">Suite 208, Ajman Freezone, Ajman – UAE</div>
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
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
      </td>
    </tr>
    <tr>
      <td style="padding:18px 28px;background:#F3EBDE;border-top:1px solid #DED3C4;font-size:12px;color:#645C54;">
        This notification was generated by the MRC International web platform. Quotation submissions do not create a payment obligation.
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function dispatchEmail(params: {
  settings: EmailSettings;
  to: string[];
  cc?: string[];
  replyTo?: string;
  subject: string;
  htmlBody: string;
}): Promise<{ status: 'SENT' | 'QUEUED' | 'FAILED'; providerUsed: string; errorMessage?: string }> {
  const provider = resolveActiveProvider(params.settings.provider);

  if (provider === 'none') {
    return {
      status: 'QUEUED',
      providerUsed: 'unconfigured',
      errorMessage:
        'Email provider credentials are not configured in server environment variables. Notification stored in outbox for delivery once SMTP or Resend is configured.',
    };
  }

  const fromHeader = params.settings.fromName
    ? `${params.settings.fromName} <${params.settings.fromEmail}>`
    : params.settings.fromEmail;

  try {
    if (provider === 'resend') {
      const apiKey = process.env.RESEND_API_KEY;
      if (!apiKey) {
        return {
          status: 'QUEUED',
          providerUsed: 'resend',
          errorMessage: 'RESEND_API_KEY is missing in environment.',
        };
      }
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromHeader,
          to: params.to,
          cc: params.cc && params.cc.length > 0 ? params.cc : undefined,
          reply_to: params.replyTo,
          subject: params.subject,
          html: params.htmlBody,
        }),
      });
      if (!res.ok) {
        const errText = await res.text();
        return {
          status: 'FAILED',
          providerUsed: 'resend',
          errorMessage: `Resend HTTP ${res.status}: ${errText.slice(0, 240)}`,
        };
      }
      return { status: 'SENT', providerUsed: 'resend' };
    }

    // SMTP via nodemailer
    const host = process.env.SMTP_HOST;
    const port = Number(process.env.SMTP_PORT || 587);
    const secure = String(process.env.SMTP_SECURE || 'false').toLowerCase() === 'true';
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;
    if (!host) {
      return {
        status: 'QUEUED',
        providerUsed: 'smtp',
        errorMessage: 'SMTP_HOST is missing in environment.',
      };
    }

    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: user ? { user, pass } : undefined,
    });

    await transporter.sendMail({
      from: fromHeader,
      to: params.to.join(', '),
      cc: params.cc && params.cc.length > 0 ? params.cc.join(', ') : undefined,
      replyTo: params.replyTo,
      subject: params.subject,
      html: params.htmlBody,
    });

    return { status: 'SENT', providerUsed: 'smtp' };
  } catch (err) {
    return {
      status: 'FAILED',
      providerUsed: provider,
      errorMessage: err instanceof Error ? err.message : 'Unknown email dispatch error',
    };
  }
}

function resolveActiveProvider(configured: EmailSettings['provider']): 'none' | 'smtp' | 'resend' {
  if (configured === 'resend' && process.env.RESEND_API_KEY) return 'resend';
  if (configured === 'smtp' && process.env.SMTP_HOST) return 'smtp';
  if (process.env.RESEND_API_KEY) return 'resend';
  if (process.env.SMTP_HOST) return 'smtp';
  return 'none';
}

export function buildQuotationEmailLog(
  quotation: QuotationRequest,
  settings: EmailSettings
): Omit<EmailDeliveryLog, 'id' | 'status' | 'providerUsed' | 'attempts' | 'createdAt' | 'lastAttemptAt'> {
  const rule = settings.routing.QUOTATION;
  const companyOrName = quotation.companyName?.trim() || quotation.fullName;
  const subject = renderTemplate(rule.subjectTemplate, {
    referenceNumber: quotation.referenceNumber,
    companyOrName,
  });

  const htmlBody = buildBrandedEmailHtml({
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
  });

  return {
    relatedType: 'QUOTATION',
    relatedId: quotation.id,
    referenceNumber: quotation.referenceNumber,
    to: rule.to.length > 0 ? rule.to : ['info@mrcint.com'],
    cc: rule.cc || [],
    replyTo: quotation.email,
    subject,
    htmlBody,
  };
}

export function buildEnquiryEmailLog(
  enquiry: EnquiryRecord,
  settings: EmailSettings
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
  });

  return {
    relatedType: 'ENQUIRY',
    relatedId: enquiry.id,
    referenceNumber: enquiry.referenceNumber,
    to: rule.to.length > 0 ? rule.to : ['info@mrcint.com'],
    cc: rule.cc || [],
    replyTo: enquiry.email,
    subject,
    htmlBody,
  };
}
