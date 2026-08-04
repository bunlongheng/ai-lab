// Retrieval eval harness.
//
// Ingests the fixed corpus in eval/corpus/ into a throwaway SQLite db,
// runs search() for every query in eval/queries.json, and reports
// recall@1, recall@5, and MRR (mean reciprocal rank).
//
// This downloads the MiniLM embedding model on first run (same model
// `npm run ingest` uses) - it is NOT part of the required CI gate, which
// only runs the offline unit tests. See .github/workflows/ci.yml.
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CORPUS_DIR = path.join(__dirname, "corpus");
const QUERIES_PATH = path.join(__dirname, "queries.json");
const RESULTS_PATH = path.join(__dirname, "results.md");

// The db module reads AI_LAB_DB at import time, so the env var must be set
// before it (or anything that imports it) is loaded. A dynamic import()
// after this assignment guarantees that ordering.
const tmpDbPath = path.join(os.tmpdir(), `ai-lab-eval-${Date.now()}.db`);
process.env.AI_LAB_DB = tmpDbPath;

const { getDb, rebuildFts } = await import("../src/db.js");
const { embedBatch, toBuffer } = await import("../src/embeddings.js");
const { chunk } = await import("../src/ingest.js");
const { search } = await import("../src/search.js");

type QueryCase = { query: string; relevant: string[] };

function sha256(s: string): string {
  return crypto.createHash("sha256").update(s).digest("hex");
}

async function ingestCorpus(): Promise<{ docs: number; chunks: number }> {
  const db = getDb();
  const files = fs.readdirSync(CORPUS_DIR).filter((f) => f.endsWith(".md")).sort();

  const insertDoc = db.prepare(
    "INSERT INTO documents (source_path, source_type, title, content_hash) VALUES (?, ?, ?, ?)"
  );
  const insertChunk = db.prepare(
    "INSERT INTO chunks (doc_id, idx, content, embedding) VALUES (?, ?, ?, ?)"
  );

  let chunkCount = 0;
  for (const file of files) {
    const fullPath = path.join(CORPUS_DIR, file);
    const content = fs.readFileSync(fullPath, "utf-8");
    const pieces = chunk(content);
    const vectors = await embedBatch(pieces);

    const docId = insertDoc.run(fullPath, "eval", file, sha256(content)).lastInsertRowid as number;
    for (let i = 0; i < pieces.length; i++) {
      insertChunk.run(docId, i, pieces[i], toBuffer(vectors[i]));
    }
    chunkCount += pieces.length;
  }

  rebuildFts(db);
  return { docs: files.length, chunks: chunkCount };
}

type QueryResult = {
  query: string;
  relevant: string[];
  rank: number | null; // 1-indexed rank of the first relevant hit, null if not found in top 10
  top1: string | null;
};

async function runQueries(cases: QueryCase[]): Promise<QueryResult[]> {
  const results: QueryResult[] = [];
  for (const c of cases) {
    const hits = await search(c.query, 10);
    const basenames = hits.map((h) => path.basename(h.sourcePath));
    const rank = basenames.findIndex((b) => c.relevant.includes(b));
    results.push({
      query: c.query,
      relevant: c.relevant,
      rank: rank === -1 ? null : rank + 1,
      top1: basenames[0] ?? null,
    });
  }
  return results;
}

function summarize(results: QueryResult[]) {
  const n = results.length;
  const hitAt1 = results.filter((r) => r.rank === 1).length;
  const hitAt5 = results.filter((r) => r.rank !== null && r.rank <= 5).length;
  const mrr = results.reduce((sum, r) => sum + (r.rank ? 1 / r.rank : 0), 0) / n;
  return {
    n,
    recallAt1: hitAt1 / n,
    recallAt5: hitAt5 / n,
    mrr,
  };
}

function pct(x: number): string {
  return `${(x * 100).toFixed(1)}%`;
}

function printTable(results: QueryResult[], summary: ReturnType<typeof summarize>) {
  console.log("\nQuery-by-query results:\n");
  for (const r of results) {
    const status = r.rank === null ? "MISS" : `rank ${r.rank}`;
    console.log(`  [${status.padEnd(8)}] ${r.query}`);
  }
  console.log("\nSummary:\n");
  console.log(`  queries    : ${summary.n}`);
  console.log(`  recall@1   : ${pct(summary.recallAt1)}`);
  console.log(`  recall@5   : ${pct(summary.recallAt5)}`);
  console.log(`  MRR        : ${summary.mrr.toFixed(3)}`);
}

function writeResultsMarkdown(
  results: QueryResult[],
  summary: ReturnType<typeof summarize>,
  corpusInfo: { docs: number; chunks: number }
) {
  const lines: string[] = [];
  lines.push("# Retrieval eval results");
  lines.push("");
  lines.push(`Generated: ${new Date().toISOString()}`);
  lines.push("");
  lines.push(`Corpus: ${corpusInfo.docs} documents, ${corpusInfo.chunks} chunks (\`eval/corpus/\`).`);
  lines.push(`Queries: ${summary.n} (\`eval/queries.json\`).`);
  lines.push("");
  lines.push("| Metric | Value |");
  lines.push("|---|---|");
  lines.push(`| recall@1 | ${pct(summary.recallAt1)} |`);
  lines.push(`| recall@5 | ${pct(summary.recallAt5)} |`);
  lines.push(`| MRR | ${summary.mrr.toFixed(3)} |`);
  lines.push("");
  lines.push("| Query | Expected | Rank | Top-1 result |");
  lines.push("|---|---|---|---|");
  for (const r of results) {
    lines.push(
      `| ${r.query} | ${r.relevant.join(", ")} | ${r.rank ?? "miss"} | ${r.top1 ?? "-"} |`
    );
  }
  lines.push("");
  fs.writeFileSync(RESULTS_PATH, lines.join("\n"));
}

function cleanup() {
  const db = getDb();
  db.close();
  for (const suffix of ["", "-wal", "-shm"]) {
    const p = tmpDbPath + suffix;
    if (fs.existsSync(p)) fs.rmSync(p);
  }
}

async function main() {
  console.log("Embedding the eval corpus locally (first run downloads the MiniLM model)...");
  const corpusInfo = await ingestCorpus();
  console.log(`Ingested ${corpusInfo.docs} docs / ${corpusInfo.chunks} chunks into a temp db.`);

  const cases: QueryCase[] = JSON.parse(fs.readFileSync(QUERIES_PATH, "utf-8"));
  const results = await runQueries(cases);
  const summary = summarize(results);

  printTable(results, summary);
  writeResultsMarkdown(results, summary, corpusInfo);
  console.log(`\nWrote ${RESULTS_PATH}`);

  cleanup();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.stack ?? e.message : String(e));
  process.exit(1);
});
