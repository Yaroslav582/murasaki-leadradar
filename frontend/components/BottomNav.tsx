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
    <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#24262D] bg-[#0B0C0E]/90 px-2 pb-[max(env(safe-area-inset-bottom),8px)] pt-1.5 backdrop-blur-md md:hidden">
      <div className="mx-auto flex max-w-md items-center justify-around">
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
              className={`relative flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 transition-colors ${
                isActive ? "text-white" : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              <div className="relative flex h-5 w-5 items-center justify-center">
                <Icon size={17} strokeWidth={isActive ? 2.1 : 1.75} className={isActive ? "text-white" : "text-zinc-500"} />
              </div>
              <span className={`truncate text-[11px] tracking-tight ${isActive ? "font-semibold text-white" : "font-medium text-zinc-500"}`}>
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
