// Local, key-free sentence embeddings via transformers.js.
// Model: all-MiniLM-L6-v2 (384-dim). Runs fully on-device - no API key, no network
// after the first model download. Vectors are L2-normalized, so a dot product
// equals cosine similarity.
import { pipeline } from "@huggingface/transformers";

const MODEL = process.env.EMBED_MODEL || "Xenova/all-MiniLM-L6-v2";
export const EMBED_DIM = 384;

type Extractor = (text: string, opts: { pooling: "mean"; normalize: boolean }) => Promise<{ data: Float32Array }>;

let extractorPromise: Promise<Extractor> | null = null;

function getExtractor(): Promise<Extractor> {
  if (!extractorPromise) {
    extractorPromise = pipeline("feature-extraction", MODEL) as unknown as Promise<Extractor>;
  }
  return extractorPromise;
}

export async function embed(text: string): Promise<Float32Array> {
  const extractor = await getExtractor();
  const out = await extractor(text.replace(/\s+/g, " ").trim(), { pooling: "mean", normalize: true });
  return Float32Array.from(out.data);
}

export async function embedBatch(texts: string[]): Promise<Float32Array[]> {
  // One at a time keeps memory flat; the model is fast for short chunks.
  const vectors: Float32Array[] = [];
  for (const t of texts) vectors.push(await embed(t));
  return vectors;
}

export function cosine(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}

export function toBuffer(v: Float32Array): Buffer {
  return Buffer.from(v.buffer, v.byteOffset, v.byteLength);
}

export function fromBuffer(buf: Buffer): Float32Array {
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
}
