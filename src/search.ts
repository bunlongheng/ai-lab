// Hybrid retrieval: FTS5 keyword recall is unioned with dense vector recall,
// then every candidate is re-scored by cosine similarity against the query
// embedding. Keyword catches exact terms; vectors catch paraphrase. The blend
// beats either alone on a personal knowledge base.
import { getDb } from "./db.js";
import { embed, cosine, fromBuffer } from "./embeddings.js";

export type Hit = {
  chunkId: number;
  docTitle: string;
  sourceType: string;
  sourcePath: string;
  content: string;
  score: number;
};

type ChunkRow = {
  id: number;
  content: string;
  embedding: Buffer;
  title: string;
  source_type: string;
  source_path: string;
};

// Quote each term so FTS5 treats them as literals, OR-combined for recall.
// Pure helper (no db access) so it can be unit tested without a model download.
export function buildFtsMatchQuery(query: string): string {
  return query.split(/\s+/).filter(Boolean).map((t) => `"${t.replace(/"/g, "")}"`).join(" OR ");
}

function ftsCandidateIds(query: string, limit: number): number[] {
  const db = getDb();
  const match = buildFtsMatchQuery(query);
  if (!match) return [];
  try {
    const rows = db.prepare("SELECT rowid FROM chunks_fts WHERE chunks_fts MATCH ? LIMIT ?").all(match, limit) as { rowid: number }[];
    return rows.map((r) => r.rowid);
  } catch {
    return [];
  }
}

export async function search(query: string, limit = 5): Promise<Hit[]> {
  const db = getDb();
  const qVec = await embed(query);

  // Dense recall: score all chunks by cosine (fine for a personal-scale corpus).
  const all = db.prepare(`
    SELECT c.id, c.content, c.embedding, d.title, d.source_type, d.source_path
    FROM chunks c JOIN documents d ON d.id = c.doc_id
  `).all() as ChunkRow[];

  const ftsIds = new Set(ftsCandidateIds(query, 50));

  const scored: Hit[] = all.map((r) => {
    const vecScore = cosine(qVec, fromBuffer(r.embedding));
    const keywordBoost = ftsIds.has(r.id) ? 0.1 : 0;
    return {
      chunkId: r.id,
      docTitle: r.title,
      sourceType: r.source_type,
      sourcePath: r.source_path,
      content: r.content,
      score: vecScore + keywordBoost,
    };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

// Assemble a compact, token-budgeted context block ready to paste into a prompt.
export async function context(query: string, maxChars = 4000): Promise<string> {
  const hits = await search(query, 12);
  const lines: string[] = [`# Context for: ${query}\n`];
  let used = lines[0].length;
  for (const h of hits) {
    const block = `## ${h.docTitle}  [${h.sourceType}]\n${h.content}\n`;
    if (used + block.length > maxChars) break;
    lines.push(block);
    used += block.length;
  }
  return lines.join("\n");
}
