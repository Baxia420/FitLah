/**
 * Single source of truth for image upload & multimodal payload limits.
 * Shared across client-side file pickers and server-side API validation
 * so limits never drift across layers.
 */

export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export const MAX_IMAGES_PER_MESSAGE = 4;
export const MAX_IMAGE_RAW_BYTES = 4 * 1024 * 1024; // 4 MiB per image
export const MAX_TOTAL_IMAGE_RAW_BYTES = 10 * 1024 * 1024; // 10 MiB combined per message
// Base64 overhead is ceil(n / 3) * 4 + data URI prefix (~40 chars)
export const MAX_IMAGE_BASE64_CHARS = Math.ceil((MAX_IMAGE_RAW_BYTES / 3) * 4) + 128;
export const MAX_TOTAL_BASE64_CHARS = Math.ceil((MAX_TOTAL_IMAGE_RAW_BYTES / 3) * 4) + 512;

export interface ImageAttachmentInput {
  mimeType: string;
  dataUrl: string;
  sizeBytes?: number;
}

export interface ValidatedImageAttachment {
  mimeType: AllowedImageMimeType;
  dataUrl: string;
  estimatedRawBytes: number;
}

export interface ImageValidationResult {
  ok: true;
  images: ValidatedImageAttachment[];
}

export interface ImageValidationError {
  ok: false;
  code:
    | "TOO_MANY_IMAGES"
    | "UNSUPPORTED_MIME"
    | "IMAGE_TOO_LARGE"
    | "TOTAL_PAYLOAD_TOO_LARGE"
    | "INVALID_DATA_URL";
  message: string;
}

const DATA_URL_RE = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;

export function isAllowedImageMime(mime: string): mime is AllowedImageMimeType {
  return (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mime);
}

export function estimateBase64Bytes(base64Body: string): number {
  const padding = base64Body.endsWith("==") ? 2 : base64Body.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((base64Body.length * 3) / 4) - padding);
}

export function validateImageAttachments(
  attachments: ImageAttachmentInput[],
): ImageValidationResult | ImageValidationError {
  if (attachments.length > MAX_IMAGES_PER_MESSAGE) {
    return {
      ok: false,
      code: "TOO_MANY_IMAGES",
      message: `You can attach up to ${MAX_IMAGES_PER_MESSAGE} meal photos per message (received ${attachments.length}).`,
    };
  }

  const validated: ValidatedImageAttachment[] = [];
  let totalRawBytes = 0;
  let totalBase64Chars = 0;

  for (let i = 0; i < attachments.length; i++) {
    const item = attachments[i];
    if (!isAllowedImageMime(item.mimeType)) {
      return {
        ok: false,
        code: "UNSUPPORTED_MIME",
        message: `Photo #${i + 1} has unsupported format "${item.mimeType}". Use JPEG, PNG, or WebP.`,
      };
    }

    if (item.sizeBytes !== undefined && item.sizeBytes > MAX_IMAGE_RAW_BYTES) {
      return {
        ok: false,
        code: "IMAGE_TOO_LARGE",
        message: `Photo #${i + 1} exceeds the ${Math.round(MAX_IMAGE_RAW_BYTES / (1024 * 1024))} MB per-image limit.`,
      };
    }

    if (item.dataUrl.length > MAX_IMAGE_BASE64_CHARS) {
      return {
        ok: false,
        code: "IMAGE_TOO_LARGE",
        message: `Photo #${i + 1} encoded payload exceeds the ${Math.round(MAX_IMAGE_RAW_BYTES / (1024 * 1024))} MB limit.`,
      };
    }

    const match = DATA_URL_RE.exec(item.dataUrl);
    if (!match) {
      return {
        ok: false,
        code: "INVALID_DATA_URL",
        message: `Photo #${i + 1} is not a valid base64 JPEG, PNG, or WebP image.`,
      };
    }

    const [, parsedMime, base64Body] = match;
    if (parsedMime !== item.mimeType) {
      return {
        ok: false,
        code: "UNSUPPORTED_MIME",
        message: `Photo #${i + 1} MIME type does not match its encoded header.`,
      };
    }

    const estimatedRawBytes = estimateBase64Bytes(base64Body);
    if (estimatedRawBytes === 0) {
      return {
        ok: false,
        code: "INVALID_DATA_URL",
        message: `Photo #${i + 1} is empty.`,
      };
    }
    if (estimatedRawBytes > MAX_IMAGE_RAW_BYTES) {
      return {
        ok: false,
        code: "IMAGE_TOO_LARGE",
        message: `Photo #${i + 1} exceeds the ${Math.round(MAX_IMAGE_RAW_BYTES / (1024 * 1024))} MB per-image limit.`,
      };
    }

    totalRawBytes += estimatedRawBytes;
    totalBase64Chars += item.dataUrl.length;

    if (
      totalRawBytes > MAX_TOTAL_IMAGE_RAW_BYTES ||
      totalBase64Chars > MAX_TOTAL_BASE64_CHARS
    ) {
      return {
        ok: false,
        code: "TOTAL_PAYLOAD_TOO_LARGE",
        message: `Combined photos exceed the ${Math.round(MAX_TOTAL_IMAGE_RAW_BYTES / (1024 * 1024))} MB request limit.`,
      };
    }

    validated.push({
      mimeType: item.mimeType,
      dataUrl: item.dataUrl,
      estimatedRawBytes,
    });
  }

  return { ok: true, images: validated };
}
