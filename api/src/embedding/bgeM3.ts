// BAAI/bge-m3 yoğun (dense) embedding: transformers.js + ONNX (Xenova/bge-m3, fp32).
// Parça yükleme ve sorgu anı AYNI modülü kullanır -> iki tarafta vektörler aynı çalışma ortamından gelir.
// bge-m3 dense çıktı: [CLS] vektörü + L2 normalizasyon (model kartındaki kullanım). Önek gerekmez.
import { join } from "node:path";
import { env, pipeline } from "@huggingface/transformers";
import type { FeatureExtractionPipeline } from "@huggingface/transformers";
import { ROOT } from "../db/pool.ts";

export const MODEL_ID = "BAAI/bge-m3";        // veritabanındaki model adı (chunk_embeddings.model)
export const ONNX_REPO = "Xenova/bge-m3";     // aynı ağırlıkların ONNX dönüşümü (MIT)
export const DIM = 1024;

env.cacheDir = join(ROOT, ".cache", "transformers");   // ~2,3 GB; .gitignore'da

let extractor: Promise<FeatureExtractionPipeline> | undefined;

export function getExtractor(): Promise<FeatureExtractionPipeline> {
  extractor ??= pipeline("feature-extraction", ONNX_REPO, { dtype: "fp32" }) as Promise<FeatureExtractionPipeline>;
  return extractor;
}

/** Embedding girdisi: belge adı + bölüm + metin. Kısa tablo satırları da hangi belgeye ait olduğunu taşır. */
export function passageText(docTitle: string, section: string | null, text: string): string {
  return [docTitle, section && section !== docTitle ? section : null, text].filter(Boolean).join("\n");
}

export async function embed(texts: string[], batchSize = 8, onProgress?: (done: number) => void): Promise<number[][]> {
  const ext = await getExtractor();
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += batchSize) {
    const t = await ext(texts.slice(i, i + batchSize), { pooling: "cls", normalize: true });
    out.push(...(t.tolist() as number[][]));
    onProgress?.(out.length);
  }
  for (const v of out) if (v.length !== DIM) throw new Error(`Beklenen ${DIM} boyut, gelen ${v.length}`);
  return out;
}

export async function tokenCount(text: string): Promise<number> {
  const ext = await getExtractor();
  return ext.tokenizer.encode(text).length;
}

/** pgvector metin biçimi: '[0.1,0.2,...]' */
export function toPgVector(v: number[]): string {
  if (v.some((x) => !Number.isFinite(x))) throw new Error("Vektörde sayı olmayan değer var");
  return `[${v.join(",")}]`;
}
