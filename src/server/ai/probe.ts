import "dotenv/config";
import { aiInterpretationSchema } from "./types";

const TARGET_MODELS = [
  "ilmu-glm-5.3",
  "ilmu-glm-5.3-flash",
  "ilmu-vision-v1.3",
  "ilmu-mini-v3.3",
] as const;

// Tiny valid 1x1 orange PNG (synthetic test fixture — no real photo or private data)
const TINY_SYNTHETIC_PNG_DATA_URI =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const PROBE_SYSTEM_PROMPT = `You are a nutrition JSON interpreter. Return ONLY valid JSON with keys:
{"intent":"log_meal","replyText":"string","recipientName":null,"meal":{"title":"string","mealType":"breakfast","relativeDate":"today","calories":700,"proteinG":30,"carbsG":70,"fatG":25,"confidence":"medium","items":[],"isExplicitRepeat":false}}`;

interface ProbeOutcome {
  model: string;
  modality: "text" | "vision";
  ok: boolean;
  httpStatus: number;
  latencyMs: number;
  jsonValid: boolean;
  schemaValid: boolean;
  usedResponseFormat: boolean;
  usage: {
    promptTokens: number | null;
    completionTokens: number | null;
    totalTokens: number | null;
  };
  estimatedCalories?: number | null;
  errorSummary?: string;
}

function extractJson(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error("No JSON object found");
  }
}

async function runSingleProbe(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  modality: "text" | "vision";
  useResponseFormat: boolean;
}): Promise<ProbeOutcome> {
  const endpoint = `${params.baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);

  const userContent =
    params.modality === "vision"
      ? [
          {
            type: "text",
            text: "Synthetic vision capability test: return valid FitLah JSON for a small orange snack (100 kcal) with low confidence.",
          },
          {
            type: "image_url",
            image_url: { url: TINY_SYNTHETIC_PNG_DATA_URI },
          },
        ]
      : "I had nasi lemak with fried chicken and teh tarik for breakfast";

  const body: Record<string, unknown> = {
    model: params.model,
    temperature: 0.1,
    max_tokens: 320,
    messages: [
      { role: "system", content: PROBE_SYSTEM_PROMPT },
      { role: "user", content: userContent },
    ],
  };
  if (params.useResponseFormat) {
    body.response_format = { type: "json_object" };
  }

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(timer);
    const latencyMs = Date.now() - start;

    if (!res.ok) {
      const errText = (await res.text()).slice(0, 180).replace(/\s+/g, " ");
      return {
        model: params.model,
        modality: params.modality,
        ok: false,
        httpStatus: res.status,
        latencyMs,
        jsonValid: false,
        schemaValid: false,
        usedResponseFormat: params.useResponseFormat,
        usage: { promptTokens: null, completionTokens: null, totalTokens: null },
        errorSummary: errText,
      };
    }

    const payload = (await res.json()) as {
      choices?: Array<{ message?: { content?: string | null } }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
      };
    };

    const content = payload.choices?.[0]?.message?.content ?? "";
    let jsonValid = false;
    let schemaValid = false;
    let estimatedCalories: number | null = null;
    let errorSummary: string | undefined;

    try {
      const parsed = extractJson(content);
      jsonValid = true;
      const checked = aiInterpretationSchema.safeParse(parsed);
      schemaValid = checked.success;
      if (checked.success) {
        estimatedCalories = checked.data.meal?.calories ?? null;
      } else {
        errorSummary = checked.error.issues
          .slice(0, 2)
          .map((i) => `${i.path.join(".")}:${i.message}`)
          .join("; ");
      }
    } catch (e) {
      errorSummary = e instanceof Error ? e.message : "JSON parse failed";
    }

    return {
      model: params.model,
      modality: params.modality,
      ok: jsonValid && schemaValid,
      httpStatus: res.status,
      latencyMs,
      jsonValid,
      schemaValid,
      usedResponseFormat: params.useResponseFormat,
      usage: {
        promptTokens: payload.usage?.prompt_tokens ?? null,
        completionTokens: payload.usage?.completion_tokens ?? null,
        totalTokens: payload.usage?.total_tokens ?? null,
      },
      estimatedCalories,
      ...(errorSummary ? { errorSummary } : {}),
    };
  } catch (err) {
    clearTimeout(timer);
    return {
      model: params.model,
      modality: params.modality,
      ok: false,
      httpStatus: 0,
      latencyMs: Date.now() - start,
      jsonValid: false,
      schemaValid: false,
      usedResponseFormat: params.useResponseFormat,
      usage: { promptTokens: null, completionTokens: null, totalTokens: null },
      errorSummary: err instanceof Error ? err.name : "Network error",
    };
  }
}

async function main() {
  const baseUrl = (process.env.ILMU_API_BASE_URL || "https://api.ilmu.ai/v1").trim();
  const apiKey = (process.env.ILMU_API_KEY || "").trim();

  if (!apiKey) {
    console.error("Blocked: ILMU_API_KEY is not set in .env.");
    process.exit(1);
  }

  // 1. Check /models catalog (0 token cost)
  let catalogIds: string[] = [];
  try {
    const modelsRes = await fetch(`${baseUrl.replace(/\/+$/, "")}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (modelsRes.ok) {
      const data = (await modelsRes.json()) as { data?: Array<{ id?: string }> };
      catalogIds = (data.data ?? [])
        .map((m) => m.id)
        .filter((id): id is string => Boolean(id));
    }
  } catch {
    // Non-fatal; proceed to targeted probes
  }

  const results: ProbeOutcome[] = [];

  // 2. Text JSON probe for all 4 target models (1 small request each)
  for (const model of TARGET_MODELS) {
    let outcome = await runSingleProbe({
      baseUrl,
      apiKey,
      model,
      modality: "text",
      useResponseFormat: true,
    });
    // If response_format is rejected with 400, retry once without response_format
    if (!outcome.ok && outcome.httpStatus === 400) {
      outcome = await runSingleProbe({
        baseUrl,
        apiKey,
        model,
        modality: "text",
        useResponseFormat: false,
      });
    }
    results.push(outcome);
  }

  // 3. Vision probe for ilmu-vision-v1.3 (and ilmu-glm-5.3-flash to verify if vision-capable)
  for (const visionModel of ["ilmu-vision-v1.3", "ilmu-glm-5.3-flash"] as const) {
    let outcome = await runSingleProbe({
      baseUrl,
      apiKey,
      model: visionModel,
      modality: "vision",
      useResponseFormat: true,
    });
    if (!outcome.ok && outcome.httpStatus === 400) {
      outcome = await runSingleProbe({
        baseUrl,
        apiKey,
        model: visionModel,
        modality: "vision",
        useResponseFormat: false,
      });
    }
    results.push(outcome);
  }

  console.log(
    JSON.stringify(
      {
        probedAt: new Date().toISOString(),
        baseUrl,
        catalogModels: catalogIds,
        results,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error("Probe failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
