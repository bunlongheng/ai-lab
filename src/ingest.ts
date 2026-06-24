// Walks markdown sources, chunks each file by heading, embeds every chunk
// locally, and upserts into the SQLite vector store. Idempotent: a file whose
// content hash is unchanged is skipped.
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { glob } from "glob";
import { getDb, rebuildFts } from "./db.js";
import { embedBatch, toBuffer } from "./embeddings.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export type Source = { path: string; type: string };

function sha256(s: string): string {
  return crypto.createHash("sha256").update(s).digest("hex");
}

function title(content: string, filePath: string): string {
  const h = content.match(/^#+\s+(.+)$/m);
  if (h) return h[1].trim();
  return path.basename(filePath, path.extname(filePath)).replace(/[-_]/g, " ");
}

// Split on H1-H3 boundaries, then hard-cap long sections at ~1600 chars.
export function chunk(content: string): string[] {
  const lines = content.split("\n");
  const sections: string[] = [];
  let cur: string[] = [];
  for (const line of lines) {
    if (/^#{1,3}\s/.test(line) && cur.length) {
      const t = cur.join("\n").trim();
      if (t.length > 40) sections.push(t);
      cur = [line];
    } else cur.push(line);
  }
  const last = cur.join("\n").trim();
  if (last.length > 40) sections.push(last);

  const out: string[] = [];
  for (const s of sections) {
    if (s.length <= 1600) { out.push(s); continue; }
    let buf = "";
    for (const p of s.split(/\n\n+/)) {
      if (buf.length + p.length > 1600 && buf.length > 40) { out.push(buf.trim()); buf = p; }
      else buf += (buf ? "\n\n" : "") + p;
    }
    if (buf.trim().length > 40) out.push(buf.trim());
  }
  return out;
}

export async function discoverSources(): Promise<Source[]> {
  const sources: Source[] = [];

  // 1. Bundled sample notes (so the repo works on a fresh clone).
  const sampleDir = path.join(__dirname, "..", "notes");
  for (const p of await glob("**/*.md", { cwd: sampleDir, absolute: true })) {
    sources.push({ path: p, type: "note" });
  }

  // 2. Obsidian vaults - point OBSIDIAN_VAULTS at one or more vault roots
  //    (colon-separated). The .obsidian config and templates are skipped.
  const vaults = (process.env.OBSIDIAN_VAULTS || "").split(":").map((v) => v.trim()).filter(Boolean);
  for (const vault of vaults) {
    if (!fs.existsSync(vault)) continue;
    const notes = await glob("**/*.md", {
      cwd: vault,
      absolute: true,
      ignore: ["**/.obsidian/**", "**/.trash/**", "**/templates/**", "**/Templates/**"],
    });
    for (const p of notes) sources.push({ path: p, type: "obsidian" });
  }

  return sources;
}

export async function ingestAll(): Promise<{ sources: number; created: number; updated: number; skipped: number; chunks: number }> {
  const db = getDb();
  const sources = await discoverSources();
  let created = 0, updated = 0, skipped = 0, totalChunks = 0;

  for (const src of sources) {
    if (!fs.existsSync(src.path)) { skipped++; continue; }
    const content = fs.readFileSync(src.path, "utf-8");
    const hash = sha256(content);
    const existing = db.prepare("SELECT id, content_hash FROM documents WHERE source_path = ?")
      .get(src.path) as { id: number; content_hash: string } | undefined;
    if (existing && existing.content_hash === hash) { skipped++; continue; }

    const pieces = chunk(content);
    const vectors = await embedBatch(pieces);

    const tx = db.transaction(() => {
      let docId: number;
      if (existing) {
        db.prepare("UPDATE documents SET source_type=?, title=?, content_hash=?, updated_at=datetime('now') WHERE id=?")
          .run(src.type, title(content, src.path), hash, existing.id);
        db.prepare("DELETE FROM chunks WHERE doc_id=?").run(existing.id);
        docId = existing.id;
        updated++;
      } else {
        const r = db.prepare("INSERT INTO documents (source_path, source_type, title, content_hash) VALUES (?, ?, ?, ?)")
          .run(src.path, src.type, title(content, src.path), hash);
        docId = r.lastInsertRowid as number;
        created++;
      }
      const ins = db.prepare("INSERT INTO chunks (doc_id, idx, content, embedding) VALUES (?, ?, ?, ?)");
      for (let i = 0; i < pieces.length; i++) ins.run(docId, i, pieces[i], toBuffer(vectors[i]));
    });
    tx();
    totalChunks += pieces.length;
  }

  rebuildFts(db);
  return { sources: sources.length, created, updated, skipped, chunks: totalChunks };
}
