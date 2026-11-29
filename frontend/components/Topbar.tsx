"use client";

import { useEffect, useState } from "react";
import { Coins, Cpu, Database, MessageSquare, Plus, Radar, Radio, RefreshCw, Users } from "lucide-react";
import { api } from "@/lib/api";
import { triggerHaptic } from "@/lib/telegram";
import LLMSelectorModal from "./LLMSelectorModal";
import { Spinner } from "./ui";

export default function Topbar({
  onParse,
  onToggleSidebar,
  onRefresh,
  refreshing,
  currentView = "leads",
  onViewChange,
  onOpenBilling,
}: {
  onParse: () => void;
  onToggleSidebar?: () => void;
  onRefresh?: () => void;
  refreshing?: boolean;
  currentView?: "leads" | "telegram" | "accounts" | "inbox";
  onViewChange?: (view: "leads" | "telegram" | "accounts" | "inbox") => void;
  onOpenBilling?: () => void;
}) {
  const [showLLMModal, setShowLLMModal] = useState(false);
  const [activeModel, setActiveModel] = useState<string>("gpt-4o");
  const [credits, setCredits] = useState<number>(50);

  useEffect(() => {
    api
      .getLLMConfig()
      .then((cfg) => {
        if (cfg?.model) setActiveModel(cfg.model);
      })
      .catch(() => {});

    api
      .getBalance()
      .then((bal) => {
        if (typeof bal?.credits_balance === "number") setCredits(bal.credits_balance);
      })
      .catch(() => {});
  }, []);

  return (
    <>
      <header className="sticky top-0 z-40 shrink-0 border-b border-white/[0.12] bg-[#0B0C10]/55 backdrop-blur-2xl backdrop-saturate-150 shadow-[inset_0_-1px_0_rgba(255,255,255,0.06)]">
        <div className="flex h-14 items-center justify-between gap-3 px-4 lg:px-8">
          {/* Слева: Название + бренд */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-xl border border-white/[0.14] bg-white/[0.07] text-[#F4F4F5] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
              <Radar size={14} />
            </div>
            <span className="text-sm font-semibold tracking-tight text-[#F4F4F5]">LeadRadar</span>
          </div>

          {/* Десктопная навигация */}
          {onViewChange && (
            <div className="hidden md:flex items-center gap-1 rounded-xl border border-white/[0.1] bg-white/[0.04] p-1 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
              <button
                onClick={() => {
                  triggerHaptic("light");
                  onViewChange("leads");
                }}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition ${
                  currentView === "leads"
                    ? "border border-white/[0.16] bg-white/[0.14] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]"
                    : "border border-transparent text-[#A1A1AA] hover:text-white"
                }`}
              >
                <Database size={13} />
                Лиды
              </button>
              <button
                onClick={() => {
                  triggerHaptic("light");
                  onViewChange("telegram");
                }}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition ${
                  currentView === "telegram"
                    ? "border border-white/[0.16] bg-white/[0.14] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]"
                    : "border border-transparent text-[#A1A1AA] hover:text-white"
                }`}
              >
                <Radio size={13} />
                TG-Радар
              </button>
              <button
                onClick={() => {
                  triggerHaptic("light");
                  onViewChange("accounts");
                }}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition ${
                  currentView === "accounts"
                    ? "border border-white/[0.16] bg-white/[0.14] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]"
                    : "border border-transparent text-[#A1A1AA] hover:text-white"
                }`}
              >
                <Users size={13} />
                Аккаунты
              </button>
              <button
                onClick={() => {
                  triggerHaptic("light");
                  onViewChange("inbox");
                }}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition ${
                  currentView === "inbox"
                    ? "border border-white/[0.16] bg-white/[0.14] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]"
                    : "border border-transparent text-[#A1A1AA] hover:text-white"
                }`}
              >
                <MessageSquare size={13} />
                Диалоги
              </button>
            </div>
          )}

          {/* Справа: кликабельный баланс кредитов + настройки LLM + Собрать */}
          <div className="flex items-center gap-2">
            {/* Кликабельный баланс кредитов */}
            <button
              onClick={() => {
                triggerHaptic("light");
                if (onOpenBilling) onOpenBilling();
              }}
              className="group flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.055] px-2.5 py-1.5 text-xs font-medium text-zinc-200 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] transition hover:border-white/[0.22] hover:bg-white/[0.1]"
              title="Баланс кредитов и пополнение"
            >
              <Coins size={13} className="text-zinc-400 group-hover:text-zinc-200" />
              <span className="font-mono tabular-nums tracking-tight text-xs font-medium text-zinc-200">{credits} cr</span>
            </button>

            {/* Кнопка настроек LLM */}
            <button
              onClick={() => {
                triggerHaptic("light");
                setShowLLMModal(true);
              }}
              className="icon-btn hidden sm:inline-flex"
              title="Выбор AI-модели"
            >
              <Cpu size={14} className="text-zinc-300" />
            </button>

            {/* Десктопные кнопки */}
            {onRefresh && (
              <button
                onClick={() => {
                  triggerHaptic("light");
                  onRefresh();
                }}
                className="icon-btn hidden sm:inline-flex"
                title="Обновить данные"
                aria-label="Обновить"
              >
                {refreshing ? <Spinner size={13} /> : <RefreshCw size={13} />}
              </button>
            )}

            {/* Главная целевая кнопка */}
            <button
              onClick={() => {
                triggerHaptic("medium");
                onParse();
              }}
              className="btn-primary"
            >
              <Plus size={14} />
              <span className="text-xs font-medium sm:inline">Собрать</span>
            </button>
          </div>
        </div>
      </header>

      <LLMSelectorModal
        isOpen={showLLMModal}
        onClose={() => setShowLLMModal(false)}
        onModelChanged={(model) => setActiveModel(model)}
      />
    </>
  );
}
