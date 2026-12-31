import type {
  EmailDeliveryLog,
  EmailSettings,
  EnquiryRecord,
  EnquiryStatus,
  FormAttachment,
  QuotationRequest,
  QuotationStatus,
} from '../shared/types.ts';
import {
  buildEnquiryAcknowledgementEmailLog,
  buildEnquiryEmailLog,
  buildQuotationAcknowledgementEmailLog,
  buildQuotationEmailLog,
  dispatchEmail,
  type DispatchEmailResult,
  type EmailAttachmentPayload,
  type EmailBranding,
} from './email.ts';
import {
  createEnquiryInNeon,
  createQuotationInNeon,
  findEnquiryByIdempotencyKey,
  findQuotationByIdempotencyKey,
  isNeonConfigured,
  reserveEmailLogInNeon,
  updateEmailLogResultInNeon,
  type CreateEnquiryInput,
  type CreateQuotationInput,
  type DbPoolLike,
} from './neonDb.ts';
import { generateId, store } from './store.ts';

export type EmailLogDraft = Omit<
  EmailDeliveryLog,
  'id' | 'status' | 'providerUsed' | 'attempts' | 'createdAt' | 'lastAttemptAt'
>;

export interface SubmissionDeps {
  useNeon?: boolean;
  pool?: DbPoolLike;
  dispatchFn?: (params: {
    settings: EmailSettings;
    to: string[];
    cc?: string[];
    replyTo?: string;
    subject: string;
    htmlBody: string;
    attachments?: EmailAttachmentPayload[];
  }) => Promise<DispatchEmailResult>;
}

async function dispatchAndRecordNeon(
  logDraft: EmailLogDraft,
  emailSettings: EmailSettings,
  deps: SubmissionDeps,
  attachments?: EmailAttachmentPayload[]
): Promise<{ status: DispatchEmailResult['status']; skippedDuplicate: boolean }> {
  let reservation: { reserved: boolean; log: EmailDeliveryLog | null };
  try {
    reservation = await reserveEmailLogInNeon(logDraft, deps.pool);
  } catch (err) {
    console.error(
      `[submissions] Email log reservation failed for ${logDraft.referenceNumber} (${logDraft.recipientRole}):`,
      err instanceof Error ? err.message : 'Unknown error'
    );
    return { status: 'FAILED', skippedDuplicate: false };
  }

  if (!reservation.reserved || !reservation.log) {
    return {
      status: reservation.log?.status ?? 'QUEUED',
      skippedDuplicate: true,
    };
  }

  const dispatch = deps.dispatchFn ?? dispatchEmail;
  let result: DispatchEmailResult;
  try {
    result = await dispatch({
      settings: emailSettings,
      to: logDraft.to,
      cc: logDraft.cc,
      replyTo: logDraft.replyTo,
      subject: logDraft.subject,
      htmlBody: logDraft.htmlBody,
      attachments: logDraft.recipientRole === 'INTERNAL' ? attachments : undefined,
    });
  } catch (err) {
    result = {
      status: 'FAILED',
      providerUsed: 'unknown',
      errorMessage: err instanceof Error ? err.message : 'Unexpected email dispatch error',
      attemptsUsed: 1,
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
        attemptsUsed: result.attemptsUsed,
      },
      deps.pool
    );
  } catch (err) {
    console.error(
      `[submissions] Email log status update failed for ${logDraft.referenceNumber} (${logDraft.recipientRole}):`,
      err instanceof Error ? err.message : 'Unknown error'
    );
  }

  return { status: result.status, skippedDuplicate: false };
}

async function dispatchAndRecordLocal(
  logDraft: EmailLogDraft,
  emailSettings: EmailSettings,
  deps: SubmissionDeps,
  attachments?: EmailAttachmentPayload[]
): Promise<{ status: DispatchEmailResult['status']; skippedDuplicate: boolean }> {
  const alreadyExists = logDraft.dedupeKey
    ? store.getState().emailLogs.find((l) => l.dedupeKey === logDraft.dedupeKey)
    : undefined;
  if (alreadyExists) {
    return { status: alreadyExists.status, skippedDuplicate: true };
  }

  const dispatch = deps.dispatchFn ?? dispatchEmail;
  let result: DispatchEmailResult;
  try {
    result = await dispatch({
      settings: emailSettings,
      to: logDraft.to,
      cc: logDraft.cc,
      replyTo: logDraft.replyTo,
      subject: logDraft.subject,
      htmlBody: logDraft.htmlBody,
      attachments: logDraft.recipientRole === 'INTERNAL' ? attachments : undefined,
    });
  } catch (err) {
    result = {
      status: 'FAILED',
      providerUsed: 'unknown',
      errorMessage: err instanceof Error ? err.message : 'Unexpected email dispatch error',
      attemptsUsed: 1,
    };
  }

  try {
    await store.mutate((draft) => {
      if (logDraft.dedupeKey && draft.emailLogs.some((l) => l.dedupeKey === logDraft.dedupeKey)) {
        return;
      }
      const now = new Date().toISOString();
      draft.emailLogs.unshift({
        id: generateId('eml'),
        ...logDraft,
        status: result.status,
        providerUsed: result.providerUsed,
        providerMessageId: result.providerMessageId,
        errorMessage: result.errorMessage,
        attempts: result.attemptsUsed,
        createdAt: now,
        lastAttemptAt: now,
        sentAt: result.status === 'SENT' ? now : undefined,
      });
      if (logDraft.relatedType === 'QUOTATION') {
        const q = draft.quotations.find((x) => x.id === logDraft.relatedId);
        if (q) {
          if (logDraft.recipientRole === 'CUSTOMER') q.ackEmailStatus = result.status;
          else q.emailStatus = result.status;
        }
      } else if (logDraft.relatedType === 'ENQUIRY') {
        const e = draft.enquiries.find((x) => x.id === logDraft.relatedId);
        if (e) {
          if (logDraft.recipientRole === 'CUSTOMER') e.ackEmailStatus = result.status;
          else e.emailStatus = result.status;
        }
      }
    });
  } catch (err) {
    console.error(
      `[submissions] Local email log persistence failed for ${logDraft.referenceNumber} (${logDraft.recipientRole}):`,
      err instanceof Error ? err.message : 'Unknown error'
    );
  }

  return { status: result.status, skippedDuplicate: false };
}

export async function processRfqSubmission(params: {
  input: {
    fullName: string;
    companyName?: string;
    email: string;
    phone?: string;
    country?: string;
    additionalRequirements?: string;
    idempotencyKey?: string;
    items: Array<{ productId: string; variantId?: string; quantity: number }>;
  };
  attachments: FormAttachment[];
  emailAttachments?: EmailAttachmentPayload[];
  emailSettings: EmailSettings;
  branding?: EmailBranding;
  deps?: SubmissionDeps;
}): Promise<{
  quotation: QuotationRequest;
  duplicate: boolean;
  emailStatus: DispatchEmailResult['status'];
  ackEmailStatus?: DispatchEmailResult['status'];
  storage: 'neon' | 'local';
}> {
  const deps = params.deps ?? {};
  const useNeon = deps.useNeon ?? isNeonConfigured();
  const state = store.getState();

  // Merge duplicate line items & validate against catalogue before writing
  const mergedMap = new Map<string, { productId: string; variantId?: string; quantity: number }>();
  for (const item of params.input.items) {
    const key = `${item.productId}::${item.variantId || ''}`;
    const prev = mergedMap.get(key);
    if (prev) prev.quantity += item.quantity;
    else mergedMap.set(key, { ...item });
  }

  const snapshots = Array.from(mergedMap.values()).map((item) => {
    const prod = state.products.find((p) => p.id === item.productId && p.status === 'PUBLISHED');
    if (!prod) {
      throw new Error('One or more selected products are no longer available.');
    }
    const cat = state.categories.find((c) => c.id === prod.categoryId);
    const variant = item.variantId ? prod.variants.find((v) => v.id === item.variantId) : undefined;
    return {
      productId: prod.id,
      productSlug: prod.slug,
      productName: prod.name,
      categoryName: cat?.name || 'Catalogue',
      variantId: variant?.id,
      modelLabel: variant?.label,
      modelNumber: variant?.modelNumber || prod.modelNumber,
      sku: variant?.sku || prod.sku,
      quantity: item.quantity,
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
          storage: 'neon',
        };
      }
    }

    const neonInput: CreateQuotationInput = {
      fullName: params.input.fullName,
      companyName: params.input.companyName,
      email: params.input.email,
      phone: params.input.phone,
      country: params.input.country,
      additionalRequirements: params.input.additionalRequirements,
      attachments: params.attachments,
      idempotencyKey: params.input.idempotencyKey,
      items: snapshots,
    };

    const created = await createQuotationInNeon(neonInput, deps.pool);
    if (created.duplicate) {
      return {
        quotation: created.quotation,
        duplicate: true,
        emailStatus: created.quotation.emailStatus,
        ackEmailStatus: created.quotation.ackEmailStatus,
        storage: 'neon',
      };
    }

    const internalDraft = buildQuotationEmailLog(created.quotation, params.emailSettings, params.branding);
    const ackDraft = buildQuotationAcknowledgementEmailLog(created.quotation, params.emailSettings, params.branding);

    const internalOutcome = await dispatchAndRecordNeon(
      internalDraft,
      params.emailSettings,
      deps,
      params.emailAttachments
    );
    const ackOutcome = ackDraft
      ? await dispatchAndRecordNeon(ackDraft, params.emailSettings, deps)
      : null;

    return {
      quotation: {
        ...created.quotation,
        emailStatus: internalOutcome.status,
        ackEmailStatus: ackOutcome?.status,
      },
      duplicate: false,
      emailStatus: internalOutcome.status,
      ackEmailStatus: ackOutcome?.status,
      storage: 'neon',
    };
  }

  // Fallback local JSON store (when DATABASE_URL is not configured yet)
  const localResult = await store.mutate((draft) => {
    if (params.input.idempotencyKey) {
      const dup = draft.quotations.find((q) => q.idempotencyKey === params.input.idempotencyKey);
      if (dup) return { quotation: dup, duplicate: true };
    }
    const now = new Date().toISOString();
    const referenceNumber = store.nextRfqReference(draft);
    const quotation: QuotationRequest = {
      id: generateId('rfq'),
      referenceNumber,
      fullName: params.input.fullName,
      companyName: params.input.companyName || undefined,
      email: params.input.email,
      phone: params.input.phone || undefined,
      country: params.input.country || undefined,
      additionalRequirements: params.input.additionalRequirements || undefined,
      attachments: params.attachments.length > 0 ? params.attachments : undefined,
      items: snapshots.map((s) => ({ id: generateId('qi'), ...s })),
      status: 'NEW' as QuotationStatus,
      internalNotes: [],
      statusHistory: [
        {
          id: generateId('sh'),
          fromStatus: 'NONE',
          toStatus: 'NEW',
          changedBy: 'Customer Portal',
          note: 'Quotation request submitted online.',
          changedAt: now,
        },
      ],
      emailStatus: 'QUEUED',
      idempotencyKey: params.input.idempotencyKey,
      createdAt: now,
      updatedAt: now,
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
      storage: 'local',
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
  const ackOutcome = ackDraft
    ? await dispatchAndRecordLocal(ackDraft, params.emailSettings, deps)
    : null;

  return {
    quotation: {
      ...localResult.quotation,
      emailStatus: internalOutcome.status,
      ackEmailStatus: ackOutcome?.status,
    },
    duplicate: false,
    emailStatus: internalOutcome.status,
    ackEmailStatus: ackOutcome?.status,
    storage: 'local',
  };
}

export async function processEnquirySubmission(params: {
  input: {
    enquiryType: EnquiryRecord['enquiryType'];
    fullName: string;
    companyName?: string;
    email: string;
    phone?: string;
    country?: string;
    categoryId?: string;
    productId?: string;
    serviceId?: string;
    searchTerm?: string;
    message: string;
    idempotencyKey?: string;
  };
  attachments: FormAttachment[];
  emailAttachments?: EmailAttachmentPayload[];
  emailSettings: EmailSettings;
  branding?: EmailBranding;
  deps?: SubmissionDeps;
}): Promise<{
  enquiry: EnquiryRecord;
  duplicate: boolean;
  emailStatus: DispatchEmailResult['status'];
  ackEmailStatus?: DispatchEmailResult['status'];
  storage: 'neon' | 'local';
}> {
  const deps = params.deps ?? {};
  const useNeon = deps.useNeon ?? isNeonConfigured();
  const state = store.getState();

  const category = params.input.categoryId
    ? state.categories.find((c) => c.id === params.input.categoryId)
    : undefined;
  const product = params.input.productId
    ? state.products.find((p) => p.id === params.input.productId)
    : undefined;
  const service = params.input.serviceId
    ? state.services.find((s) => s.id === params.input.serviceId)
    : undefined;

  const resolvedCategoryId = category?.id || product?.categoryId;
  const resolvedCategoryName =
    category?.name || (product ? state.categories.find((c) => c.id === product.categoryId)?.name : undefined);

  if (useNeon) {
    if (params.input.idempotencyKey) {
      const existing = await findEnquiryByIdempotencyKey(params.input.idempotencyKey, deps.pool);
      if (existing) {
        return {
          enquiry: existing,
          duplicate: true,
          emailStatus: existing.emailStatus,
          ackEmailStatus: existing.ackEmailStatus,
          storage: 'neon',
        };
      }
    }

    const neonInput: CreateEnquiryInput = {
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
      idempotencyKey: params.input.idempotencyKey,
    };

    const created = await createEnquiryInNeon(neonInput, deps.pool);
    if (created.duplicate) {
      return {
        enquiry: created.enquiry,
        duplicate: true,
        emailStatus: created.enquiry.emailStatus,
        ackEmailStatus: created.enquiry.ackEmailStatus,
        storage: 'neon',
      };
    }

    const internalDraft = buildEnquiryEmailLog(created.enquiry, params.emailSettings, params.branding);
    const ackDraft = buildEnquiryAcknowledgementEmailLog(created.enquiry, params.emailSettings, params.branding);

    const internalOutcome = await dispatchAndRecordNeon(
      internalDraft,
      params.emailSettings,
      deps,
      params.emailAttachments
    );
    const ackOutcome = ackDraft
      ? await dispatchAndRecordNeon(ackDraft, params.emailSettings, deps)
      : null;

    return {
      enquiry: {
        ...created.enquiry,
        emailStatus: internalOutcome.status,
        ackEmailStatus: ackOutcome?.status,
      },
      duplicate: false,
      emailStatus: internalOutcome.status,
      ackEmailStatus: ackOutcome?.status,
      storage: 'neon',
    };
  }

  // Fallback local JSON store (when DATABASE_URL is not configured yet)
  const localResult = await store.mutate((draft) => {
    if (params.input.idempotencyKey) {
      const dup = draft.enquiries.find((e) => e.idempotencyKey === params.input.idempotencyKey);
      if (dup) return { enquiry: dup, duplicate: true };
    }
    const now = new Date().toISOString();
    const referenceNumber = store.nextEnquiryReference(draft);
    const enquiry: EnquiryRecord = {
      id: generateId('enq'),
      referenceNumber,
      enquiryType: params.input.enquiryType,
      fullName: params.input.fullName,
      companyName: params.input.companyName || undefined,
      email: params.input.email,
      phone: params.input.phone || undefined,
      country: params.input.country || undefined,
      categoryId: resolvedCategoryId,
      categoryName: resolvedCategoryName,
      productId: product?.id,
      productName: product?.name,
      serviceId: service?.id,
      serviceName: service?.title,
      searchTerm: params.input.searchTerm || undefined,
      message: params.input.message,
      attachments: params.attachments.length > 0 ? params.attachments : undefined,
      status: 'NEW' as EnquiryStatus,
      internalNotes: [],
      statusHistory: [
        {
          id: generateId('sh'),
          fromStatus: 'NONE',
          toStatus: 'NEW',
          changedBy: 'Customer Portal',
          note: 'Enquiry submitted online.',
          changedAt: now,
        },
      ],
      emailStatus: 'QUEUED',
      idempotencyKey: params.input.idempotencyKey,
      createdAt: now,
      updatedAt: now,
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
      storage: 'local',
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
  const ackOutcome = ackDraft
    ? await dispatchAndRecordLocal(ackDraft, params.emailSettings, deps)
    : null;

  return {
    enquiry: {
      ...localResult.enquiry,
      emailStatus: internalOutcome.status,
      ackEmailStatus: ackOutcome?.status,
    },
    duplicate: false,
    emailStatus: internalOutcome.status,
    ackEmailStatus: ackOutcome?.status,
    storage: 'local',
  };
}
