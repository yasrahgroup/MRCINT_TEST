import React, { useCallback, useEffect, useState } from 'react';
import { Download, Paperclip, Printer } from 'lucide-react';
import type {
  EnquiryRecord,
  EnquiryStatus,
  QuotationRequest,
  QuotationStatus,
} from '../../../shared/types.ts';
import { apiRequest } from '../../lib/api.ts';

interface SalesManagerProps {
  mode: 'enquiries' | 'quotations';
  token: string;
  canManage: boolean;
  onNotify: (msg: string) => void;
}

const ENQUIRY_STATUSES: EnquiryStatus[] = [
  'NEW',
  'ASSIGNED',
  'IN_PROGRESS',
  'AWAITING_CUSTOMER',
  'RESOLVED',
  'CLOSED',
];

const QUOTATION_STATUSES: QuotationStatus[] = [
  'NEW',
  'UNDER_REVIEW',
  'QUOTED',
  'ACCEPTED',
  'DECLINED',
  'CLOSED',
];

export const SalesManager: React.FC<SalesManagerProps> = ({ mode, token, canManage, onNotify }) => {
  const [enquiries, setEnquiries] = useState<EnquiryRecord[]>([]);
  const [quotations, setQuotations] = useState<QuotationRequest[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      if (search.trim()) qs.set('q', search.trim());
      if (mode === 'enquiries') {
        const res = await apiRequest<{ enquiries: EnquiryRecord[] }>(`/api/admin/enquiries?${qs.toString()}`, {
          token,
        });
        setEnquiries(res.enquiries);
      } else {
        const res = await apiRequest<{ quotations: QuotationRequest[] }>(
          `/api/admin/quotations?${qs.toString()}`,
          { token }
        );
        setQuotations(res.quotations);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load records.');
    } finally {
      setLoading(false);
    }
  }, [mode, statusFilter, search, token]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleExportCsv = async () => {
    const endpoint = mode === 'enquiries' ? '/api/admin/enquiries/export.csv' : '/api/admin/quotations/export.csv';
    const res = await fetch(endpoint, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) {
      setError('Unable to export CSV.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = mode === 'enquiries' ? 'mrc-enquiries.csv' : 'mrc-quotations.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadAttachment = async (storedName: string, fileName: string) => {
    try {
      const res = await fetch(`/api/admin/attachments/${encodeURIComponent(storedName)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setError('Unable to download attachment.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('Unable to download attachment.');
    }
  };

  const selectedEnquiry = mode === 'enquiries' ? enquiries.find((e) => e.id === selectedId) : undefined;
  const selectedQuotation = mode === 'quotations' ? quotations.find((q) => q.id === selectedId) : undefined;

  const updateEnquiry = async (id: string, body: Record<string, unknown>) => {
    await apiRequest(`/api/admin/enquiries/${id}`, { method: 'PUT', token, body });
    onNotify('Enquiry updated.');
    setNoteInput('');
    await load();
  };

  const updateQuotation = async (id: string, body: Record<string, unknown>) => {
    await apiRequest(`/api/admin/quotations/${id}`, { method: 'PUT', token, body });
    onNotify('Quotation updated.');
    setNoteInput('');
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-[var(--color-ink)] font-medium">
            {mode === 'enquiries' ? 'Enquiry Management' : 'Quotation Requests'}
          </h1>
          <p className="text-sm text-[var(--color-text-secondary)] mt-1">
            Track status history, follow-up dates, internal notes, and email delivery status.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="btn-secondary !min-h-[42px] !py-2 !px-4 !text-sm no-print"
        >
          <Download className="w-4 h-4" />
          <span>Export CSV</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3 no-print">
        <input
          type="search"
          placeholder="Search reference, customer, company..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="mrc-input !w-72 !min-h-[42px] !py-1.5 text-sm"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="mrc-input !w-auto !min-h-[42px] !py-1.5 text-sm"
        >
          <option value="ALL">All Statuses</option>
          {(mode === 'enquiries' ? ENQUIRY_STATUSES : QUOTATION_STATUSES).map((s) => (
            <option key={s} value={s}>
              {s.replaceAll('_', ' ')}
            </option>
          ))}
        </select>
      </div>

      {error && <div className="p-3.5 rounded-lg bg-[#FBF1F0] border border-[#C93E3C] text-[#8F2826] text-sm">{error}</div>}

      {loading ? (
        <div className="h-44 rounded-lg bg-[var(--color-surface-alt)] animate-pulse" />
      ) : (mode === 'enquiries' ? enquiries : quotations).length === 0 ? (
        <div className="p-10 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] text-center text-sm text-[var(--color-text-secondary)]">
          No {mode === 'enquiries' ? 'enquiries' : 'quotation requests'} match the current filter.
        </div>
      ) : (
        <div className="overflow-x-auto bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[10px]">
          <table className="w-full text-left border-collapse min-w-[740px]">
            <thead>
              <tr className="bg-[var(--color-surface-alt)] text-xs uppercase tracking-wider text-[var(--color-text-secondary)]">
                <th className="py-3 px-4 font-semibold">Reference</th>
                <th className="py-3 px-4 font-semibold">Customer</th>
                <th className="py-3 px-4 font-semibold">
                  {mode === 'enquiries' ? 'Type / Subject' : 'Items'}
                </th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold">Email</th>
                <th className="py-3 px-4 font-semibold">Date</th>
              </tr>
            </thead>
            <tbody>
              {mode === 'enquiries'
                ? enquiries.map((e) => (
                    <tr
                      key={e.id}
                      onClick={() => setSelectedId(e.id)}
                      className="border-t border-[var(--color-border)] text-sm hover:bg-[var(--color-bg)] cursor-pointer"
                    >
                      <td className="py-3 px-4 font-semibold tabular-nums">{e.referenceNumber}</td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-[var(--color-ink)]">{e.fullName}</p>
                        <p className="text-xs text-[var(--color-text-secondary)]">{e.companyName || e.email}</p>
                      </td>
                      <td className="py-3 px-4 text-[var(--color-text-secondary)]">
                        {e.enquiryType} · {e.serviceName || e.productName || 'General'}
                      </td>
                      <td className="py-3 px-4 font-medium">{e.status.replaceAll('_', ' ')}</td>
                      <td className="py-3 px-4 text-xs">{e.emailStatus}</td>
                      <td className="py-3 px-4 text-xs tabular-nums text-[var(--color-text-secondary)]">
                        {new Date(e.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))
                : quotations.map((q) => (
                    <tr
                      key={q.id}
                      onClick={() => setSelectedId(q.id)}
                      className="border-t border-[var(--color-border)] text-sm hover:bg-[var(--color-bg)] cursor-pointer"
                    >
                      <td className="py-3 px-4 font-semibold tabular-nums">{q.referenceNumber}</td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-[var(--color-ink)]">{q.fullName}</p>
                        <p className="text-xs text-[var(--color-text-secondary)]">{q.companyName || q.email}</p>
                      </td>
                      <td className="py-3 px-4 text-[var(--color-text-secondary)] tabular-nums">
                        {q.items.length} item{q.items.length === 1 ? '' : 's'}
                      </td>
                      <td className="py-3 px-4 font-medium">{q.status.replaceAll('_', ' ')}</td>
                      <td className="py-3 px-4 text-xs">{q.emailStatus}</td>
                      <td className="py-3 px-4 text-xs tabular-nums text-[var(--color-text-secondary)]">
                        {new Date(q.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Detail panel */}
      {(selectedEnquiry || selectedQuotation) && (
        <div className="p-6 rounded-[10px] border border-[var(--color-gold)] bg-[var(--color-surface)] space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--color-border)] pb-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-gold)] tabular-nums">
                {selectedEnquiry?.referenceNumber || selectedQuotation?.referenceNumber}
              </p>
              <h2 className="font-display text-2xl text-[var(--color-ink)]">
                {selectedEnquiry?.fullName || selectedQuotation?.fullName}
              </h2>
              <p className="text-sm text-[var(--color-text-secondary)]">
                {selectedEnquiry?.companyName || selectedQuotation?.companyName || 'Individual'} ·{' '}
                {selectedEnquiry?.email || selectedQuotation?.email}
                {(selectedEnquiry?.phone || selectedQuotation?.phone) &&
                  ` · ${selectedEnquiry?.phone || selectedQuotation?.phone}`}
              </p>
            </div>
            <div className="flex items-center gap-2 no-print">
              {selectedQuotation && (
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="btn-secondary !min-h-[38px] !py-1.5 !px-3.5 !text-xs"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Summary</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="text-xs font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-ink)] px-2 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>

          {selectedQuotation && (
            <div className="overflow-x-auto border border-[var(--color-border)] rounded-lg">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="bg-[var(--color-surface-alt)] text-xs uppercase tracking-wider text-[var(--color-text-secondary)]">
                  <tr>
                    <th className="py-2.5 px-4">Product Snapshot</th>
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4">Model / SKU</th>
                    <th className="py-2.5 px-4 text-right">Qty</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedQuotation.items.map((item) => (
                    <tr key={item.id} className="border-t border-[var(--color-border)]">
                      <td className="py-2.5 px-4 font-medium">{item.productName}</td>
                      <td className="py-2.5 px-4 text-[var(--color-text-secondary)]">{item.categoryName}</td>
                      <td className="py-2.5 px-4 text-[var(--color-text-secondary)]">
                        {item.modelLabel || item.modelNumber || item.sku || 'Standard family'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold tabular-nums">{item.quantity}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {(selectedEnquiry?.message || selectedQuotation?.additionalRequirements) && (
            <div className="p-4 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)]">
              <p className="text-xs font-semibold text-[var(--color-gold)] mb-1">Customer Notes</p>
              <p className="text-sm text-[var(--color-ink)] whitespace-pre-line">
                {selectedEnquiry?.message || selectedQuotation?.additionalRequirements}
              </p>
            </div>
          )}

          {(selectedEnquiry?.attachments || selectedQuotation?.attachments || []).length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-gold)] inline-flex items-center gap-1.5">
                <Paperclip className="w-3.5 h-3.5" />
                <span>Attached Files</span>
              </h3>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(selectedEnquiry?.attachments || selectedQuotation?.attachments || []).map((att) => (
                  <li
                    key={att.id}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg bg-[var(--color-bg)] border border-[var(--color-border)]"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--color-ink)] truncate">{att.fileName}</p>
                      <p className="text-[11px] text-[var(--color-text-secondary)] tabular-nums">
                        {att.sizeBytes < 1024 * 1024
                          ? `${Math.max(1, Math.round(att.sizeBytes / 1024))} KB`
                          : `${(att.sizeBytes / (1024 * 1024)).toFixed(1)} MB`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDownloadAttachment(att.storedName, att.fileName)}
                      className="btn-secondary !min-h-[32px] !py-1 !px-2.5 !text-xs shrink-0 no-print"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {canManage && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-[var(--color-border)] no-print">
              <div>
                <label className="block text-xs font-semibold mb-1">Status</label>
                <select
                  className="mrc-input !min-h-[40px]"
                  value={selectedEnquiry?.status || selectedQuotation?.status}
                  onChange={(e) => {
                    if (selectedEnquiry) {
                      void updateEnquiry(selectedEnquiry.id, { status: e.target.value });
                    } else if (selectedQuotation) {
                      void updateQuotation(selectedQuotation.id, { status: e.target.value });
                    }
                  }}
                >
                  {(selectedEnquiry ? ENQUIRY_STATUSES : QUOTATION_STATUSES).map((s) => (
                    <option key={s} value={s}>
                      {s.replaceAll('_', ' ')}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold mb-1">Add Internal Note</label>
                <div className="flex gap-2">
                  <input
                    className="mrc-input !min-h-[40px]"
                    placeholder="Record follow-up details..."
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                  />
                  <button
                    type="button"
                    disabled={!noteInput.trim()}
                    onClick={() => {
                      if (selectedEnquiry) void updateEnquiry(selectedEnquiry.id, { noteText: noteInput.trim() });
                      else if (selectedQuotation)
                        void updateQuotation(selectedQuotation.id, { noteText: noteInput.trim() });
                    }}
                    className="btn-primary !min-h-[40px] !py-1.5 !px-4 !text-xs shrink-0"
                  >
                    Add Note
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Notes list */}
          {(selectedEnquiry?.internalNotes || selectedQuotation?.internalNotes || []).length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-gold)]">Internal Notes</h3>
              {(selectedEnquiry?.internalNotes || selectedQuotation?.internalNotes || []).map((n) => (
                <div key={n.id} className="text-sm p-3 rounded-lg bg-[var(--color-surface-alt)]/70">
                  <p className="text-[var(--color-ink)]">{n.text}</p>
                  <p className="text-xs text-[var(--color-text-secondary)] mt-1">
                    {n.authorName} · {new Date(n.createdAt).toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
