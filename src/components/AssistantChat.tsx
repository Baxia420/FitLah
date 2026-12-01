"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  HelpCircle,
  MessageSquare,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import type { DailyAiUsageSummary } from "@/server/domain/ai-usage-service";
import type { AssistantMessageDto } from "@/server/domain/assistant-service";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGES_PER_MESSAGE,
  validateImageAttachments,
  type ImageAttachmentInput,
} from "@/shared/media-limits";

interface AssistantChatProps {
  messages: AssistantMessageDto[];
  aiProvider: string;
  aiModelLabel: string;
  usage: DailyAiUsageSummary | null;
  onMessageProcessed: () => Promise<void> | void;
}

interface PendingPhoto extends ImageAttachmentInput {
  id: string;
  name: string;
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

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Could not read image file."));
      }
    };
    reader.onerror = () => reject(new Error("Failed to read image file."));
    reader.readAsDataURL(file);
  });
}

export function AssistantChat({
  messages,
  aiProvider,
  aiModelLabel,
  usage,
  onMessageProcessed,
}: AssistantChatProps) {
  const [input, setInput] = useState("");
  const [photos, setPhotos] = useState<PendingPhoto[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;

    setError(null);
    if (photos.length + files.length > MAX_IMAGES_PER_MESSAGE) {
      setError(`You can attach up to ${MAX_IMAGES_PER_MESSAGE} meal photos per message.`);
      return;
    }

    try {
      const nextPhotos: PendingPhoto[] = [];
      for (const file of files) {
        const dataUrl = await readFileAsDataUrl(file);
        nextPhotos.push({
          id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          mimeType: file.type,
          dataUrl,
          sizeBytes: file.size,
        });
      }

      const combined = [...photos, ...nextPhotos];
      const validation = validateImageAttachments(combined);
      if (!validation.ok) {
        setError(validation.message);
        return;
      }

      setPhotos(combined);
    } catch {
      setError("Could not read one of the selected photos. Please try JPEG, PNG, or WebP.");
    }
  }

  function removePhoto(id: string) {
    setPhotos((prev) => prev.filter((p) => p.id !== id));
    setError(null);
  }

  async function sendPayload(rawText: string, attachedPhotos: PendingPhoto[]) {
    const trimmed = rawText.trim();
    if ((!trimmed && attachedPhotos.length === 0) || sending) return;

    if (attachedPhotos.length > 0) {
      const validation = validateImageAttachments(attachedPhotos);
      if (!validation.ok) {
        setError(validation.message);
        return;
      }
    }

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
          images: attachedPhotos.map(({ mimeType, dataUrl, sizeBytes }) => ({
            mimeType,
            dataUrl,
            sizeBytes,
          })),
          clientMessageId,
        }),
      });

      const data = (await res.json()) as { error?: string };
      if (!res.ok && res.status !== 502 && res.status !== 429) {
        setError(data.error ?? "Failed to send message.");
        return;
      }

      setInput("");
      setPhotos([]);
      await onMessageProcessed();
    } catch {
      setError("Network error contacting FitLah Assistant. Manual Log still works.");
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendPayload(input, photos);
  }

  const hasSavedAction = messages.some((m) => m.role === "assistant" && m.status === "saved");

  return (
    <section
      aria-label="FitLah Assistant"
      className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-teal-700" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-900">FitLah Assistant</h2>
        </div>
        <div className="flex items-center gap-1.5">
          {usage && (
            <span
              data-testid="ai-usage-pill"
              className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600"
              title={`Daily AI budget: ${usage.requestsUsed}/${usage.requestLimit} requests, ${usage.tokensUsed}/${usage.tokenLimit} tokens`}
            >
              {usage.requestsUsed}/{usage.requestLimit} AI calls
            </span>
          )}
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
      </div>

      <div className="max-h-96 min-h-64 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {messages.length === 0 ? (
          <div className="space-y-3 py-4 text-center">
            <p className="text-sm font-medium text-slate-700">
              Snap a meal photo, tell me what you ate, or ask a question.
            </p>
            <p className="text-xs text-slate-500">
              Up to {MAX_IMAGES_PER_MESSAGE} photos (JPEG/PNG/WebP, 4 MB each). Follow-up notes within 5 min merge automatically.
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={sending}
                  onClick={() => void sendPayload(prompt, [])}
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
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <StatusBadge status={msg.status} />
                  {typeof msg.metadata?.modelId === "string" && (
                    <span className="text-[10px] text-slate-400">
                      {msg.metadata.modelId}
                    </span>
                  )}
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

      {photos.length > 0 && (
        <div
          aria-label="Attached meal photos"
          className="flex flex-wrap gap-2 border-t border-slate-100 bg-slate-50/70 px-3 py-2"
        >
          {photos.map((photo) => (
            <div
              key={photo.id}
              className="relative h-14 w-14 overflow-hidden rounded-xl border border-slate-200 bg-white"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.dataUrl}
                alt={photo.name}
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                aria-label={`Remove ${photo.name}`}
                onClick={() => removePhoto(photo.id)}
                className="absolute top-0.5 right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900/75 text-white"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}

      {error && (
        <div role="alert" className="mx-3 mb-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {error}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-slate-100 p-3"
      >
        <input
          ref={fileInputRef}
          id="meal-photo-input"
          type="file"
          accept={ALLOWED_IMAGE_MIME_TYPES.join(",")}
          multiple
          onChange={(e) => void handleFileSelect(e)}
          className="hidden"
          aria-label="Upload meal photos"
        />
        <button
          type="button"
          disabled={sending || photos.length >= MAX_IMAGES_PER_MESSAGE}
          onClick={() => fileInputRef.current?.click()}
          aria-label="Attach meal photo"
          title={`Attach meal photo (max ${MAX_IMAGES_PER_MESSAGE})`}
          className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
        >
          <Camera className="h-4 w-4" aria-hidden="true" />
        </button>

        {hasSavedAction && (
          <button
            type="button"
            disabled={sending}
            onClick={() => void sendPayload("undo", [])}
            aria-label="Undo last meal action"
            title="Undo last meal action"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        <label htmlFor="assistant-input" className="sr-only">
          Message FitLah Assistant
        </label>
        <input
          id="assistant-input"
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={sending}
          placeholder={
            photos.length > 0
              ? "Optional caption (e.g. half rice)..."
              : "e.g. I had chicken rice for lunch"
          }
          className="min-h-11 flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600"
        />
        <button
          type="submit"
          disabled={sending || (input.trim().length === 0 && photos.length === 0)}
          aria-label="Send message"
          className="flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-teal-700 px-3.5 text-white transition hover:bg-teal-800 disabled:opacity-50"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </section>
  );
}
