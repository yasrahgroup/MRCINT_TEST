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
          <div key={i} className="h-24 rounded-lg bg-[#EDE2D0]" />
        ))}
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-4 rounded-lg bg-[#FCE3E1] border border-[#E66B68] text-sm text-[#282421]">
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
        <h1 className="font-display text-3xl text-[#282421] font-medium">Dashboard</h1>
        <p className="text-sm text-[#645C54] mt-1">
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
            className="text-left p-5 rounded-[10px] border border-[#DED3C4] bg-[#FFFEFA] hover:border-[#C5A36A] transition-colors cursor-pointer"
          >
            <p className="text-xs font-medium text-[#645C54]">{s.label}</p>
            <p className="mt-2 font-display text-3xl text-[#282421] tabular-nums">{s.value}</p>
          </button>
        ))}
      </div>

      {/* 7-day Submissions Trend + Top Requested */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 p-6 rounded-[10px] border border-[#DED3C4] bg-[#FFFEFA]">
          <h2 className="font-display text-xl text-[#282421] mb-1">Enquiry &amp; Quotation Activity</h2>
          <p className="text-xs text-[#645C54] mb-5">Last 7 calendar days</p>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.trends} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EDE2D0" />
                <XAxis dataKey="date" tick={{ fill: '#645C54', fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fill: '#645C54', fontSize: 12 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#C5A36A',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="quotations" name="Quotations" fill="#F28B88" radius={[4, 4, 0, 0]} />
                <Bar dataKey="enquiries" name="Enquiries" fill="#C5A36A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 p-6 rounded-[10px] border border-[#DED3C4] bg-[#FFFEFA] space-y-6">
          <div>
            <h2 className="font-display text-xl text-[#282421] mb-3">Most Requested Products</h2>
            {data.topProducts.length === 0 ? (
              <p className="text-xs text-[#756A60]">No product requests recorded yet.</p>
            ) : (
              <ul className="space-y-2.5 text-sm">
                {data.topProducts.map((p) => (
                  <li key={p.name} className="flex items-center justify-between border-b border-[#EDE2D0] pb-2">
                    <span className="text-[#282421] truncate pr-3">{p.name}</span>
                    <span className="font-semibold tabular-nums text-[#96744A]">{p.count}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h2 className="font-display text-xl text-[#282421] mb-3">Most Requested Services</h2>
            {data.topServices.length === 0 ? (
              <p className="text-xs text-[#756A60]">No service enquiries recorded yet.</p>
            ) : (
              <ul className="space-y-2.5 text-sm">
                {data.topServices.map((s) => (
                  <li key={s.name} className="flex items-center justify-between border-b border-[#EDE2D0] pb-2">
                    <span className="text-[#282421] truncate pr-3">{s.name}</span>
                    <span className="font-semibold tabular-nums text-[#96744A]">{s.count}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Recent Submissions */}
      <div className="rounded-[10px] border border-[#DED3C4] bg-[#FFFEFA] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#DED3C4] flex items-center justify-between">
          <h2 className="font-display text-xl text-[#282421]">Recent Submissions</h2>
        </div>
        {data.recentSubmissions.length === 0 ? (
          <p className="p-6 text-sm text-[#645C54]">
            No enquiries or quotation requests have been submitted yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="bg-[#F3EBDE] text-xs uppercase tracking-wider text-[#645C54]">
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
                    className="border-t border-[#EDE2D0] text-sm hover:bg-[#FAF7F0] cursor-pointer"
                  >
                    <td className="py-3 px-5 font-semibold tabular-nums text-[#282421]">{sub.referenceNumber}</td>
                    <td className="py-3 px-5 text-[#645C54]">{sub.type}</td>
                    <td className="py-3 px-5 text-[#282421]">
                      {sub.customerName}
                      {sub.companyName ? ` · ${sub.companyName}` : ''}
                    </td>
                    <td className="py-3 px-5 text-[#645C54]">{sub.summary}</td>
                    <td className="py-3 px-5 text-[#282421] font-medium">{sub.status.replaceAll('_', ' ')}</td>
                    <td className="py-3 px-5 text-[#645C54] tabular-nums">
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
