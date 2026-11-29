"use client";

import { ArrowUpRight, Globe2, MessageCircle, Radar, Sparkles, TrendingUp } from "lucide-react";
import type { Meta, Stats } from "@/lib/types";
import { formatNumber } from "@/lib/utils";
import { triggerHaptic } from "@/lib/telegram";

export default function StatsRow({
  stats,
  meta,
  onParse,
}: {
  stats: Stats | null;
  meta: Meta | null;
  onParse: () => void;
}) {
  const total = stats?.total ?? meta?.total ?? 0;
  const noWebsite = stats?.no_website ?? meta?.no_website ?? 0;
  const withSocial = stats?.with_social ?? meta?.with_social ?? 0;
  const demos = stats?.demos ?? 0;
  const deals = stats?.by_status?.deal ?? 0;
  const statuses = stats?.by_status ?? { new: 0, database: 0, sent: 0, rejected: 0, deal: 0 };
  const inWork = statuses.database + statuses.sent;
  const inWorkRatio = total ? (inWork / total) * 100 : 0;
  const dealRatio = total ? (deals / total) * 100 : 0;

  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/[0.14] bg-white/[0.1] backdrop-blur-2xl backdrop-saturate-150 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_14px_34px_-14px_rgba(0,0,0,0.65)] lg:grid-cols-4">
      <div className="flex min-w-0 flex-col justify-between bg-[#0E1016]/50 p-4">
        <div className="flex items-center justify-between gap-2 text-xs text-zinc-300">
          <span className="truncate">Всего в базе</span>
          <Radar size={14} className="shrink-0 text-zinc-400" />
        </div>
        <div className="mt-2 flex flex-wrap items-baseline gap-2">
          <span className="font-mono text-2xl font-semibold tracking-tight text-zinc-100 tabular-nums">
            {formatNumber(total)}
          </span>
          <span className="text-xs text-zinc-400">
            <span className="font-mono text-emerald-400">{formatNumber(deals)}</span> сделок
          </span>
        </div>
      </div>

      <div className="flex min-w-0 flex-col justify-between bg-[#0E1016]/50 p-4">
        <div className="flex items-center justify-between gap-2 text-xs text-zinc-300">
          <span className="truncate">Без сайта</span>
          <Globe2 size={14} className="shrink-0 text-zinc-400" />
        </div>
        <div className="mt-2 flex flex-wrap items-baseline gap-2">
          <span className="font-mono text-2xl font-semibold tracking-tight text-zinc-100 tabular-nums">
            {formatNumber(noWebsite)}
          </span>
          {total > 0 && (
            <span className="font-mono text-xs text-zinc-300 tabular-nums">
              {Math.round((noWebsite / total) * 100)}%
            </span>
          )}
        </div>
      </div>

      <div className="flex min-w-0 flex-col justify-between bg-[#0E1016]/50 p-4">
        <div className="flex items-center justify-between gap-2 text-xs text-zinc-300">
          <span className="truncate">Есть мессенджеры</span>
          <MessageCircle size={14} className="shrink-0 text-zinc-400" />
        </div>
        <div className="mt-2 flex flex-wrap items-baseline gap-2">
          <span className="font-mono text-2xl font-semibold tracking-tight text-zinc-100 tabular-nums">
            {formatNumber(withSocial)}
          </span>
          <span className="text-xs text-zinc-400">
            <span className="font-mono text-zinc-200">{formatNumber(demos)}</span> демо
          </span>
        </div>
      </div>

      <div className="flex min-w-0 flex-col justify-between bg-[#0E1016]/50 p-4">
        <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
          <span className="truncate">Воронка</span>
          <button
            onClick={() => {
              triggerHaptic("light");
              onParse();
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium text-zinc-200 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] transition hover:border-white/[0.22] hover:bg-white/[0.1] hover:text-white"
          >
            <ArrowUpRight size={11} /> Сбор
          </button>
        </div>
        <div className="mt-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>В работе: <strong className="font-mono text-zinc-100">{formatNumber(inWork)}</strong></span>
            <span className="font-mono text-emerald-400">{total ? Math.round((deals / total) * 100) : 0}%</span>
          </div>
          <div className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-[#1E2028]">
            {inWorkRatio > 0 && (
              <div className="bg-zinc-400 transition-all duration-500" style={{ width: `${inWorkRatio}%` }} />
            )}
            {dealRatio > 0 && (
              <div className="bg-emerald-500 transition-all duration-500" style={{ width: `${dealRatio}%` }} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
