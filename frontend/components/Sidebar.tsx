"use client";

import { Building2, Filter, Flame, Globe2, MapPin, MessageCircle, Phone, RotateCcw, SlidersHorizontal, Star, X } from "lucide-react";
import type { LeadFilters, LeadStatus, Meta } from "@/lib/types";
import { ALL_STATUSES, STATUS_META, SOURCE_LABELS, categoryStyle, formatNumber } from "@/lib/utils";
import { triggerHaptic } from "@/lib/telegram";

function toggle(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

function Switch({ checked, onChange }: { checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => {
        triggerHaptic("medium");
        onChange(!checked);
      }}
      className={`relative h-5 w-9 shrink-0 rounded-full border transition ${
        checked ? "border-[#F4F4F5] bg-[#F4F4F5]" : "border-[#2A2D36] bg-[#181A1F]"
      }`}
    >
      <span
        className={`absolute top-0.5 rounded-full shadow transition-all ${
          checked ? "left-[18px] bg-[#09090B]" : "left-0.5 bg-zinc-400"
        }`}
        style={{ height: 14, width: 14 }}
      />
    </button>
  );
}

export default function Sidebar({
  meta,
  filters,
  onChange,
  onReset,
  onClose,
}: {
  meta: Meta | null;
  filters: LeadFilters;
  onChange: (patch: Partial<LeadFilters>) => void;
  onReset: () => void;
  onClose?: () => void;
}) {
  const activeCount =
    filters.cities.length +
    filters.categories.length +
    filters.statuses.length +
    filters.sources.length +
    (filters.onlyNoWebsite ? 1 : 0) +
    (filters.onlyWeakOrBroken ? 1 : 0) +
    (filters.onlySocial ? 1 : 0) +
    (filters.onlyPhone ? 1 : 0) +
    (filters.minRating !== null ? 1 : 0);

  return (
    <aside className="flex h-full w-[280px] shrink-0 flex-col border-r border-white/[0.11] bg-[#0B0C10]/60 backdrop-blur-2xl backdrop-saturate-150 pt-2">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-xl border border-white/[0.12] bg-white/[0.06] text-zinc-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]">
            <SlidersHorizontal size={14} />
          </div>
          <div>
            <p className="text-sm font-semibold text-zinc-100">Фильтры</p>
            <p className="text-[11px] text-zinc-500">
              {activeCount ? (
                <>Активно: <span className="font-mono tabular-nums tracking-tight text-zinc-200">{activeCount}</span></>
              ) : (
                "Все лиды"
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => {
              triggerHaptic("light");
              onReset();
            }}
            className="icon-btn !h-7 !w-7"
            title="Сбросить фильтры"
          >
            <RotateCcw size={13} />
          </button>
          {onClose ? (
            <button
              onClick={() => {
                triggerHaptic("light");
                onClose();
              }}
              className="icon-btn !h-7 !w-7 lg:hidden"
              title="Закрыть"
            >
              <X size={14} />
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto px-4 py-5">
        <section className="space-y-2.5">
          <p className="label">Быстрые фильтры</p>

          <label className="flex cursor-pointer items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-xs text-[#94A3B8]">
              <Globe2 size={14} className="text-rose-400" />
              Только без сайта
            </span>
            <Switch checked={filters.onlyNoWebsite} onChange={(value) => onChange({ onlyNoWebsite: value })} />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-xs text-[#D4D4D8]">
              <Flame size={14} className="text-amber-400" />
              Горячие (нет / сломан)
            </span>
            <Switch checked={Boolean(filters.onlyWeakOrBroken)} onChange={(value) => onChange({ onlyWeakOrBroken: value })} />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-xs text-zinc-300">
              <MessageCircle size={14} className="text-zinc-400" />
              Только с соцсетями
            </span>
            <Switch checked={filters.onlySocial} onChange={(value) => onChange({ onlySocial: value })} />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-xs text-zinc-300">
              <Phone size={14} className="text-zinc-400" />
              Только с телефоном
            </span>
            <Switch checked={filters.onlyPhone} onChange={(value) => onChange({ onlyPhone: value })} />
          </label>
        </section>

        <section className="space-y-2.5">
          <p className="label flex items-center gap-1.5">
            <Star size={11} className="text-amber-400" /> Рейтинг
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { label: "Любой", value: null },
              { label: "4.0+", value: 4 },
              { label: "4.5+", value: 4.5 },
            ].map((option) => (
              <button
                key={option.label}
                onClick={() => {
                  triggerHaptic("light");
                  onChange({ minRating: option.value });
                }}
                className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
                  filters.minRating === option.value
                    ? "border-zinc-500 bg-zinc-800 text-white"
                    : "border-[#24262D] bg-[#16181D] text-zinc-400 hover:border-[#343742] hover:text-zinc-200"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </section>

        <section className="space-y-2.5">
          <p className="label flex items-center gap-1.5">
            <MapPin size={11} className="text-zinc-400" /> Города
          </p>
          <div className="space-y-0.5">
            {(meta?.cities ?? []).map((city) => {
              const active = filters.cities.includes(city.value);
              return (
                <button
                  key={city.value}
                  onClick={() => {
                    triggerHaptic("light");
                    onChange({ cities: toggle(filters.cities, city.value) });
                  }}
                  className={`flex w-full min-w-0 items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition ${
                    active ? "bg-zinc-800 text-white" : "text-zinc-400 hover:bg-[#181A1F] hover:text-zinc-200"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                        active ? "border-[#F4F4F5] bg-[#F4F4F5]" : "border-zinc-600"
                      }`}
                    >
                      {active ? <span className="h-1.5 w-1.5 rounded-[1px] bg-[#09090B]" /> : null}
                    </span>
                    <span className="truncate">{city.value}</span>
                  </span>
                  <span className={`shrink-0 text-[11px] font-mono tabular-nums ${active ? "text-zinc-200" : "text-zinc-500"}`}>
                    {formatNumber(city.count)}
                  </span>
                </button>
              );
            })}
            {!meta?.cities.length ? <p className="text-xs text-zinc-500">Пока нет данных</p> : null}
          </div>
        </section>

        <section className="space-y-2.5">
          <p className="label flex items-center gap-1.5">
            <Building2 size={11} className="text-zinc-400" /> Ниши
          </p>
          <div className="flex flex-wrap gap-1.5">
            {(meta?.categories ?? []).map((category) => {
              const active = filters.categories.includes(category.value);
              return (
                <button
                  key={category.value}
                  onClick={() => {
                    triggerHaptic("light");
                    onChange({ categories: toggle(filters.categories, category.value) });
                  }}
                  className={`inline-flex max-w-full items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                    active
                      ? "border-zinc-500 bg-zinc-800 text-white"
                      : "border-[#24262D] bg-[#16181D] text-zinc-400 hover:border-[#343742] hover:text-zinc-200"
                  }`}
                >
                  <span className="truncate">{category.value}</span>
                  <span className="shrink-0 opacity-60 font-mono tabular-nums">{category.count}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="space-y-2.5">
          <p className="label flex items-center gap-1.5">
            <Filter size={11} className="text-zinc-400" /> Статус
          </p>
          <div className="flex flex-wrap gap-1.5">
            {ALL_STATUSES.map((status: LeadStatus) => {
              const active = filters.statuses.includes(status);
              const metaItem = STATUS_META[status];
              return (
                <button
                  key={status}
                  onClick={() => onChange({ statuses: toggle(filters.statuses, status) })}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                    active ? metaItem.badge : "border-[#24262D] bg-[#16181D] text-zinc-400 hover:border-[#343742] hover:text-zinc-200"
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${metaItem.dot}`} />
                  {metaItem.label}
                </button>
              );
            })}
          </div>
        </section>

        {(meta?.sources?.length ?? 0) > 1 ? (
          <section className="space-y-2.5">
            <p className="label">Источник</p>
            <div className="flex flex-wrap gap-1.5">
              {(meta?.sources ?? []).map((source) => {
                const active = filters.sources.includes(source.value);
                return (
                  <button
                    key={source.value}
                    onClick={() => onChange({ sources: toggle(filters.sources, source.value) })}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                      active
                        ? "border-zinc-500 bg-zinc-800 text-white"
                        : "border-[#24262D] bg-[#16181D] text-zinc-400 hover:border-[#343742] hover:text-zinc-200"
                    }`}
                  >
                    {SOURCE_LABELS[source.value] ?? source.value}
                  </button>
                );
              })}
            </div>
          </section>
        ) : null}
      </div>

      <div className="border-t border-white/[0.04] px-4 py-3">
        <div className="rounded-lg border border-white/[0.06] bg-[#242731] p-2.5">
          <p className="text-[11px] leading-relaxed text-[#9CA3AF]">
            Фокус на компаниях <span className="text-rose-400 font-medium">без сайта</span> — конверсия в ответ выше в 3.5 раза.
          </p>
        </div>
      </div>
    </aside>
  );
}
