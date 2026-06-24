// SQLite-backed store. One file, two roles:
//   - relational tables for documents + embedded chunks (the vector store)
//   - an FTS5 virtual table for keyword recall
// Hybrid search (keyword + vector) reads from both. See search.ts.
import Database from "better-sqlite3";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = process.env.AI_LAB_DB || path.join(__dirname, "..", "data", "ai-lab.db");

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS documents (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      source_path  TEXT NOT NULL UNIQUE,
      source_type  TEXT NOT NULL,
      title        TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS chunks (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      doc_id     INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      idx        INTEGER NOT NULL,
      content    TEXT NOT NULL,
      embedding  BLOB NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_chunks_doc ON chunks(doc_id);
    CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(content);
  `);
  return db;
}

export function rebuildFts(database: Database.Database): void {
  database.exec("DELETE FROM chunks_fts;");
  const insert = database.prepare("INSERT INTO chunks_fts(rowid, content) VALUES (?, ?)");
  const rows = database.prepare("SELECT id, content FROM chunks").all() as { id: number; content: string }[];
  const tx = database.transaction(() => {
    for (const r of rows) insert.run(r.id, r.content);
  });
  tx();
}
