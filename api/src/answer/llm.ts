// Dil modeli sağlayıcı arayüzü. Uygulama yalnızca bu arayüzü bilir; sağlayıcı değişimi (Gemini -> yerel Ollama)
// tek dosyadır. Seçim .env: LLM_PROVIDER, LLM_MODEL, LLM_API_KEY (anahtar koda/repoya girmez).
import { GoogleGenAI } from "@google/genai";
import { loadEnv } from "../db/pool.ts";

export interface LlmRequest {
  system: string;                         // talimatlar (sabit)
  input: string;                          // kaynak verisi + soru
  schema: Record<string, unknown>;        // JSON şeması (yapılandırılmış çıktı)
  timeoutMs: number;
}
export interface LlmResult { text: string; inputTokens: number | null; outputTokens: number | null; latencyMs: number }
export interface LlmClient { provider: string; model: string; generateJson(req: LlmRequest): Promise<LlmResult> }

/** Sağlayıcı hatası: HTTP katmanı bunu sözleşmedeki 429 / 503 / 504'e çevirir. */
export class LlmError extends Error {
  readonly kind: "rate_limited" | "unavailable" | "timeout";
  readonly retryAfterSec: number | null;
  constructor(kind: LlmError["kind"], message: string, retryAfterSec: number | null = null) {
    super(message); this.kind = kind; this.retryAfterSec = retryAfterSec;
  }
}

export class GeminiClient implements LlmClient {
  readonly provider = "gemini";
  readonly model: string;
  private readonly ai: GoogleGenAI;
  constructor(model: string, apiKey: string) { this.model = model; this.ai = new GoogleGenAI({ apiKey }); }

  async generateJson(req: LlmRequest): Promise<LlmResult> {
    const t0 = performance.now();
    const signal = AbortSignal.timeout(req.timeoutMs);
    try {
      const it = await this.ai.interactions.create({
        model: this.model,
        system_instruction: req.system,
        input: req.input,
        store: false,                     // sunucuda geçmiş tutulmasın (her soru bağımsız)
        response_format: { type: "text", mime_type: "application/json", schema: req.schema },
        generation_config: { temperature: 0, max_output_tokens: 2048 },
      }, { timeout_ms: req.timeoutMs, fetch_options: { signal } });   // RequestOptions (SDK 3.10.0 tip tanımı)
      return { text: it.output_text ?? "", inputTokens: it.usage?.total_input_tokens ?? null,
        outputTokens: it.usage?.total_output_tokens ?? null, latencyMs: Math.round(performance.now() - t0) };
    } catch (e) {
      throw toLlmError(e, signal);
    }
  }
}

export function toLlmError(e: unknown, signal?: AbortSignal): LlmError {
  if (e instanceof LlmError) return e;
  const err = e as { name?: string; status?: number; message?: string; headers?: { get?(k: string): string | null } };
  if (signal?.aborted || err?.name === "AbortError" || err?.name === "TimeoutError")
    return new LlmError("timeout", "dil modeli zaman aşımı");
  if (err?.status === 429) {
    const ra = Number(err.headers?.get?.("retry-after"));
    return new LlmError("rate_limited", "dil modeli istek sınırı", Number.isFinite(ra) && ra > 0 ? ra : null);
  }
  return new LlmError("unavailable", `dil modeli erişilemedi (${err?.status ?? err?.name ?? "bilinmeyen"})`);
}

/** .env'den istemci; yapılandırılmamışsa null (/health "unconfigured" der, /ask 503 döner). */
export function createLlmFromEnv(): LlmClient | null {
  loadEnv();
  const provider = process.env.LLM_PROVIDER?.trim(), model = process.env.LLM_MODEL?.trim(), key = process.env.LLM_API_KEY?.trim();
  if (!provider || !model) return null;
  if (provider === "gemini") return key ? new GeminiClient(model, key) : null;
  throw new Error(`Bilinmeyen LLM_PROVIDER: ${provider} (desteklenen: gemini)`);
}
