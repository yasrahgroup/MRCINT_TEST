import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest } from '../../lib/api.ts';

interface DashboardData {
  metrics: {
    totalProducts: number;
    publishedProducts: number;
    totalCategories: number;
    totalServices: number;
    totalEnquiries: number;
    newEnquiries: number;
    pendingQuotations: number;
    closedQuotations: number;
  };
  trends: Array<{ date: string; enquiries: number; quotations: number }>;
  topProducts: Array<{ name: string; count: number }>;
  topServices: Array<{ name: string; count: number }>;
  recentSubmissions: Array<{
    id: string;
    type: 'QUOTATION' | 'ENQUIRY';
    referenceNumber: string;
    customerName: string;
    companyName: string;
    status: string;
    summary: string;
    createdAt: string;
  }>;
}

export const DashboardView: React.FC<{ token: string; onNavigate: (tab: string) => void }> = ({
  token,
  onNavigate,
}) => {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiRequest<DashboardData>('/api/admin/dashboard', { token })
      .then((res) => setData(res))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load dashboard.'))
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-24 rounded-lg bg-[var(--color-surface-alt)]" />
        ))}
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-4 rounded-lg bg-[#FBF1F0] border border-[#C93E3C] text-[#8F2826] text-sm text-[var(--color-ink)]">
        {error || 'Dashboard data unavailable.'}
      </div>
    );
  }

  const m = data.metrics;
  const statItems = [
    { label: 'Total Products', value: m.totalProducts, tab: 'products' },
    { label: 'Published Products', value: m.publishedProducts, tab: 'products' },
    { label: 'Categories', value: m.totalCategories, tab: 'categories' },
    { label: 'Services', value: m.totalServices, tab: 'services' },
    { label: 'Total Enquiries', value: m.totalEnquiries, tab: 'enquiries' },
    { label: 'New Enquiries', value: m.newEnquiries, tab: 'enquiries' },
    { label: 'Pending Quotations', value: m.pendingQuotations, tab: 'quotations' },
    { label: 'Closed Quotations', value: m.closedQuotations, tab: 'quotations' },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl text-[var(--color-ink)] font-medium">Dashboard</h1>
        <p className="text-sm text-[var(--color-text-secondary)] mt-1">
          Live metrics calculated directly from stored catalogue, enquiry, and quotation records.
        </p>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {statItems.map((s) => (
          <button
            key={s.label}
            type="button"
            onClick={() => onNavigate(s.tab)}
            className="text-left p-5 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] hover:border-[var(--color-gold)] transition-colors cursor-pointer"
          >
            <p className="text-xs font-medium text-[var(--color-text-secondary)]">{s.label}</p>
            <p className="mt-2 font-display text-3xl text-[var(--color-ink)] tabular-nums">{s.value}</p>
          </button>
        ))}
      </div>

      {/* 7-day Submissions Trend + Top Requested */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 p-6 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)]">
          <h2 className="font-display text-xl text-[var(--color-ink)] mb-1">Enquiry &amp; Quotation Activity</h2>
          <p className="text-xs text-[var(--color-text-secondary)] mb-5">Last 7 calendar days</p>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.trends} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                <XAxis dataKey="date" tick={{ fill: 'var(--color-text-secondary)', fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fill: 'var(--color-text-secondary)', fontSize: 12 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--color-surface)',
                    borderColor: 'var(--color-gold)',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="quotations" name="Quotations" fill="var(--color-navy)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="enquiries" name="Enquiries" fill="var(--color-gold)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 p-6 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] space-y-6">
          <div>
            <h2 className="font-display text-xl text-[var(--color-ink)] mb-3">Most Requested Products</h2>
            {data.topProducts.length === 0 ? (
              <p className="text-xs text-[var(--color-text-muted)]">No product requests recorded yet.</p>
            ) : (
              <ul className="space-y-2.5 text-sm">
                {data.topProducts.map((p) => (
                  <li key={p.name} className="flex items-center justify-between border-b border-[var(--color-border)] pb-2">
                    <span className="text-[var(--color-ink)] truncate pr-3">{p.name}</span>
                    <span className="font-semibold tabular-nums text-[var(--color-gold)]">{p.count}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h2 className="font-display text-xl text-[var(--color-ink)] mb-3">Most Requested Services</h2>
            {data.topServices.length === 0 ? (
              <p className="text-xs text-[var(--color-text-muted)]">No service enquiries recorded yet.</p>
            ) : (
              <ul className="space-y-2.5 text-sm">
                {data.topServices.map((s) => (
                  <li key={s.name} className="flex items-center justify-between border-b border-[var(--color-border)] pb-2">
                    <span className="text-[var(--color-ink)] truncate pr-3">{s.name}</span>
                    <span className="font-semibold tabular-nums text-[var(--color-gold)]">{s.count}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Recent Submissions */}
      <div className="rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] overflow-hidden">
        <div className="px-6 py-4 border-b border-[var(--color-border)] flex items-center justify-between">
          <h2 className="font-display text-xl text-[var(--color-ink)]">Recent Submissions</h2>
        </div>
        {data.recentSubmissions.length === 0 ? (
          <p className="p-6 text-sm text-[var(--color-text-secondary)]">
            No enquiries or quotation requests have been submitted yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="bg-[var(--color-surface-alt)] text-xs uppercase tracking-wider text-[var(--color-text-secondary)]">
                  <th className="py-3 px-5 font-semibold">Reference</th>
                  <th className="py-3 px-5 font-semibold">Type</th>
                  <th className="py-3 px-5 font-semibold">Customer</th>
                  <th className="py-3 px-5 font-semibold">Details</th>
                  <th className="py-3 px-5 font-semibold">Status</th>
                  <th className="py-3 px-5 font-semibold">Date</th>
                </tr>
              </thead>
              <tbody>
                {data.recentSubmissions.map((sub) => (
                  <tr
                    key={sub.id}
                    onClick={() => onNavigate(sub.type === 'QUOTATION' ? 'quotations' : 'enquiries')}
                    className="border-t border-[var(--color-border)] text-sm hover:bg-[var(--color-bg)] cursor-pointer"
                  >
                    <td className="py-3 px-5 font-semibold tabular-nums text-[var(--color-ink)]">{sub.referenceNumber}</td>
                    <td className="py-3 px-5 text-[var(--color-text-secondary)]">{sub.type}</td>
                    <td className="py-3 px-5 text-[var(--color-ink)]">
                      {sub.customerName}
                      {sub.companyName ? ` · ${sub.companyName}` : ''}
                    </td>
                    <td className="py-3 px-5 text-[var(--color-text-secondary)]">{sub.summary}</td>
                    <td className="py-3 px-5 text-[var(--color-ink)] font-medium">{sub.status.replaceAll('_', ' ')}</td>
                    <td className="py-3 px-5 text-[var(--color-text-secondary)] tabular-nums">
                      {new Date(sub.createdAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
