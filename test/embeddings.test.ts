// Pure-function unit tests for src/embeddings.ts. No model download: these
// exercise only cosine, toBuffer, and fromBuffer against hand-built vectors,
// so the suite runs offline and fast in CI.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cosine, toBuffer, fromBuffer } from "../src/embeddings.js";

function unit(v: number[]): Float32Array {
  const f = Float32Array.from(v);
  let norm = 0;
  for (const x of f) norm += x * x;
  norm = Math.sqrt(norm);
  return Float32Array.from(f, (x) => x / norm);
}

test("cosine of identical unit vectors is ~1", () => {
  const a = unit([1, 2, 3, 4]);
  const score = cosine(a, a);
  assert.ok(Math.abs(score - 1) < 1e-6, `expected ~1, got ${score}`);
});

test("cosine of orthogonal unit vectors is ~0", () => {
  const a = unit([1, 0]);
  const b = unit([0, 1]);
  const score = cosine(a, b);
  assert.ok(Math.abs(score) < 1e-6, `expected ~0, got ${score}`);
});

test("cosine of opposite unit vectors is ~-1", () => {
  const a = unit([1, 0, 0]);
  const b = unit([-1, 0, 0]);
  const score = cosine(a, b);
  assert.ok(Math.abs(score + 1) < 1e-6, `expected ~-1, got ${score}`);
});

test("cosine is symmetric", () => {
  const a = unit([1, 2, 3]);
  const b = unit([4, -1, 2]);
  assert.ok(Math.abs(cosine(a, b) - cosine(b, a)) < 1e-9);
});

test("dot product of L2-normalized vectors equals cosine similarity", () => {
  const rawA = [3, 4, 0];
  const rawB = [0, 4, 3];
  const a = unit(rawA);
  const b = unit(rawB);

  // Manual cosine similarity from the raw (non-normalized) vectors.
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < rawA.length; i++) {
    dot += rawA[i] * rawB[i];
    normA += rawA[i] * rawA[i];
    normB += rawB[i] * rawB[i];
  }
  const manualCosine = dot / (Math.sqrt(normA) * Math.sqrt(normB));

  assert.ok(Math.abs(cosine(a, b) - manualCosine) < 1e-6);
});

test("toBuffer/fromBuffer roundtrip preserves values", () => {
  const original = Float32Array.from([0.1, -0.5, 3.25, 0, -1e-3, 42]);
  const buf = toBuffer(original);
  const restored = fromBuffer(buf);
  assert.equal(restored.length, original.length);
  for (let i = 0; i < original.length; i++) {
    assert.equal(restored[i], original[i]);
  }
});

test("toBuffer/fromBuffer roundtrip preserves length for a 384-dim vector", () => {
  const original = Float32Array.from({ length: 384 }, (_, i) => Math.sin(i));
  const restored = fromBuffer(toBuffer(original));
  assert.equal(restored.length, 384);
  assert.deepEqual(Array.from(restored), Array.from(original));
});

test("toBuffer produces a Buffer of the correct byte length", () => {
  const v = Float32Array.from([1, 2, 3, 4]);
  const buf = toBuffer(v);
  assert.equal(buf.length, v.length * 4);
});

test("fromBuffer restored vector still round-trips through cosine correctly", () => {
  const a = unit([1, 1, 1, 1]);
  const restored = fromBuffer(toBuffer(a));
  const score = cosine(a, restored);
  assert.ok(Math.abs(score - 1) < 1e-6);
});
