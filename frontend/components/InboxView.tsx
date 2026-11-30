"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  BarChart3,
  Bot,
  CheckCircle2,
  ChevronRight,
  Clock,
  Flame,
  MessageSquare,
  RefreshCw,
  Send,
  Settings,
  Sparkles,
  User,
  X,
  Zap,
} from "lucide-react";
import { api } from "@/lib/api";
import { triggerHaptic } from "@/lib/telegram";
import type { ChatMessage, Dialog, DialogStatus } from "@/lib/types";
import { Spinner } from "./ui";

const STATUS_BADGES: Record<
  DialogStatus,
  { label: string; bg: string; text: string; border: string }
> = {
  new: {
    label: "Новый",
    bg: "bg-[#242731]",
    text: "text-[#9CA3AF]",
    border: "border-white/[0.08]",
  },
  ai_handling: {
    label: "AI-дожим",
    bg: "bg-[#181A1F]",
    text: "text-zinc-200",
    border: "border-[#2C2F37]",
  },
  manual: {
    label: "Вручную",
    bg: "bg-[#181A1F]",
    text: "text-zinc-400",
    border: "border-[#24262D]",
  },
  deal: {
    label: "Сделка",
    bg: "bg-emerald-500/10",
    text: "text-emerald-300",
    border: "border-emerald-500/20",
  },
};

function Switch({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => {
        triggerHaptic("medium");
        onChange(!checked);
      }}
      className={`relative h-4 w-7 shrink-0 rounded-full border transition ${
        checked
          ? "border-[#F4F4F5] bg-[#F4F4F5]"
          : "border-[#2A2D36] bg-[#181A1F]"
      }`}
    >
      <span
        className={`absolute top-0.5 rounded-full shadow transition-all ${
          checked ? "left-[14px] bg-[#09090B]" : "left-0.5 bg-zinc-400"
        }`}
        style={{ height: 10, width: 10 }}
      />
    </button>
  );
}

export default function InboxView({
  showToast,
}: {
  showToast: (msg: string, variant?: "info" | "success" | "error") => void;
}) {
  const [dialogs, setDialogs] = useState<Dialog[]>([]);
  const [activeDialog, setActiveDialog] = useState<Dialog | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [inputText, setInputText] = useState("");
  const [sending, setSending] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showAbModal, setShowAbModal] = useState(false);
  const [aiSettings, setAiSettings] = useState({
    demo_delay_min: 45,
    demo_delay_max: 180,
    tone: "friendly" as "friendly" | "expert" | "short",
    stop_words: [] as string[],
    portfolio_url: "",
    typing_enabled: true,
  });
  const [stopWordsInput, setStopWordsInput] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);
  const [abStyles, setAbStyles] = useState<
    Array<{
      style: string;
      demos: number;
      opened: number;
      views: number;
      replies: number;
      deals: number;
      open_rate: number;
      reply_rate: number;
    }>
  >([]);
  const [abLoading, setAbLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const openAiSettings = async () => {
    setShowSettingsModal(true);
    try {
      const s = await api.getAiSettings();
      setAiSettings(s);
      setStopWordsInput((s.stop_words || []).join(", "));
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Не удалось загрузить настройки ИИ", "error");
    }
  };

  const saveAiSettings = async () => {
    setSavingSettings(true);
    try {
      const stopWords = stopWordsInput
        .split(",")
        .map((w) => w.trim().toLowerCase())
        .filter(Boolean);
      const updated = await api.updateAiSettings({
        ...aiSettings,
        stop_words: stopWords,
      });
      setAiSettings(updated);
      setShowSettingsModal(false);
      showToast("Настройки ИИ сохранены", "success");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Ошибка сохранения", "error");
    } finally {
      setSavingSettings(false);
    }
  };

  const openAbStats = async () => {
    setShowAbModal(true);
    setAbLoading(true);
    try {
      const res = await api.getAbStats();
      setAbStyles(res.styles || []);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Ошибка загрузки A/B статистики", "error");
    } finally {
      setAbLoading(false);
    }
  };

  const loadDialogs = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await api.listDialogs();
      setDialogs(data);
      if (data.length > 0 && !activeDialog) {
        // Select first dialog by default on desktop
        if (typeof window !== "undefined" && window.innerWidth >= 768) {
          setActiveDialog(data[0]);
        }
      }
    } catch (e) {
      if (!silent) showToast(e instanceof Error ? e.message : "Ошибка загрузки диалогов", "error");
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const loadMessages = async (dialogId: string) => {
    setMessagesLoading(true);
    try {
      const msgs = await api.getDialogMessages(dialogId);
      setMessages(msgs);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Ошибка загрузки сообщений", "error");
    } finally {
      setMessagesLoading(false);
    }
  };

  const handleToggleAiAutoReply = async (val: boolean) => {
    if (!activeDialog) return;
    try {
      await api.updateDialog(activeDialog.id, { ai_auto_reply_enabled: val });
      setActiveDialog((prev) => (prev ? { ...prev, ai_auto_reply_enabled: val } : prev));
      setDialogs((prev) =>
        prev.map((d) => (d.id === activeDialog.id ? { ...d, ai_auto_reply_enabled: val } : d))
      );
      showToast(
        val
          ? "AI-автоответчик включен для этого диалога"
          : "AI-автоответчик отключен (ручной ответ)",
        "info"
      );
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Ошибка обновления", "error");
    }
  };

  const handleSyncHistory = async () => {
    if (!activeDialog || syncing) return;
    setSyncing(true);
    triggerHaptic("light");
    try {
      const res = await api.syncDialog(activeDialog.id);
      showToast(`Синхронизировано сообщений: ${res.synced_count}`, "success");
      void loadMessages(activeDialog.id);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Ошибка синхронизации", "error");
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    void loadDialogs();
    // Real-time polling every 6 seconds
    const interval = setInterval(() => {
      void loadDialogs(true);
      if (activeDialog) {
        api.getDialogMessages(activeDialog.id).then(setMessages).catch(() => {});
      }
    }, 6000);
    return () => clearInterval(interval);
  }, [activeDialog?.id]);

  useEffect(() => {
    if (activeDialog) {
      void loadMessages(activeDialog.id);
    } else {
      setMessages([]);
    }
  }, [activeDialog?.id]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSendMessage = async () => {
    if (!activeDialog || !inputText.trim() || sending) return;
    setSending(true);
    triggerHaptic("medium");
    try {
      const msg = await api.sendMessage(activeDialog.id, inputText.trim());
      setMessages((prev) => [...prev, msg]);
      setInputText("");
      // Update last message in dialogs list
      setDialogs((prev) =>
        prev.map((d) =>
          d.id === activeDialog.id
            ? { ...d, last_message_preview: msg.text, last_message_at: msg.created_at }
            : d
        )
      );
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Не удалось отправить сообщение", "error");
    } finally {
      setSending(false);
    }
  };

  const handleAiAutoReply = async () => {
    if (!activeDialog || aiGenerating) return;
    setAiGenerating(true);
    triggerHaptic("medium");
    try {
      const res = await api.triggerAiReply(activeDialog.id);
      showToast(
        res.is_deal
          ? "Клиент готов к сделке! Статус изменён, пуш отправлен в бота."
          : "AI-ответ сгенерирован и отправлен!",
        "success"
      );
      void loadMessages(activeDialog.id);
      void loadDialogs(true);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Ошибка AI генерации", "error");
    } finally {
      setAiGenerating(false);
    }
  };

  const handleStatusChange = async (newStatus: DialogStatus) => {
    if (!activeDialog) return;
    try {
      await api.updateDialogStatus(activeDialog.id, newStatus);
      setActiveDialog((prev) => (prev ? { ...prev, status: newStatus } : prev));
      setDialogs((prev) =>
        prev.map((d) => (d.id === activeDialog.id ? { ...d, status: newStatus } : d))
      );
      showToast(`Статус диалога: ${STATUS_BADGES[newStatus].label}`, "success");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Ошибка", "error");
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">Единый Inbox</h1>
          <span className="font-mono text-xs text-[#9CA3AF] tabular-nums tracking-tight rounded-md bg-[#242731] border border-white/[0.06] px-2 py-0.5">
            {dialogs.length} диалогов
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={openAbStats}
            className="btn-ghost !px-2.5 !py-1.5 text-xs text-[#9CA3AF] hover:text-[#F3F4F6]"
          >
            <BarChart3 size={13} />
            A/B стили
          </button>
          <button
            onClick={openAiSettings}
            className="btn-ghost !px-2.5 !py-1.5 text-xs text-[#9CA3AF] hover:text-[#F3F4F6]"
          >
            <Settings size={13} />
            Настройки ИИ
          </button>
          <button
            onClick={() => loadDialogs()}
            className="btn-ghost !px-3 !py-1.5 text-xs text-[#9CA3AF] hover:text-[#F3F4F6]"
          >
            <RefreshCw size={13} />
            Обновить
          </button>
        </div>
      </div>

      {/* Main Split Layout: Dialogs List + Chat View */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 h-[calc(100vh-210px)] min-h-[500px]">
        {/* Left Side: Dialogs List */}
        <div
          className={`card flex flex-col overflow-hidden md:col-span-5 lg:col-span-4 ${
            activeDialog ? "hidden md:flex" : "flex"
          }`}
        >
          <div className="p-3 border-b border-white/[0.07] flex items-center justify-between bg-[#1A1C23]">
            <span className="text-xs font-medium text-[#9CA3AF]">
              Диалоги (<span className="font-mono tabular-nums tracking-tight">{dialogs.length}</span>)
            </span>
            <span className="text-[11px] text-[#6B7280] font-mono tabular-nums tracking-tight">auto 6s</span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-white/[0.04]">
            {loading ? (
              <div className="p-4 text-center text-xs text-[#6B7280]">Загрузка диалогов...</div>
            ) : dialogs.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#6B7280] space-y-2">
                <MessageSquare size={22} className="mx-auto text-[#6B7280]" />
                <p>Пока нет входящих диалогов.</p>
                <p className="text-[11px] text-[#6B7280]">
                  Запустите касание по лидам или дождитесь откликов.
                </p>
              </div>
            ) : (
              dialogs.map((d) => {
                const isActive = activeDialog?.id === d.id;
                const statusMeta = STATUS_BADGES[d.status] || STATUS_BADGES.new;

                return (
                  <button
                    key={d.id}
                    onClick={() => {
                      triggerHaptic("light");
                      setActiveDialog(d);
                    }}
                    className={`w-full text-left p-3 transition flex items-start gap-2.5 hover:bg-[#181A1F] ${
                      isActive ? "bg-[#181A1F] border-l-2 border-white" : ""
                    }`}
                  >
                    {/* Avatar */}
                    <div className="relative h-9 w-9 shrink-0 rounded-full bg-[#1C1F26] border border-[#2A2D36] flex items-center justify-center text-zinc-200 font-semibold text-xs">
                      {d.peer_name ? d.peer_name.slice(0, 2).toUpperCase() : "TG"}
                      {d.unread_count > 0 && (
                        <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] px-1 items-center justify-center rounded-full bg-[#F4F4F5] text-[10px] font-mono font-bold text-[#09090B] tabular-nums tracking-tight">
                          {d.unread_count}
                        </span>
                      )}
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <p className="text-xs font-semibold text-zinc-100 truncate">
                          {d.peer_name || d.peer_username || `ID ${d.peer_id}`}
                        </p>
                        <span className="text-[11px] text-zinc-500 font-mono tabular-nums tracking-tight shrink-0">
                          {d.last_message_at
                            ? new Date(d.last_message_at).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : ""}
                        </span>
                      </div>

                      <p className="mt-0.5 text-xs text-zinc-400 line-clamp-1">
                        {d.last_message_preview || "Нет сообщений"}
                      </p>

                      <div className="mt-1.5 flex items-center justify-between">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-medium border ${statusMeta.bg} ${statusMeta.text} ${statusMeta.border}`}
                        >
                          {statusMeta.label}
                        </span>
                        {d.account_id && (
                          <span className="text-[11px] text-zinc-500 font-mono tabular-nums">
                            TG
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Side: Active Chat View */}
        <div
          className={`card flex flex-col overflow-hidden md:col-span-7 lg:col-span-8 ${
            !activeDialog ? "hidden md:flex" : "flex"
          }`}
        >
          {activeDialog ? (
            <>
              {/* Chat Header */}
              <div className="p-3 border-b border-white/[0.07] flex items-center justify-between bg-[#1A1C23]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    onClick={() => setActiveDialog(null)}
                    className="icon-btn !h-7 !w-7 md:hidden shrink-0"
                    title="Назад к списку"
                  >
                    <ArrowLeft size={14} />
                  </button>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-semibold text-[#F3F4F6] truncate">
                        {activeDialog.peer_name || activeDialog.peer_username || activeDialog.peer_id}
                      </h2>
                      {activeDialog.peer_username && (
                        <span className="text-xs text-zinc-400 font-medium hidden sm:inline">
                          @{activeDialog.peer_username}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-500 truncate font-mono tabular-nums">
                      {activeDialog.account_phone ? `От лица: ${activeDialog.account_phone}` : "Telegram пул"} · {activeDialog.status}
                    </p>
                  </div>
                </div>

                {/* Status Switcher & AI Button & AI Auto-Reply Switch */}
                <div className="flex items-center gap-2">
                  {/* AI Auto-Reply Toggle Switch */}
                  <label className="flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#181A1F] px-2 py-1 cursor-pointer">
                    <Switch
                      checked={activeDialog.ai_auto_reply_enabled ?? true}
                      onChange={handleToggleAiAutoReply}
                    />
                    <span className="text-[11px] font-medium text-[#F3F4F6] hidden sm:inline">
                      AI-автоответчик
                    </span>
                  </label>

                  {/* Sync messages button */}
                  <button
                    onClick={handleSyncHistory}
                    disabled={syncing}
                    className="btn-ghost !h-7.5 !w-7.5 !p-0 text-xs text-[#9CA3AF] hover:text-[#F3F4F6]"
                    title="Синхронизировать историю с Telegram"
                  >
                    <RefreshCw size={13} className={syncing ? "animate-spin" : ""} />
                  </button>

                  <button
                    onClick={handleAiAutoReply}
                    disabled={aiGenerating}
                    className="btn-primary !px-2.5 !py-1 text-xs"
                    title="Сгенерировать AI-ответ от лица менеджера"
                  >
                    {aiGenerating ? <Spinner size={13} /> : <Sparkles size={13} />}
                    <span className="hidden sm:inline">AI-дожим</span>
                  </button>

                  <select
                    value={activeDialog.status}
                    onChange={(e) => handleStatusChange(e.target.value as DialogStatus)}
                    className="h-7.5 rounded-lg border border-white/[0.08] bg-[#181A1F] px-2 text-xs font-medium text-[#F3F4F6] outline-none"
                  >
                    <option value="new">Новый</option>
                    <option value="ai_handling">AI-дожим</option>
                    <option value="manual">Вручную</option>
                    <option value="deal">Сделка</option>
                  </select>
                </div>
              </div>

              {/* Chat Messages Body */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#111216]">
                {messagesLoading && messages.length === 0 ? (
                  <div className="flex h-full items-center justify-center">
                    <Spinner size={24} />
                  </div>
                ) : messages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center p-6 text-[#6B7280] space-y-2">
                    <MessageSquare size={28} className="text-[#6B7280]" />
                    <p className="text-xs">В этом диалоге ещё нет сообщений.</p>
                    <button
                      onClick={handleSyncHistory}
                      disabled={syncing}
                      className="btn-ghost !px-3 !py-1 text-xs text-[#9CA3AF]"
                    >
                      <RefreshCw size={12} className={syncing ? "animate-spin" : ""} />
                      Загрузить историю из Telegram
                    </button>
                  </div>
                ) : (
                  messages.map((m) => {
                    const isOut = m.direction === "out";

                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${isOut ? "items-end" : "items-start"}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-xl px-3.5 py-2 text-xs leading-relaxed ${
                            isOut
                              ? "bg-[#23262F] border border-[#343846] text-zinc-100 rounded-br-none"
                              : "bg-[#15171C] border border-[#24262D] text-zinc-100 rounded-bl-none"
                          }`}
                        >
                          {m.text}

                          <div
                            className={`mt-1 flex items-center gap-1.5 text-[11px] font-mono tabular-nums ${
                              isOut ? "text-zinc-400 justify-end" : "text-zinc-500"
                            }`}
                          >
                            {m.is_ai_generated && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-white/10 px-1.5 py-0.5 font-sans font-semibold text-[11px] text-zinc-200">
                                <Sparkles size={10} /> AI
                              </span>
                            )}
                            <span>
                              {new Date(m.created_at).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Chat Input Footer */}
              <div className="p-3 border-t border-[#24262D] bg-[#111215] flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[11px] text-zinc-500">
                  <span>
                    Отправка от лица:{" "}
                    <span className="font-mono text-zinc-200 font-semibold">
                      {activeDialog.account_phone || "Telegram аккаунт"}
                    </span>
                  </span>
                  <span className="sm:hidden flex items-center gap-1">
                    <Switch
                      checked={activeDialog.ai_auto_reply_enabled ?? true}
                      onChange={handleToggleAiAutoReply}
                    />
                    <span>AI-ответ</span>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder={`Напишите ответ от лица ${activeDialog.account_phone || "аккаунта"}...`}
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void handleSendMessage();
                      }
                    }}
                    className="input !h-9 text-xs flex-1"
                  />

                  <button
                    onClick={handleSendMessage}
                    disabled={sending || !inputText.trim()}
                    className="btn-primary !h-9 !w-9 !p-0 shrink-0"
                    title="Отправить сообщение"
                  >
                    {sending ? <Spinner size={14} /> : <Send size={14} />}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex h-full flex-col items-center justify-center p-8 text-center text-zinc-500 space-y-2.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#181A1F] text-zinc-300 border border-[#24262D]">
                <MessageSquare size={22} />
              </div>
              <h3 className="text-sm font-semibold text-[#F3F4F6]">Выберите диалог</h3>
              <p className="max-w-xs text-xs text-[#9CA3AF]">
                Выберите диалог из списка слева, чтобы просмотреть переписку и включить AI-дожим.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* AI Settings Modal */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="glass-panel w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Settings size={16} className="text-zinc-300" />
                <h2 className="text-sm font-semibold text-zinc-100">Настройки ИИ-менеджера</h2>
              </div>
              <button
                onClick={() => setShowSettingsModal(false)}
                className="icon-btn !h-7 !w-7"
              >
                <X size={14} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label block mb-1">Мин. задержка демо (сек)</label>
                  <input
                    type="number"
                    min={5}
                    max={900}
                    value={aiSettings.demo_delay_min}
                    onChange={(e) =>
                      setAiSettings((s) => ({ ...s, demo_delay_min: Number(e.target.value) || 5 }))
                    }
                    className="input"
                  />
                </div>
                <div>
                  <label className="label block mb-1">Макс. задержка демо (сек)</label>
                  <input
                    type="number"
                    min={5}
                    max={1800}
                    value={aiSettings.demo_delay_max}
                    onChange={(e) =>
                      setAiSettings((s) => ({ ...s, demo_delay_max: Number(e.target.value) || 60 }))
                    }
                    className="input"
                  />
                </div>
              </div>

              <div>
                <label className="label block mb-1">Тон общения</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: "friendly", label: "Дружелюбный" },
                    { id: "expert", label: "Экспертный" },
                    { id: "short", label: "Короткий" },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setAiSettings((s) => ({
                          ...s,
                          tone: opt.id as "friendly" | "expert" | "short",
                        }))
                      }
                      className={`chip justify-center py-1.5 ${
                        aiSettings.tone === opt.id ? "chip-active" : ""
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="label block mb-1">Ссылка на портфолио</label>
                <input
                  type="text"
                  value={aiSettings.portfolio_url}
                  onChange={(e) => setAiSettings((s) => ({ ...s, portfolio_url: e.target.value }))}
                  placeholder="https://t.me/..."
                  className="input"
                />
              </div>

              <div>
                <label className="label block mb-1">Стоп-слова (через запятую)</label>
                <input
                  type="text"
                  value={stopWordsInput}
                  onChange={(e) => setStopWordsInput(e.target.value)}
                  placeholder="спам, жалоба, не пишите"
                  className="input"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-zinc-300">Эффект «печатает...» перед отправкой</span>
                <Switch
                  checked={aiSettings.typing_enabled}
                  onChange={(val) => setAiSettings((s) => ({ ...s, typing_enabled: val }))}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowSettingsModal(false)}
                className="btn-ghost"
              >
                Отмена
              </button>
              <button
                onClick={saveAiSettings}
                disabled={savingSettings}
                className="btn-primary"
              >
                {savingSettings ? <Spinner size={13} /> : "Сохранить"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* A/B Styles Analytics Modal */}
      {showAbModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="glass-panel w-full max-w-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 size={16} className="text-zinc-300" />
                <h2 className="text-sm font-semibold text-zinc-100">A/B статистика стилей демо</h2>
              </div>
              <button
                onClick={() => setShowAbModal(false)}
                className="icon-btn !h-7 !w-7"
              >
                <X size={14} />
              </button>
            </div>

            {abLoading ? (
              <div className="py-8 flex justify-center">
                <Spinner size={18} />
              </div>
            ) : abStyles.length === 0 ? (
              <p className="text-xs text-zinc-400 py-6 text-center">Пока недостаточно данных по демо.</p>
            ) : (
              <div className="max-h-80 overflow-y-auto divide-y divide-white/[0.06] text-xs">
                {abStyles.map((item) => (
                  <div key={item.style} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium text-zinc-200 truncate">{item.style}</div>
                      <div className="text-[11px] text-zinc-400 font-mono tabular-nums">
                        Демо: {item.demos} · Просмотров: {item.views}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                      <span className="pill-metric">Open {item.open_rate}%</span>
                      <span className="pill-metric">Reply {item.reply_rate}%</span>
                      {item.deals > 0 && (
                        <span className="pill-metric text-emerald-300 border-emerald-500/20">
                          Deal {item.deals}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
