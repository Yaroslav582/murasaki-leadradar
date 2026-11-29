"use client";

import { Coins, Database, MessageSquare, Radio, SendHorizontal, Users } from "lucide-react";
import { triggerHaptic } from "@/lib/telegram";

export type NavTab = "leads" | "telegram" | "accounts" | "inbox" | "pricing";

export default function BottomNav({
  activeTab,
  onSelectTab,
}: {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}) {
  const tabs = [
    {
      id: "leads" as const,
      label: "Карты",
      icon: Database,
    },
    {
      id: "telegram" as const,
      label: "Радар",
      icon: Radio,
    },
    {
      id: "accounts" as const,
      label: "Аккаунты",
      icon: Users,
    },
    {
      id: "inbox" as const,
      label: "Диалоги",
      icon: MessageSquare,
    },
    {
      id: "pricing" as const,
      label: "Тариф",
      icon: Coins,
    },
  ];

  return (
    <nav className="shrink-0 z-40 w-full max-w-full px-3 pb-[max(env(safe-area-inset-bottom),10px)] pt-1.5 md:hidden">
      <div className="mx-auto grid w-full max-w-md grid-cols-5 items-center gap-0.5 rounded-2xl border border-white/[0.16] bg-[#101219]/55 p-1 backdrop-blur-2xl backdrop-saturate-150 shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_12px_32px_rgba(0,0,0,0.65)]">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          const Icon = tab.icon;

          return (
            <button
              key={tab.id}
              onClick={() => {
                triggerHaptic("light");
                onSelectTab(tab.id);
              }}
              className={`relative flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 transition-all ${
                isActive
                  ? "border border-white/[0.16] bg-white/[0.13] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.26)]"
                  : "border border-transparent text-zinc-500 hover:text-zinc-300"
              }`}
            >
              <div className="relative flex h-5 w-5 items-center justify-center">
                <Icon size={17} strokeWidth={isActive ? 2.1 : 1.75} className={isActive ? "text-white" : "text-zinc-500"} />
              </div>
              <span className={`max-w-full truncate text-[11px] tracking-tight ${isActive ? "font-semibold text-white" : "font-medium text-zinc-500"}`}>
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
