"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Camera, Send, X } from "lucide-react";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGES_PER_MESSAGE,
  validateImageAttachments,
  type ImageAttachmentInput,
} from "@/shared/media-limits";
import type { FoodEstimate } from "@/shared/estimate";

export interface EstimateChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  kind?: "estimate" | "chat" | "clarify";
  estimate?: FoodEstimate | null;
  failed?: boolean;
}

interface EstimateResponse {
  kind: "estimate" | "chat" | "clarify";
  replyText: string;
  estimate: FoodEstimate | null;
  modelUsed: string;
  provider: string;
  correlationId: string;
}

interface PendingPhoto extends ImageAttachmentInput {
  id: string;
  name: string;
}

interface EstimatorChatProps {
  initialMessages?: EstimateChatMessage[];
  onEstimateReady?: (estimate: FoodEstimate) => void;
  currentEstimate?: FoodEstimate | null;
  aiProvider: string;
  aiModelLabel: string;
}

const QUICK_PROMPTS = [
  "nasi lemak with fried chicken",
  "2 chapati with dhal",
  "How many calories in chicken briyani?",
  "char kuey teow",
];

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read image file."));
    };
    reader.onerror = () => reject(new Error("Failed to read image file."));
    reader.readAsDataURL(file);
  });
}

export function EstimatorChat({
  initialMessages = [],
  onEstimateReady,
  currentEstimate,
  aiProvider,
  aiModelLabel,
}: EstimatorChatProps) {
  const [messages, setMessages] = useState<EstimateChatMessage[]>(initialMessages);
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

    const userMsgId = `u-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const displayText = trimmed
      ? attachedPhotos.length > 0
        ? `[${attachedPhotos.length} photo${attachedPhotos.length > 1 ? "s" : ""}] ${trimmed}`
        : trimmed
      : `[Uploaded ${attachedPhotos.length} meal photo${attachedPhotos.length > 1 ? "s" : ""}]`;

    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: "user", content: displayText },
    ]);
    setInput("");
    setPhotos([]);

    try {
      const res = await fetch("/api/estimate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: trimmed,
          images: attachedPhotos.map(({ mimeType, dataUrl, sizeBytes }) => ({
            mimeType,
            dataUrl,
            sizeBytes,
          })),
          currentEstimate: currentEstimate ?? undefined,
        }),
      });

      const data = (await res.json()) as EstimateResponse & { error?: string };
      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            role: "assistant",
            content:
              data.error ??
              "The estimator is temporarily unavailable. Nothing was saved — please retry.",
            failed: true,
          },
        ]);
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          role: "assistant",
          content: data.replyText,
          kind: data.kind,
          estimate: data.estimate,
        },
      ]);

      if (data.estimate && onEstimateReady) {
        onEstimateReady(data.estimate);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          role: "assistant",
          content: "Network error contacting the estimator. Nothing was saved — please retry.",
          failed: true,
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendPayload(input, photos);
  }

  return (
    <section
      aria-label="Food Estimator"
      className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-900">Food Estimator</h2>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
            aiProvider === "ilmu"
              ? "bg-teal-50 text-teal-800"
              : "bg-amber-50 text-amber-900"
          }`}
          title="Active AI estimation mode"
        >
          {aiModelLabel}
        </span>
      </div>

      <div
        className="max-h-80 min-h-56 space-y-3 overflow-y-auto p-4"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <div className="space-y-3 py-4 text-center">
            <p className="text-sm font-medium text-slate-700">
              Snap a meal photo, type a dish name, or ask a question.
            </p>
            <p className="text-xs text-slate-500">
              Up to {MAX_IMAGES_PER_MESSAGE} photos (JPEG/PNG/WebP, 4 MB each). Nothing is
              saved or tracked.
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
              className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm ${
                  msg.role === "user"
                    ? "bg-teal-700 text-white"
                    : msg.failed
                      ? "border border-rose-200 bg-rose-50 text-rose-800"
                      : "border border-slate-200 bg-slate-50 text-slate-900"
                }`}
              >
                <p className="whitespace-pre-wrap">{msg.content}</p>
                {msg.estimate && (
                  <div className="mt-2 border-t border-slate-200 pt-2 text-xs">
                    <p className="font-medium text-slate-700">
                      {msg.estimate.calories} kcal · {msg.estimate.proteinG}g protein ·{" "}
                      {msg.estimate.carbsG}g carbs · {msg.estimate.fatG}g fat ·{" "}
                      {msg.estimate.fibreG}g fibre
                    </p>
                    {msg.estimate.uncertaintyNote && (
                      <p className="mt-1 text-slate-500">{msg.estimate.uncertaintyNote}</p>
                    )}
                  </div>
                )}
              </div>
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
        <div
          role="alert"
          className="mx-3 mb-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
        >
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

        <label htmlFor="estimator-input" className="sr-only">
          Describe a meal
        </label>
        <input
          id="estimator-input"
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={sending}
          placeholder={
            photos.length > 0
              ? "Optional caption (e.g. half rice)..."
              : "e.g. nasi lemak with fried chicken"
          }
          className="min-h-11 flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600"
        />
        <button
          type="submit"
          disabled={sending || (input.trim().length === 0 && photos.length === 0)}
          aria-label="Send message"
          className="flex min-h-11 items-center justify-center rounded-xl bg-teal-700 px-3.5 text-white transition hover:bg-teal-800 disabled:opacity-50"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </section>
  );
}
