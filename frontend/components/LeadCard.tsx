"use client";

import { Check, ChevronRight, Database, Flame, Layers, MapPin, MessageCircle, Phone, Send, Star } from "lucide-react";
import type { Lead } from "@/lib/types";
import {
  STATUS_META,
  WEBSITE_STATUS_META,
  categoryStyle,
  getLeadScore,
  getLeadScoreBadge,
  getTelegramUrl,
  getWebsiteStatus,
  getWhatsAppUrl,
  phoneDigits,
} from "@/lib/utils";
import { triggerHaptic } from "@/lib/telegram";
import { SocialLinks, Spinner } from "./ui";

export default function LeadCard({
  lead,
  onOpen,
  onStatus,
  onDemo,
  generating,
}: {
  lead: Lead;
  onOpen: (lead: Lead) => void;
  onStatus: (lead: Lead, status: Lead["status"]) => void;
  onDemo: (lead: Lead) => void;
  generating: boolean;
}) {
  const status = STATUS_META[lead.status] ?? STATUS_META.new;
  const socials = Object.values(lead.social_links ?? {}).filter(Boolean).length;

  const siteStatus = getWebsiteStatus(lead);
  const siteMeta = WEBSITE_STATUS_META[siteStatus] ?? WEBSITE_STATUS_META.no_website;
  const score = getLeadScore(lead);
  const scoreBadge = getLeadScoreBadge(score);
  const auditIssue = lead.site_audit?.issues?.[0];

  const tgUrl = getTelegramUrl(lead);
  const waUrl = getWhatsAppUrl(lead);
  const digits = phoneDigits(lead.phone);

  const handleCardClick = () => {
    triggerHaptic("light");
    onOpen(lead);
  };

  return (
    <article
      onClick={handleCardClick}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          handleCardClick();
        }
      }}
      role="button"
      tabIndex={0}
      className="group card-interactive relative flex min-w-0 cursor-pointer flex-col p-4 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#52525B]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="inline-flex max-w-[170px] items-center rounded-md border border-[#272A33] bg-[#181A1F] px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
            <span className="truncate">{lead.category}</span>
          </span>
          <span
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#272A33] bg-[#181A1F] px-2 py-0.5 text-[11px] font-semibold text-zinc-200"
            title={`Lead Score: ${score.toFixed(1)} / 5.0 (${scoreBadge.label})`}
          >
            <Flame size={11} className="shrink-0 text-amber-400" />
            <span className="font-mono tabular-nums tracking-tight">{score.toFixed(1)}</span>
          </span>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {lead.demo_id ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
              <Layers size={11} /> демо
            </span>
          ) : null}
          <span className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-[11px] font-medium ${status.badge}`}>
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${status.dot}`} />
            {status.label}
          </span>
        </div>
      </div>

      <h3 className="mt-2.5 line-clamp-2 text-[14px] font-semibold leading-snug text-zinc-100 transition group-hover:text-white">
        {lead.name}
      </h3>

      <div className="mt-2 flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-zinc-400">
        {lead.city ? (
          <span className="inline-flex max-w-[150px] items-center gap-1 rounded-md border border-[#272A33] bg-[#16181D] px-2.5 py-0.5 text-[11px] text-zinc-300">
            <MapPin size={11} className="shrink-0 text-zinc-500" />
            <span className="truncate">{lead.city}</span>
          </span>
        ) : null}
        <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#272A33] bg-[#16181D] px-2.5 py-0.5 text-[11px]">
          <Star size={11} className="shrink-0 fill-amber-400 text-amber-400" />
          <span className="font-mono font-semibold tracking-tight text-zinc-100 tabular-nums">
            {lead.rating ? lead.rating.toFixed(1) : "—"}
          </span>
          <span className="font-mono tracking-tight text-zinc-500 tabular-nums">({lead.reviews_count})</span>
        </span>
        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-[11px] font-medium ${siteMeta.badge}`}
          title={siteMeta.description}
        >
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${siteMeta.dot}`} />
          {siteMeta.label}
        </span>
      </div>

      <p className="mt-2 line-clamp-1 text-xs text-zinc-500">{lead.address || "Адрес не указан"}</p>

      {auditIssue && (
        <p className="mt-1.5 line-clamp-1 rounded-md border border-amber-500/20 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-300">
          {auditIssue}
        </p>
      )}

      {/* Быстрые контакты и мессенджеры */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.05] pt-2.5">
        <div className="flex min-w-0 items-center gap-1">
          {digits ? (
            <a
              href={`tel:${digits}`}
              onClick={(event) => {
                event.stopPropagation();
                triggerHaptic("light");
              }}
              className="inline-flex h-8 max-w-full items-center gap-1.5 rounded-lg border border-[#272A33] bg-[#181A1F] px-2.5 text-[11px] font-medium text-zinc-300 transition hover:border-[#3A3E4A] hover:text-white"
              title="Позвонить"
            >
              <Phone size={12} className="shrink-0 text-zinc-400" />
              <span className="truncate font-mono tabular-nums tracking-tight">{lead.phone}</span>
            </a>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500">
              <Phone size={12} /> Нет тел.
            </span>
          )}
        </div>

        {/* Кнопки прямого перехода в мессенджеры */}
        <div className="flex shrink-0 items-center gap-1.5">
          {waUrl && (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => {
                event.stopPropagation();
                triggerHaptic("light");
              }}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#272A33] bg-[#181A1F] px-2.5 text-[11px] font-medium text-emerald-300 transition hover:border-emerald-500/35 hover:bg-emerald-500/10"
              title="Написать в WhatsApp"
            >
              <MessageCircle size={12} />
              <span>WhatsApp</span>
            </a>
          )}

          {tgUrl && (
            <a
              href={tgUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => {
                event.stopPropagation();
                triggerHaptic("light");
              }}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#272A33] bg-[#181A1F] px-2.5 text-[11px] font-medium text-sky-300 transition hover:border-sky-500/35 hover:bg-sky-500/10"
              title="Написать в Telegram"
            >
              <Send size={12} />
              <span>TG</span>
            </a>
          )}

          {socials && !waUrl && !tgUrl ? (
            <SocialLinks links={lead.social_links} />
          ) : null}
        </div>
      </div>

      <div className="mt-3 flex items-center gap-1.5 border-t border-white/[0.05] pt-2.5">
        <button
          onClick={(event) => {
            event.stopPropagation();
            triggerHaptic("light");
            if (lead.status === "new") onStatus(lead, "database");
            else onOpen(lead);
          }}
          className={`inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition ${
            lead.status === "new"
              ? "border-[#272A33] bg-[#181A1F] text-zinc-300 hover:border-[#3A3E4A] hover:bg-[#20232B] hover:text-white"
              : `${status.badge} hover:brightness-110`
          }`}
        >
          {lead.status === "new" ? <Database size={12} /> : <Check size={12} />}
          <span className="truncate">{lead.status === "new" ? "В базу" : status.label}</span>
        </button>

        <button
          onClick={(event) => {
            event.stopPropagation();
            triggerHaptic("medium");
            onDemo(lead);
          }}
          disabled={generating}
          className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#F4F4F5] px-3 text-xs font-semibold text-[#09090B] transition hover:bg-white disabled:opacity-50"
        >
          {generating ? <Spinner size={12} /> : <Layers size={12} />}
          {generating ? "Сборка..." : lead.demo_id ? "Демо" : "Сделать демо"}
        </button>

        <button
          onClick={(event) => {
            event.stopPropagation();
            onOpen(lead);
          }}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#272A33] bg-[#181A1F] text-zinc-400 transition hover:border-[#3A3E4A] hover:text-white"
          title="Открыть карточку"
          aria-label="Открыть карточку"
        >
          <ChevronRight size={14} />
        </button>
      </div>
    </article>
  );
}
