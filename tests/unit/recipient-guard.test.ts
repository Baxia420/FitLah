import { describe, expect, it } from "vitest";
import {
  evaluateRecipientGuard,
  hasAmbiguousDatePhrase,
  isNonRecipientPhrase,
} from "@/server/domain/recipient-guard";

describe("recipient-guard", () => {
  it("never treats meal slots, foods, dates, or self-pronouns as recipient names", () => {
    const safePhrases = [
      "I had nasi lemak for breakfast",
      "Had chicken rice for lunch",
      "Logged mee goreng for dinner",
      "500 kcal for nasi",
      "Log roti canai for yesterday",
      "I had kopi o kosong for today",
      "Log teh tarik for me",
      "Had oats for myself",
    ];

    for (const phrase of safePhrases) {
      const result = evaluateRecipientGuard(phrase);
      expect(result.isSelf, `Expected "${phrase}" to resolve to self`).toBe(true);
      expect(result.ambiguousRecipient).toBeNull();
    }

    expect(isNonRecipientPhrase("breakfast")).toBe(true);
    expect(isNonRecipientPhrase("nasi")).toBe(true);
    expect(isNonRecipientPhrase("yesterday")).toBe(true);
  });

  it("blocks unverified third-party recipients and shared meal mentions", () => {
    const thirdPartyPhrases = [
      "Log nasi lemak for Sarah",
      "Had chicken rice for my partner",
      "Log roti canai for Aina and me",
      "Nasi lemak shared with Ali",
    ];

    for (const phrase of thirdPartyPhrases) {
      const result = evaluateRecipientGuard(phrase);
      expect(result.isSelf, `Expected "${phrase}" to require clarification`).toBe(false);
      expect(result.ambiguousRecipient).toBeTruthy();
    }
  });

  it("still filters AI-proposed non-recipient strings back to self", () => {
    expect(evaluateRecipientGuard("nasi lemak", "breakfast").isSelf).toBe(true);
    expect(evaluateRecipientGuard("nasi lemak", "yesterday").isSelf).toBe(true);
    expect(evaluateRecipientGuard("nasi lemak", "Sarah").isSelf).toBe(false);
  });

  it("flags vague/ambiguous date phrases", () => {
    expect(hasAmbiguousDatePhrase("I ate nasi lemak the other day")).toBe(true);
    expect(hasAmbiguousDatePhrase("Log laksa sometime last week")).toBe(true);
    expect(hasAmbiguousDatePhrase("I had nasi lemak yesterday")).toBe(false);
    expect(hasAmbiguousDatePhrase("I had nasi lemak today")).toBe(false);
  });
});
