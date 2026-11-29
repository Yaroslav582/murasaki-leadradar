"use client";

import { CheckCircle2, CircleAlert, Info, Instagram, Loader2, MessageCircle, Radar, Send, Star, X } from "lucide-react";
import type { Lead, LeadStatus } from "@/lib/types";
import { STATUS_META, categoryStyle, initials } from "@/lib/utils";

export function Spinner({ size = 16, className = "" }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={`animate-spin ${className}`} />;
}

export function StatusBadge({ status, label }: { status: LeadStatus; label?: string }) {
  const meta = STATUS_META[status] ?? STATUS_META.new;
  return (
    <span className={`inline-flex max-w-full items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-[11px] font-medium leading-tight ${meta.badge}`}>
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dot}`} />
      <span className="truncate">{label ?? meta.label}</span>
    </span>
  );
}

export function CategoryBadge({ category }: { category: string }) {
  return (
    <span className="inline-flex max-w-full items-center rounded-md border border-[#272A33] bg-[#181A1F] px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
      <span className="truncate">{category}</span>
    </span>
  );
}

export function WebsiteBadge({ hasWebsite }: { hasWebsite: boolean }) {
  if (hasWebsite) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
        Есть сайт
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/20 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-medium text-rose-300">
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" />
      Без сайта
    </span>
  );
}

export function Rating({ rating, reviews }: { rating: number | null; reviews: number }) {
  if (rating === null) {
    return <span className="text-xs text-[#6B7280]">Нет рейтинга</span>;
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs text-[#9CA3AF]">
      <Star size={12} className="fill-amber-400 text-amber-400" />
      <span className="font-mono tabular-nums tracking-tight font-semibold text-[#F3F4F6]">{rating.toFixed(1)}</span>
      <span className="font-mono tabular-nums tracking-tight text-[#6B7280]">({reviews})</span>
    </span>
  );
}

const SOCIAL_META = {
  instagram: {
    label: "Instagram",
    icon: Instagram,
    className: "text-pink-300 hover:border-pink-400/40 hover:bg-pink-400/10",
  },
  telegram: {
    label: "Telegram",
    icon: Send,
    className: "text-sky-300 hover:border-sky-400/40 hover:bg-sky-400/10",
  },
  whatsapp: {
    label: "WhatsApp",
    icon: MessageCircle,
    className: "text-emerald-300 hover:border-emerald-400/40 hover:bg-emerald-400/10",
  },
} as const;

export function SocialLinks({
  links,
  size = "sm",
  stopPropagation = true,
}: {
  links: Lead["social_links"];
  size?: "sm" | "md";
  stopPropagation?: boolean;
}) {
  const entries = (Object.keys(SOCIAL_META) as Array<keyof typeof SOCIAL_META>)
    .filter((key) => Boolean(links?.[key]))
    .map((key) => ({ key, href: links[key] as string, ...SOCIAL_META[key] }));

  if (!entries.length) return null;

  return (
    <div
      className="flex items-center gap-1.5"
      onClick={stopPropagation ? (event) => event.stopPropagation() : undefined}
    >
      {entries.map(({ key, href, label, icon: Icon, className }) => (
        <a
          key={key}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          title={label}
          aria-label={label}
          className={`inline-flex items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] transition ${className} ${
            size === "md" ? "h-9 w-9" : "h-8 w-8"
          }`}
        >
          <Icon size={size === "md" ? 16 : 14} />
        </a>
      ))}
    </div>
  );
}

export function Avatar({ name, category }: { name: string; category: string }) {
  void category;
  return (
    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#2A2D36] bg-[#181A1F] text-sm font-semibold text-zinc-200">
      {initials(name)}
    </div>
  );
}

export type ToastVariant = "success" | "error" | "info";

export interface ToastItem {
  id: number;
  message: string;
  variant: ToastVariant;
}

export function ToastStack({ toasts, onDismiss }: { toasts: ToastItem[]; onDismiss: (id: number) => void }) {
  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-[120] flex w-[min(360px,calc(100vw-2.5rem))] flex-col gap-2">
      {toasts.map((toast) => {
        const Icon = toast.variant === "success" ? CheckCircle2 : toast.variant === "error" ? CircleAlert : Info;
        const color =
          toast.variant === "success"
            ? "text-emerald-300 border-emerald-400/25"
            : toast.variant === "error"
              ? "text-rose-300 border-rose-400/25"
              : "text-sky-300 border-sky-400/25";
        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-3 rounded-xl border bg-[#0d101b]/95 px-4 py-3 text-sm text-slate-200 shadow-card backdrop-blur animate-slideUp ${color}`}
          >
            <Icon size={18} className="mt-0.5 shrink-0" />
            <p className="flex-1 leading-relaxed">{toast.message}</p>
            <button onClick={() => onDismiss(toast.id)} className="text-slate-500 transition hover:text-white" aria-label="Закрыть">
              <X size={15} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function EmptyState({
  title = "Ничего не найдено",
  description = "Попробуйте изменить фильтры или запустите сбор новых лидов.",
  action,
  showDemoCard = true,
  onStartParse,
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  showDemoCard?: boolean;
  onStartParse?: () => void;
}) {
  return (
    <div className="rounded-2xl border border-[#24262D] bg-[#111215] p-6 sm:p-10">
      <div className="mx-auto max-w-2xl text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#2C2F37] bg-[#181A1F] text-zinc-200">
          <Radar size={22} strokeWidth={1.75} />
        </div>

        <h3 className="mt-4 text-lg font-semibold tracking-tight text-white sm:text-xl">
          {title}
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-zinc-400">
          {description}
        </p>

        {onStartParse ? (
          <div className="mt-5">
            <button
              onClick={onStartParse}
              className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold"
            >
              Найти первых клиентов за 30 секунд
            </button>
          </div>
        ) : action ? (
          <div className="mt-5">{action}</div>
        ) : null}

        {showDemoCard && (
          <div className="mt-8 text-left">
            <div className="mb-2 flex items-center justify-between gap-2 px-1">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[#2A2D36] bg-[#181A1F] px-2.5 py-1 text-[11px] font-medium text-zinc-300">
                <Radar size={12} className="text-zinc-400" />
                Пример карточки лида
              </span>
              <span className="text-[11px] text-zinc-500">Так выглядит найденный клиент</span>
            </div>

            <div className="card p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#2A2D36] bg-[#181A1F] text-sm font-semibold text-zinc-200">
                    EL
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="truncate text-[14px] font-semibold text-white">Кофейня «Espresso Lab»</h4>
                      <span className="shrink-0 rounded-md border border-rose-500/20 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-300">
                        Без сайта
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                      <span className="inline-flex items-center gap-1 font-medium text-zinc-200">
                        <Star size={12} className="fill-amber-400 text-amber-400" /> 4.9
                        <span className="font-normal text-zinc-500">(128 отзывов)</span>
                      </span>
                      <span>·</span>
                      <span className="truncate text-zinc-400">ул. Ленина, 42 · Открыто</span>
                    </div>
                  </div>
                </div>

                <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
                  <span className="rounded-lg border border-[#272A33] bg-[#181A1F] p-1.5 text-zinc-300"><Send size={14} /></span>
                  <span className="rounded-lg border border-[#272A33] bg-[#181A1F] p-1.5 text-zinc-300"><Instagram size={14} /></span>
                  <span className="rounded-lg border border-[#272A33] bg-[#181A1F] p-1.5 text-zinc-300"><MessageCircle size={14} /></span>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-3 text-xs">
                <span className="text-zinc-400">
                  Выручка кофейни растёт, но сайта нет — идеальный клиент для готового демо.
                </span>
                <span className="font-medium text-zinc-200">
                  Демо-лендинг за 1 клик
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function SkeletonCard() {
  return (
    <div className="card space-y-3.5 p-5">
      <div className="flex items-center justify-between">
        <div className="skeleton h-5 w-24 rounded-full" />
        <div className="skeleton h-5 w-16 rounded-full" />
      </div>
      <div className="skeleton h-5 w-3/4 rounded-lg" />
      <div className="skeleton h-4 w-1/2 rounded-lg" />
      <div className="skeleton h-4 w-2/3 rounded-lg" />
      <div className="flex gap-2 pt-2">
        <div className="skeleton h-9 flex-1 rounded-xl" />
        <div className="skeleton h-9 w-20 rounded-xl" />
      </div>
    </div>
  );
}
