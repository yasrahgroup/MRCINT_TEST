import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import type { FormAttachment } from '../shared/types.ts';
import type { EmailAttachmentPayload } from './email.ts';
import { generateId } from './store.ts';

export const ATTACHMENT_MAX_FILES = 5;
export const ATTACHMENT_MAX_FILE_BYTES = 4 * 1024 * 1024;
export const ATTACHMENT_MAX_TOTAL_BYTES = 12 * 1024 * 1024;
export const EMAIL_ATTACHMENT_MAX_TOTAL_BYTES = 10 * 1024 * 1024;
export const MIN_HUMAN_FORM_MS = 500;

export const ALLOWED_ATTACHMENT_EXTS: Record<string, { mime: string }> = {
  '.pdf': { mime: 'application/pdf' },
  '.doc': { mime: 'application/msword' },
  '.docx': { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  '.xls': { mime: 'application/vnd.ms-excel' },
  '.xlsx': { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  '.csv': { mime: 'text/csv' },
  '.txt': { mime: 'text/plain' },
  '.png': { mime: 'image/png' },
  '.jpg': { mime: 'image/jpeg' },
  '.jpeg': { mime: 'image/jpeg' },
  '.webp': { mime: 'image/webp' },
};

export const incomingAttachmentSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().max(150).optional().default('application/octet-stream'),
  dataBase64: z.string().min(1).max(7_000_000),
});

const optionalPhoneSchema = z
  .string()
  .trim()
  .max(40, 'Phone number is too long.')
  .refine((v) => v === '' || /^[0-9+\-()\s.]{5,40}$/.test(v), {
    message: 'Please enter a valid phone number.',
  })
  .optional()
  .default('');

export const rfqSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required (at least 2 characters).').max(120),
  companyName: z.string().trim().max(160).optional().default(''),
  email: z.string().trim().email('Please enter a valid email address.').max(180),
  phone: optionalPhoneSchema,
  country: z.string().trim().max(100).optional().default(''),
  additionalRequirements: z.string().trim().max(4000).optional().default(''),
  idempotencyKey: z.string().trim().max(120).optional(),
  website: z.string().max(200).optional().default(''),
  formElapsedMs: z.number().finite().min(0).max(86_400_000).optional(),
  attachments: z.array(incomingAttachmentSchema).max(ATTACHMENT_MAX_FILES).optional().default([]),
  items: z
    .array(
      z.object({
        productId: z.string().trim().min(1),
        variantId: z.string().trim().optional(),
        quantity: z
          .number()
          .int('Quantity must be a whole number.')
          .min(1, 'Quantity must be at least 1.')
          .max(100000),
      })
    )
    .min(1, 'Please include at least one product in your quotation request.')
    .max(100),
});

export const enquirySchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name is required (at least 2 characters).').max(120),
    companyName: z.string().trim().max(160).optional().default(''),
    email: z.string().trim().email('Please enter a valid email address.').max(180),
    phone: optionalPhoneSchema,
    country: z.string().trim().max(100).optional().default(''),
    enquiryType: z.enum(['GENERAL', 'PRODUCT', 'SERVICE', 'QUOTATION']),
    categoryId: z.string().trim().optional().default(''),
    productId: z.string().trim().optional().default(''),
    serviceId: z.string().trim().optional().default(''),
    searchTerm: z.string().trim().max(120).optional().default(''),
    message: z.string().trim().max(5000).optional().default(''),
    idempotencyKey: z.string().trim().max(120).optional(),
    website: z.string().max(200).optional().default(''),
    formElapsedMs: z.number().finite().min(0).max(86_400_000).optional(),
    attachments: z.array(incomingAttachmentSchema).max(ATTACHMENT_MAX_FILES).optional().default([]),
  })
  .superRefine((data, ctx) => {
    if ((data.enquiryType === 'GENERAL' || data.enquiryType === 'SERVICE') && data.message.trim().length < 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['message'],
        message: 'Please provide a brief message describing your requirements (at least 5 characters).',
      });
    }
    if (data.enquiryType === 'PRODUCT' && !data.productId && data.message.trim().length < 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['message'],
        message: 'Please select a product or describe the item you are enquiring about.',
      });
    }
    if (data.enquiryType === 'SERVICE' && !data.serviceId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['serviceId'],
        message: 'Please select a service.',
      });
    }
  });

export function isSpamSubmission(input: { website?: string; formElapsedMs?: number }): boolean {
  if (typeof input.website === 'string' && input.website.trim().length > 0) {
    return true;
  }
  if (typeof input.formElapsedMs === 'number' && input.formElapsedMs < MIN_HUMAN_FORM_MS) {
    return true;
  }
  return false;
}

export function sanitizeDisplayFileName(raw: string): string {
  const base = path.basename(raw.replaceAll('\\', '/'));
  const cleaned = base.replace(/[\u0000-\u001f\u007f"<>:|?*]/g, '_').trim();
  return (cleaned || 'attachment').slice(0, 120);
}

export function verifyAttachmentSignature(ext: string, buf: Buffer): boolean {
  if (buf.length === 0) return false;
  switch (ext) {
    case '.pdf':
      return buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === '%PDF';
    case '.png':
      return (
        buf.length >= 8 &&
        buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      );
    case '.jpg':
    case '.jpeg':
      return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case '.webp':
      return (
        buf.length >= 12 &&
        buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buf.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    case '.docx':
    case '.xlsx':
      return (
        buf.length >= 4 &&
        buf[0] === 0x50 &&
        buf[1] === 0x4b &&
        (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07)
      );
    case '.doc':
    case '.xls':
      return buf.length >= 4 && buf.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]));
    case '.txt':
    case '.csv':
      return !buf.subarray(0, Math.min(buf.length, 4096)).includes(0x00);
    default:
      return false;
  }
}

export function cleanupAttachmentFiles(paths: string[], attachmentsDir: string): void {
  const safeBase = path.resolve(attachmentsDir);
  for (const p of paths) {
    try {
      const resolved = path.resolve(p);
      if (resolved.startsWith(safeBase + path.sep) && fs.existsSync(resolved)) {
        fs.unlinkSync(resolved);
      }
    } catch {
      // ignore cleanup failure
    }
  }
}

export function saveIncomingAttachments(
  incoming: Array<{ fileName: string; mimeType: string; dataBase64: string }> | undefined,
  attachmentsDir: string
): {
  saved: FormAttachment[];
  writtenPaths: string[];
  emailAttachments: EmailAttachmentPayload[];
} {
  if (!incoming || incoming.length === 0) {
    return { saved: [], writtenPaths: [], emailAttachments: [] };
  }
  if (incoming.length > ATTACHMENT_MAX_FILES) {
    throw new Error(`You can attach up to ${ATTACHMENT_MAX_FILES} files per submission.`);
  }

  const safeBase = path.resolve(attachmentsDir);
  let diskWritable = true;
  try {
    if (!fs.existsSync(safeBase)) {
      fs.mkdirSync(safeBase, { recursive: true });
    }
  } catch (err) {
    const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
    if (code === 'EROFS' || code === 'EACCES' || code === 'EPERM' || code === 'ENOSPC') {
      diskWritable = false;
      console.warn(`[attachments] Storage directory is not writable (${code}); continuing with in-memory email attachment delivery.`);
    } else {
      throw err;
    }
  }

  const saved: FormAttachment[] = [];
  const writtenPaths: string[] = [];
  const emailAttachments: EmailAttachmentPayload[] = [];
  let totalBytes = 0;
  let totalEmailBytes = 0;

  try {
    for (const item of incoming) {
      const displayName = sanitizeDisplayFileName(item.fileName);
      const ext = path.extname(displayName).toLowerCase();
      const rule = ALLOWED_ATTACHMENT_EXTS[ext];
      if (!rule) {
        throw new Error(`Unsupported attachment type for "${displayName}".`);
      }

      const cleanBase64 = item.dataBase64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
      const buf = Buffer.from(cleanBase64, 'base64');
      if (buf.length === 0) {
        throw new Error(`Attachment "${displayName}" is empty.`);
      }
      if (buf.length > ATTACHMENT_MAX_FILE_BYTES) {
        throw new Error(`Attachment "${displayName}" exceeds the 4 MB file size limit.`);
      }
      totalBytes += buf.length;
      if (totalBytes > ATTACHMENT_MAX_TOTAL_BYTES) {
        throw new Error('Total attachment size exceeds the 12 MB limit.');
      }
      if (!verifyAttachmentSignature(ext, buf)) {
        throw new Error(`Attachment "${displayName}" does not match its declared file format.`);
      }

      const storedName = `att-${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
      let persistedToDisk = false;
      if (diskWritable) {
        const targetPath = path.resolve(safeBase, storedName);
        if (!targetPath.startsWith(safeBase + path.sep)) {
          throw new Error('Invalid attachment destination.');
        }
        try {
          fs.writeFileSync(targetPath, buf);
          writtenPaths.push(targetPath);
          persistedToDisk = true;
        } catch (err) {
          const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
          if (code === 'EROFS' || code === 'EACCES' || code === 'EPERM' || code === 'ENOSPC') {
            diskWritable = false;
            console.warn(`[attachments] Unable to write attachment to disk (${code}); continuing with in-memory email attachment delivery.`);
          } else {
            throw err;
          }
        }
      }

      saved.push({
        id: generateId('att'),
        fileName: displayName,
        mimeType: rule.mime,
        sizeBytes: buf.length,
        storedName: persistedToDisk ? storedName : '',
        url: persistedToDisk ? `/api/admin/attachments/${storedName}` : '',
      });

      if (totalEmailBytes + buf.length <= EMAIL_ATTACHMENT_MAX_TOTAL_BYTES) {
        totalEmailBytes += buf.length;
        emailAttachments.push({
          filename: displayName,
          content: buf,
          contentType: rule.mime,
        });
      }
    }

    return { saved, writtenPaths, emailAttachments };
  } catch (err) {
    cleanupAttachmentFiles(writtenPaths, safeBase);
    throw err;
  }
}

export function loadSavedEmailAttachments(
  attachments: FormAttachment[] | undefined,
  attachmentsDir: string
): EmailAttachmentPayload[] {
  if (!attachments || attachments.length === 0) return [];
  const safeBase = path.resolve(attachmentsDir);
  const loaded: EmailAttachmentPayload[] = [];
  let totalBytes = 0;

  for (const att of attachments) {
    const rawName = path.basename(att.storedName || '');
    if (!/^att-[a-zA-Z0-9._-]+$/.test(rawName)) continue;
    const resolved = path.resolve(safeBase, rawName);
    if (!resolved.startsWith(safeBase + path.sep) || !fs.existsSync(resolved)) continue;
    try {
      const buf = fs.readFileSync(resolved);
      if (buf.length === 0 || totalBytes + buf.length > EMAIL_ATTACHMENT_MAX_TOTAL_BYTES) continue;
      totalBytes += buf.length;
      loaded.push({
        filename: sanitizeDisplayFileName(att.fileName || rawName),
        content: buf,
        contentType: att.mimeType || 'application/octet-stream',
      });
    } catch {
      // ignore missing/unreadable file during retry
    }
  }

  return loaded;
}

export function redactErrorText(err: unknown): string {
  let raw = '';
  if (err instanceof Error) {
    raw = err.message || err.name;
  } else if (typeof err === 'object' && err !== null) {
    const rec = err as Record<string, unknown>;
    if (typeof rec.message === 'string' && rec.message.trim().length > 0) {
      raw = rec.message;
    } else if (typeof rec.type === 'string' && rec.type.trim().length > 0) {
      raw = `ErrorEvent (${rec.type})`;
    } else {
      try {
        raw = JSON.stringify(rec);
      } catch {
        raw = 'Unknown error';
      }
    }
  } else {
    raw = String(err ?? 'Unknown error');
  }

  let safe = raw
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, 'postgresql://[redacted]')
    .replace(/wss?:\/\/[^\s'"]+/gi, 'wss://[redacted]');
  const smtpPass = (process.env.SMTP_PASS || '').trim();
  if (smtpPass.length >= 4) {
    safe = safe.split(smtpPass).join('[redacted]');
  }
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  if (resendKey.length >= 4) {
    safe = safe.split(resendKey).join('[redacted]');
  }
  const dbUrl = (process.env.DATABASE_URL || '').trim();
  if (dbUrl.length >= 12) {
    safe = safe.split(dbUrl).join('postgresql://[redacted]');
  }
  return safe || 'Unknown error';
}
