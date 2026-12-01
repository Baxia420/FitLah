import { describe, expect, it } from "vitest";
import {
  MAX_IMAGE_BASE64_CHARS,
  MAX_IMAGE_RAW_BYTES,
  MAX_IMAGES_PER_MESSAGE,
  validateImageAttachments,
} from "@/shared/media-limits";

const VALID_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe("shared media-limits validation", () => {
  it("accepts up to 4 valid JPEG/PNG/WebP images", () => {
    const res = validateImageAttachments([
      { mimeType: "image/png", dataUrl: VALID_PNG, sizeBytes: 70 },
      { mimeType: "image/png", dataUrl: VALID_PNG, sizeBytes: 70 },
    ]);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.images).toHaveLength(2);
    }
  });

  it("rejects 5+ image bursts", () => {
    const burst = Array.from({ length: MAX_IMAGES_PER_MESSAGE + 1 }, () => ({
      mimeType: "image/png",
      dataUrl: VALID_PNG,
      sizeBytes: 70,
    }));
    const res = validateImageAttachments(burst);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe("TOO_MANY_IMAGES");
    }
  });

  it("rejects unsupported MIME types and header mismatches", () => {
    const gifRes = validateImageAttachments([
      { mimeType: "image/gif", dataUrl: VALID_PNG, sizeBytes: 70 },
    ]);
    expect(gifRes.ok).toBe(false);
    if (!gifRes.ok) {
      expect(gifRes.code).toBe("UNSUPPORTED_MIME");
    }

    const mismatchRes = validateImageAttachments([
      { mimeType: "image/jpeg", dataUrl: VALID_PNG, sizeBytes: 70 },
    ]);
    expect(mismatchRes.ok).toBe(false);
    if (!mismatchRes.ok) {
      expect(mismatchRes.code).toBe("UNSUPPORTED_MIME");
    }
  });

  it("rejects oversized raw bytes and oversized base64 payloads", () => {
    const oversizedRaw = validateImageAttachments([
      {
        mimeType: "image/png",
        dataUrl: VALID_PNG,
        sizeBytes: MAX_IMAGE_RAW_BYTES + 1,
      },
    ]);
    expect(oversizedRaw.ok).toBe(false);
    if (!oversizedRaw.ok) {
      expect(oversizedRaw.code).toBe("IMAGE_TOO_LARGE");
    }

    const hugeBase64 = `data:image/png;base64,${"A".repeat(MAX_IMAGE_BASE64_CHARS + 100)}`;
    const oversizedBase64 = validateImageAttachments([
      { mimeType: "image/png", dataUrl: hugeBase64 },
    ]);
    expect(oversizedBase64.ok).toBe(false);
    if (!oversizedBase64.ok) {
      expect(oversizedBase64.code).toBe("IMAGE_TOO_LARGE");
    }
  });
});
