/**
 * Deterministic guard against false-positive household recipient parsing.
 *
 * Regression requirement: phrases like "for breakfast", "for nasi", "for yesterday"
 * MUST NEVER be treated as third-party recipient names.
 */

const NON_RECIPIENT_TOKENS = new Set([
  // Meal slots
  "breakfast",
  "brunch",
  "lunch",
  "dinner",
  "supper",
  "snack",
  "snacks",
  "tea",
  "teatime",
  "sahur",
  "iftar",
  "buka",
  "meal",
  "meals",
  "preworkout",
  "postworkout",
  "workout",
  // Self pronouns
  "me",
  "myself",
  "self",
  "i",
  "my",
  "own",
  // Relative dates & times
  "today",
  "yesterday",
  "tomorrow",
  "tonight",
  "morning",
  "afternoon",
  "evening",
  "night",
  "earlier",
  "now",
  "later",
  "last",
  "this",
  "next",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
  // Common Malaysian & general food nouns that appear after "for"
  "nasi",
  "mee",
  "mi",
  "bihun",
  "kuey",
  "roti",
  "ayam",
  "ikan",
  "daging",
  "sayur",
  "telur",
  "kopi",
  "teh",
  "milo",
  "air",
  "sambal",
  "laksa",
  "rendang",
  "satay",
  "soto",
  "bubur",
  "rice",
  "chicken",
  "beef",
  "fish",
  "egg",
  "eggs",
  "noodles",
  "bread",
  "coffee",
  "milk",
  "water",
  "salad",
  "soup",
  "pasta",
  "pizza",
  "burger",
  "oats",
  "protein",
  "shake",
  "fruit",
  "calories",
  "kcal",
  "macros",
  // Quantities / articles / prepositions
  "a",
  "an",
  "the",
  "one",
  "two",
  "three",
  "half",
  "extra",
  "less",
  "more",
  "about",
  "around",
  "only",
  "just",
  "sure",
  "free",
  "work",
  "gym",
  "home",
  "office",
  "reference",
  "info",
  "checking",
]);

const EXPLICIT_RELATIONSHIP_RECIPIENTS = new Set([
  "partner",
  "wife",
  "husband",
  "girlfriend",
  "boyfriend",
  "gf",
  "bf",
  "mom",
  "mum",
  "dad",
  "brother",
  "sister",
  "friend",
  "roommate",
  "both",
  "us",
  "everyone",
]);

export interface RecipientGuardResult {
  isSelf: boolean;
  ambiguousRecipient: string | null;
  reason?: string;
}

export function isNonRecipientPhrase(candidate: string): boolean {
  const cleaned = candidate
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, " ")
    .trim();

  if (!cleaned) return true;
  if (/^\d+$/.test(cleaned)) return true;

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;

  // If the first word is a known food/time/meal-slot/self token, it is NOT a person name.
  if (NON_RECIPIENT_TOKENS.has(words[0])) {
    return true;
  }

  // If every word is in the non-recipient set, definitely not a recipient.
  if (words.every((w) => NON_RECIPIENT_TOKENS.has(w))) {
    return true;
  }

  return false;
}

/**
 * Inspects both raw user text and an optional AI-proposed recipient name.
 * Deterministic server guard always wins over AI guesses.
 */
export function evaluateRecipientGuard(
  rawText: string,
  aiProposedRecipient?: string | null,
): RecipientGuardResult {
  // 1. Check explicit "for my <relationship>" pattern
  const relMatch = rawText.match(
    /\bfor\s+(?:my\s+)?(partner|wife|husband|girlfriend|boyfriend|gf|bf|mom|mum|dad|brother|sister|friend|roommate)\b/i,
  );
  if (relMatch) {
    return {
      isSelf: false,
      ambiguousRecipient: relMatch[1].trim(),
      reason: "Third-party recipient requires explicit account selection or permission.",
    };
  }

  // 2. Check explicit "for <Name> and me" or "shared/split ... with <Name>"
  const sharedMatch = rawText.match(
    /\b(?:for\s+([A-Z][a-z]{1,20})\s+and\s+(?:me|myself)|(?:shared|split)\b[^.?!]{0,60}\bwith\s+([A-Z][a-z]{1,20}))\b/i,
  );
  if (sharedMatch) {
    const candidate = (sharedMatch[1] ?? sharedMatch[2] ?? "").trim();
    if (candidate && /^[A-Z][a-z]+$/.test(candidate) && !isNonRecipientPhrase(candidate)) {
      return {
        isSelf: false,
        ambiguousRecipient: candidate,
        reason: "Shared or cross-user meal requires explicit recipient and portion confirmation.",
      };
    }
  }

  // 3. Check "for <Token>" patterns in raw text
  const forRegex = /\bfor\s+([a-zA-Z][a-zA-Z'-]{1,24})(?:\s+([a-zA-Z][a-zA-Z'-]{1,24}))?/g;
  let match: RegExpExecArray | null;
  while ((match = forRegex.exec(rawText)) !== null) {
    const firstWord = match[1];
    const lowerFirst = firstWord.toLowerCase();

    if (NON_RECIPIENT_TOKENS.has(lowerFirst)) {
      continue;
    }
    if (EXPLICIT_RELATIONSHIP_RECIPIENTS.has(lowerFirst)) {
      return {
        isSelf: false,
        ambiguousRecipient: firstWord,
        reason: "Ambiguous household recipient.",
      };
    }
    // Treat capitalized proper noun after "for" (e.g. "log nasi lemak for Sarah") as potential recipient
    if (/^[A-Z][a-z]+$/.test(firstWord) && !isNonRecipientPhrase(firstWord)) {
      return {
        isSelf: false,
        ambiguousRecipient: firstWord,
        reason: `Unverified recipient "${firstWord}" requires confirmation.`,
      };
    }
  }

  // 4. Validate AI-proposed recipient if present
  if (aiProposedRecipient && aiProposedRecipient.trim().length > 0) {
    const trimmed = aiProposedRecipient.trim();
    if (!isNonRecipientPhrase(trimmed)) {
      return {
        isSelf: false,
        ambiguousRecipient: trimmed,
        reason: `Unverified recipient "${trimmed}" requires confirmation.`,
      };
    }
  }

  return { isSelf: true, ambiguousRecipient: null };
}

const AMBIGUOUS_DATE_PATTERNS = [
  /\bthe\s+other\s+day\b/i,
  /\bsome\s*day\s+last\s+week\b/i,
  /\ba\s+few\s+days\s+ago\b/i,
  /\bsometime\s+(?:last|this)\s+week\b/i,
  /\bnot\s+sure\s+(?:which|what)\s+day\b/i,
];

export function hasAmbiguousDatePhrase(rawText: string): boolean {
  return AMBIGUOUS_DATE_PATTERNS.some((re) => re.test(rawText));
}
