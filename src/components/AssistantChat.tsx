"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, HelpCircle, MessageSquare, Send } from "lucide-react";
import type { AssistantMessageDto } from "@/server/domain/assistant-service";

interface AssistantChatProps {
  messages: AssistantMessageDto[];
  aiProvider: string;
  aiModelLabel: string;
  onMessageProcessed: () => Promise<void> | void;
}

const QUICK_PROMPTS = [
  "I had nasi lemak with fried chicken for breakfast",
  "Actually it was half rice",
  "How much have I eaten today?",
  "How many calories in roti canai?",
];

function StatusBadge({ status }: { status: string }) {
  if (status === "saved") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
        Saved
      </span>
    );
  }
  if (status === "needs_clarification") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
        <HelpCircle className="h-3 w-3" aria-hidden="true" />
        Clarify
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-800">
        <AlertCircle className="h-3 w-3" aria-hidden="true" />
        Failed (not saved)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
      Answered
    </span>
  );
}

export function AssistantChat({
  messages,
  aiProvider,
  aiModelLabel,
  onMessageProcessed,
}: AssistantChatProps) {
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendText(rawText: string) {
    const trimmed = rawText.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setError(null);

    const clientMessageId =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    try {
      const res = await fetch("/api/assistant/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: trimmed,
          clientMessageId,
        }),
      });

      const data = (await res.json()) as { error?: string };
      if (!res.ok && res.status !== 502) {
        setError(data.error ?? "Failed to send message.");
        return;
      }

      setInput("");
      await onMessageProcessed();
    } catch {
      setError("Network error contacting FitLah Assistant. Manual Log still works.");
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendText(input);
  }

  return (
    <section
      aria-label="FitLah Assistant"
      className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-xs"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-teal-700" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-900">FitLah Assistant</h2>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
            aiProvider === "ilmu"
              ? "bg-teal-50 text-teal-800"
              : "bg-amber-50 text-amber-900"
          }`}
          title="Active AI interpretation mode"
        >
          {aiModelLabel}
        </span>
      </div>

      <div className="max-h-96 min-h-64 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {messages.length === 0 ? (
          <div className="space-y-3 py-4 text-center">
            <p className="text-sm font-medium text-slate-700">
              Tell me what you ate, correct a meal, or ask a question.
            </p>
            <p className="text-xs text-slate-500">
              Questions &amp; future plans are never logged silently. Try a prompt below:
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={sending}
                  onClick={() => void sendText(prompt)}
                  className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 transition hover:border-teal-300 hover:bg-teal-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              data-testid={`chat-msg-${msg.role}`}
              className={`flex flex-col ${
                msg.role === "user" ? "items-end" : "items-start"
              }`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm ${
                  msg.role === "user"
                    ? "bg-teal-700 text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-900"
                }`}
              >
                <p className="whitespace-pre-wrap">{msg.content}</p>
              </div>
              {msg.role === "assistant" && (
                <div className="mt-1 flex items-center gap-2">
                  <StatusBadge status={msg.status} />
                  {msg.status === "failed" && (
                    <span className="text-[10px] text-slate-400">
                      Ref: {msg.correlationId.slice(0, 8)}
                    </span>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {error && (
        <div role="alert" className="mx-4 mb-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {error}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-slate-100 p-3"
      >
        <label htmlFor="assistant-input" className="sr-only">
          Message FitLah Assistant
        </label>
        <input
          id="assistant-input"
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={sending}
          placeholder="e.g. I had chicken rice for lunch"
          className="min-h-11 flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600"
        />
        <button
          type="submit"
          disabled={sending || input.trim().length === 0}
          aria-label="Send message"
          className="flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-teal-700 px-3.5 text-white transition hover:bg-teal-800 disabled:opacity-50"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </section>
  );
}
