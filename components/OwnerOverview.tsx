'use client';

import React from 'react';
import {
  ArrowRight,
  Receipt,
  RefreshCw,
  Store,
  TrendingUp,
  UtensilsCrossed,
  Wallet,
  CloudOff,
} from 'lucide-react';
import { formatKHR, formatUSD } from '@/lib/data';
import type { BranchId, BranchSummary } from '@/lib/auth-types';
import type { CloudSyncStatus } from '@/lib/pos-api';

interface OwnerOverviewProps {
  branches: BranchSummary[];
  cloudStatus: CloudSyncStatus;
  isLoading: boolean;
  onRefresh: () => void;
  onEnterBranch: (branchId: BranchId) => void;
  onOpenSettings: () => void;
}

export default function OwnerOverview({
  branches,
  cloudStatus,
  isLoading,
  onRefresh,
  onEnterBranch,
  onOpenSettings,
}: OwnerOverviewProps) {
  const combined = branches.reduce(
    (acc, b) => ({
      todayRevenue: acc.todayRevenue + b.todayRevenue,
      todayProfit: acc.todayProfit + b.todayProfit,
      todayExpenses: acc.todayExpenses + (b.todayExpenses || 0),
      todayNetProfit:
        acc.todayNetProfit + (b.todayNetProfit ?? b.todayProfit - (b.todayExpenses || 0)),
      todayReceipts: acc.todayReceipts + b.todayReceiptsCount,
      occupiedTables: acc.occupiedTables + b.occupiedTables,
      totalUnpaid: acc.totalUnpaid + b.totalUnpaid,
      totalRevenue: acc.totalRevenue + b.totalRevenue,
      totalProfit: acc.totalProfit + b.totalProfit,
      totalExpenses: acc.totalExpenses + (b.totalExpenses || 0),
    }),
    {
      todayRevenue: 0,
      todayProfit: 0,
      todayExpenses: 0,
      todayNetProfit: 0,
      todayReceipts: 0,
      occupiedTables: 0,
      totalUnpaid: 0,
      totalRevenue: 0,
      totalProfit: 0,
      totalExpenses: 0,
    }
  );

  const combinedReceipts = branches
    .flatMap((b) =>
      b.recentReceipts.map((r) => ({
        ...r,
        branchId: b.branchId,
        branchName: b.displayName,
      }))
    )
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 20);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-5">
      {/* Header */}
      <div
        className="rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 theme-card"
        style={{
          backgroundColor: 'var(--t-surface-card)',
          borderColor: 'var(--t-border-card)',
        }}
      >
        <div>
          <h1 className="text-lg sm:text-xl font-extrabold" style={{ color: 'var(--t-text-primary)' }}>
            ផ្ទាំងគ្រប់គ្រងម្ចាស់ហាង (សរុបទាំង ២ ហាង)
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--t-text-muted)' }}>
            តាមដានការលក់ ចំណេញ និងវិក្កយបត្រជាក់ស្ដែងពីគណនីទី២ និងទី៣ ដាច់ដោយឡែកពីគ្នា
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold theme-cta transition-all disabled:opacity-60 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>ទាញទិន្នន័យថ្មី</span>
        </button>
      </div>

      {/* Cloud Not Ready Notice */}
      {cloudStatus !== 'connected' && (
        <div
          className="rounded-2xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
          style={{
            backgroundColor: 'var(--t-amber-soft)',
            borderColor: 'var(--t-amber-border)',
            color: 'var(--t-amber-text)',
          }}
        >
          <div className="flex items-center gap-2 font-semibold">
            <CloudOff className="w-4 h-4 shrink-0" />
            <span>
              {cloudStatus === 'schema_missing'
                ? 'ត្រូវ Run SQL ថ្មីក្នុង Supabase ដើម្បីមើលប្រតិបត្តិការអនឡាញពីហាងទាំង ២។'
                : 'មិនទាន់ភ្ជាប់ Supabase អនឡាញទេ។ សូមពិនិត្យការកំណត់នៅក្នុង Settings។'}
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="px-3 py-1.5 rounded-lg font-bold border text-[11px] shrink-0"
            style={{
              backgroundColor: 'var(--t-surface-card)',
              borderColor: 'var(--t-amber-border)',
              color: 'var(--t-text-primary)',
            }}
          >
            បើក Settings
          </button>
        </div>
      )}

      {/* Combined KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div
          className="rounded-2xl border p-4 space-y-1 theme-card"
          style={{
            backgroundColor: 'var(--t-surface-card)',
            borderColor: 'var(--t-border-card)',
          }}
        >
          <div className="flex items-center justify-between text-[11px] font-bold" style={{ color: 'var(--t-text-muted)' }}>
            <span>លក់ថ្ងៃនេះ (សរុប)</span>
            <Wallet className="w-4 h-4" style={{ color: 'var(--t-accent)' }} />
          </div>
          <div className="text-lg font-extrabold tabular-nums" style={{ color: 'var(--t-text-primary)' }}>
            {formatKHR(combined.todayRevenue)}
          </div>
          <div className="text-[11px] font-semibold" style={{ color: 'var(--t-text-muted)' }}>
            {formatUSD(combined.todayRevenue)} · {combined.todayReceipts} បុង
          </div>
        </div>

        <div
          className="rounded-2xl border p-4 space-y-1 theme-card"
          style={{
            backgroundColor: 'var(--t-surface-card)',
            borderColor: 'var(--t-border-card)',
          }}
        >
          <div className="flex items-center justify-between text-[11px] font-bold" style={{ color: 'var(--t-text-muted)' }}>
            <span>ចំណេញសុទ្ធពិតថ្ងៃនេះ</span>
            <TrendingUp className="w-4 h-4" style={{ color: 'var(--t-emerald-text)' }} />
          </div>
          <div className="text-lg font-extrabold tabular-nums" style={{ color: 'var(--t-emerald-text)' }}>
            {formatKHR(combined.todayNetProfit)}
          </div>
          <div className="text-[11px] font-semibold" style={{ color: 'var(--t-text-muted)' }}>
            ដុល {formatKHR(combined.todayProfit)}
            {combined.todayExpenses > 0 ? ` · ចំណាយ -${formatKHR(combined.todayExpenses)}` : ''}
          </div>
        </div>

        <div
          className="rounded-2xl border p-4 space-y-1 theme-card"
          style={{
            backgroundColor: 'var(--t-surface-card)',
            borderColor: 'var(--t-border-card)',
          }}
        >
          <div className="flex items-center justify-between text-[11px] font-bold" style={{ color: 'var(--t-text-muted)' }}>
            <span>តុកំពុងលក់ (សរុប)</span>
            <UtensilsCrossed className="w-4 h-4" style={{ color: 'var(--t-amber-text)' }} />
          </div>
          <div className="text-lg font-extrabold tabular-nums" style={{ color: 'var(--t-text-primary)' }}>
            {combined.occupiedTables} តុ
          </div>
          <div className="text-[11px] font-semibold" style={{ color: 'var(--t-amber-text)' }}>
            មិនទាន់គិតលុយ {formatKHR(combined.totalUnpaid)}
          </div>
        </div>

        <div
          className="rounded-2xl border p-4 space-y-1 theme-card"
          style={{
            backgroundColor: 'var(--t-surface-card)',
            borderColor: 'var(--t-border-card)',
          }}
        >
          <div className="flex items-center justify-between text-[11px] font-bold" style={{ color: 'var(--t-text-muted)' }}>
            <span>ចំណូលសរុបទាំងអស់</span>
            <Receipt className="w-4 h-4" style={{ color: 'var(--t-accent)' }} />
          </div>
          <div className="text-lg font-extrabold tabular-nums" style={{ color: 'var(--t-text-primary)' }}>
            {formatKHR(combined.totalRevenue)}
          </div>
          <div className="text-[11px] font-semibold" style={{ color: 'var(--t-emerald-text)' }}>
            ចំណេញសរុប {formatKHR(combined.totalProfit)}
          </div>
        </div>
      </div>

      {/* Side-by-side Shop Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {branches.map((branch) => {
          const isShop2 = branch.branchId === 'shop2';
          return (
            <div
              key={branch.branchId}
              className="rounded-2xl border p-5 space-y-4 theme-card"
              style={{
                backgroundColor: 'var(--t-surface-card)',
                borderColor: 'var(--t-border-card)',
              }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className="w-11 h-11 rounded-2xl flex items-center justify-center border shrink-0"
                    style={{
                      backgroundColor: isShop2 ? 'var(--t-emerald-soft)' : 'var(--t-amber-soft)',
                      borderColor: isShop2 ? 'var(--t-emerald-border)' : 'var(--t-amber-border)',
                      color: isShop2 ? 'var(--t-emerald-text)' : 'var(--t-amber-text)',
                    }}
                  >
                    <Store className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold" style={{ color: 'var(--t-text-primary)' }}>
                      {branch.displayName}
                    </h2>
                    <p className="text-[11px] font-mono" style={{ color: 'var(--t-text-muted)' }}>
                      គណនី៖ {branch.username} · {isShop2 ? 'ហាងទី២' : 'ហាងទី៣'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onEnterBranch(branch.branchId)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold theme-cta transition-all shrink-0"
                >
                  <span>ចូលមើល/គ្រប់គ្រង</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div
                  className="rounded-xl border p-2.5"
                  style={{
                    backgroundColor: 'var(--t-surface-nested)',
                    borderColor: 'var(--t-border-strong)',
                  }}
                >
                  <div className="text-[10px]" style={{ color: 'var(--t-text-muted)' }}>តុកំពុងលក់</div>
                  <div className="font-extrabold mt-0.5 tabular-nums" style={{ color: 'var(--t-text-primary)' }}>
                    {branch.occupiedTables} / {branch.tablesCount}
                  </div>
                </div>
                <div
                  className="rounded-xl border p-2.5"
                  style={{
                    backgroundColor: 'var(--t-surface-nested)',
                    borderColor: 'var(--t-border-strong)',
                  }}
                >
                  <div className="text-[10px]" style={{ color: 'var(--t-text-muted)' }}>មុខម្ហូប</div>
                  <div className="font-extrabold mt-0.5 tabular-nums" style={{ color: 'var(--t-text-primary)' }}>
                    {branch.foodsCount} មុខ
                  </div>
                </div>
                <div
                  className="rounded-xl border p-2.5"
                  style={{
                    backgroundColor: 'var(--t-surface-nested)',
                    borderColor: 'var(--t-border-strong)',
                  }}
                >
                  <div className="text-[10px]" style={{ color: 'var(--t-text-muted)' }}>លក់ថ្ងៃនេះ</div>
                  <div className="font-extrabold mt-0.5 tabular-nums" style={{ color: 'var(--t-accent)' }}>
                    {formatKHR(branch.todayRevenue)}
                  </div>
                </div>
                <div
                  className="rounded-xl border p-2.5"
                  style={{
                    backgroundColor: 'var(--t-surface-nested)',
                    borderColor: 'var(--t-border-strong)',
                  }}
                >
                  <div className="text-[10px]" style={{ color: 'var(--t-text-muted)' }}>ចំណេញថ្ងៃនេះ</div>
                  <div className="font-extrabold mt-0.5 tabular-nums" style={{ color: 'var(--t-emerald-text)' }}>
                    {formatKHR(branch.todayProfit)}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-2 border-t" style={{ borderColor: 'var(--t-border)' }}>
                <span style={{ color: 'var(--t-text-muted)' }}>
                  វិក្កយបត្រសរុប៖ <strong style={{ color: 'var(--t-text-primary)' }}>{branch.receiptsCount}</strong>
                </span>
                {(branch.todayExpenses || 0) > 0 && (
                  <span style={{ color: 'var(--t-text-muted)' }}>
                    ចំណាយថ្ងៃនេះ៖ <strong className="text-red-400">-{formatKHR(branch.todayExpenses || 0)}</strong>
                  </span>
                )}
                <span style={{ color: 'var(--t-text-muted)' }}>
                  សរុប៖ <strong style={{ color: 'var(--t-text-primary)' }}>{formatKHR(branch.totalRevenue)}</strong>
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Recent Transactions Across Both Shops */}
      <div
        className="rounded-2xl border overflow-hidden theme-card"
        style={{
          backgroundColor: 'var(--t-surface-card)',
          borderColor: 'var(--t-border-card)',
        }}
      >
        <div
          className="px-4 py-3 border-b flex items-center justify-between"
          style={{ borderColor: 'var(--t-border)' }}
        >
          <h3 className="text-sm font-extrabold" style={{ color: 'var(--t-text-primary)' }}>
            ប្រតិបត្តិការថ្មីៗពីទាំង ២ ហាង
          </h3>
          <span className="text-[11px] font-semibold" style={{ color: 'var(--t-text-muted)' }}>
            {combinedReceipts.length} វិក្កយបត្រចុងក្រោយ
          </span>
        </div>

        {combinedReceipts.length === 0 ? (
          <div className="p-8 text-center text-xs" style={{ color: 'var(--t-text-muted)' }}>
            មិនទាន់មានប្រតិបត្តិការលក់ពីហាងទី២ ឬហាងទី៣ នៅឡើយទេ។
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr
                  className="border-b text-[11px]"
                  style={{
                    backgroundColor: 'var(--t-surface-nested)',
                    borderColor: 'var(--t-border)',
                    color: 'var(--t-text-muted)',
                  }}
                >
                  <th className="py-2.5 px-3 font-bold">ហាង</th>
                  <th className="py-2.5 px-3 font-bold">លេខវិក្កយបត្រ</th>
                  <th className="py-2.5 px-3 font-bold">តុ</th>
                  <th className="py-2.5 px-3 font-bold">ម៉ោង</th>
                  <th className="py-2.5 px-3 font-bold text-right">ទឹកប្រាក់</th>
                  <th className="py-2.5 px-3 font-bold text-right">ចំណេញ</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--t-border)' }}>
                {combinedReceipts.map((r) => {
                  const isShop2 = r.branchId === 'shop2';
                  return (
                    <tr key={`${r.branchId}-${r.id}`}>
                      <td className="py-2.5 px-3">
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border"
                          style={
                            isShop2
                              ? {
                                  backgroundColor: 'var(--t-emerald-soft)',
                                  borderColor: 'var(--t-emerald-border)',
                                  color: 'var(--t-emerald-text)',
                                }
                              : {
                                  backgroundColor: 'var(--t-amber-soft)',
                                  borderColor: 'var(--t-amber-border)',
                                  color: 'var(--t-amber-text)',
                                }
                          }
                        >
                          {r.branchName}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold" style={{ color: 'var(--t-text-primary)' }}>
                        {r.invoiceNo}
                      </td>
                      <td className="py-2.5 px-3" style={{ color: 'var(--t-text-secondary)' }}>
                        {r.tableNo}
                      </td>
                      <td className="py-2.5 px-3 text-[11px]" style={{ color: 'var(--t-text-muted)' }}>
                        {new Date(r.timestamp).toLocaleString('km-KH', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold tabular-nums" style={{ color: 'var(--t-accent)' }}>
                        {formatKHR(r.totalAmount)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold tabular-nums" style={{ color: 'var(--t-emerald-text)' }}>
                        +{formatKHR(r.totalProfit)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
