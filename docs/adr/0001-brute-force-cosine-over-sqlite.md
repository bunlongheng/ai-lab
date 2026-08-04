# 0001. Brute-force cosine scan over SQLite, hybridized with FTS5

Date: 2026-08-04

Status: Accepted

## Context

ai-lab is a single-user, local-first retrieval tool: it indexes one person's
notes and Obsidian vault, runs entirely on their own machine, and answers
queries interactively from a CLI or an MCP tool call. There is no server, no
concurrent users, and no requirement to survive a machine restart other than
"the SQLite file is still on disk." The corpus in practice is a personal
knowledge base - hundreds to low thousands of markdown files, chunked to a
few thousand pieces at most.

`src/search.ts` needs to answer two different kinds of query well: exact
keyword lookups (a person, project name, or acronym that appears verbatim)
and semantic/paraphrase lookups (the same idea worded differently than the
notes). Neither keyword search nor vector search alone covers both.

## Decision

Retrieval is hybrid and brute-force:

- Every chunk's embedding is stored as a raw BLOB (`toBuffer`/`fromBuffer` in
  `src/embeddings.ts`) next to its text in a normal SQLite table
  (`src/db.ts`).
- A query is answered by pulling every chunk row into memory and scoring it
  with a linear cosine scan (`search()` in `src/search.ts`), since vectors
  are L2-normalized at embed time so a plain dot product equals cosine
  similarity - no per-query normalization needed.
- In parallel, the same query is matched against an FTS5 virtual table
  (`chunks_fts`) built from the same chunk text. Chunks that also hit the
  FTS5 match get a small additive score boost before the final sort.
- There is no ANN index, no approximate search, and no separate vector
  database process.

## Why

- **Personal-scale corpus.** A few thousand chunks means a full scan is a
  few thousand 384-dimension dot products per query - well under what an
  interactive CLI needs to feel instant. An index that trades exactness for
  speed is solving a problem this corpus doesn't have yet.
- **Zero infrastructure.** One SQLite file is the entire deployment: no
  server process to run, no second database to keep in sync with the
  relational data, no version-compatibility surface between a vector store
  and the app. That matches a local-first, single-binary-feeling tool.
- **L2-normalize once, dot product forever.** Normalizing at embed time
  (`embed()` in `src/embeddings.ts`) turns the expensive part of cosine
  similarity (two norms plus a division) into a one-time cost paid at
  ingest, so query time is a single multiply-accumulate loop per candidate.
- **Hybrid beats either alone.** Dense vectors miss exact identifiers and
  rare proper nouns that a small model was never going to embed distinctly;
  FTS5 misses paraphrase and synonym matches entirely. Keyword and cosine
  are cheap to combine and cover each other's blind spot, which matters more
  for retrieval quality here than either one's raw recall.

## When it breaks

This is a bet on corpus size, and the bet has a known expiration:

- **Compute.** The scan cost is linear in chunk count: roughly
  `384 * N` multiply-accumulates per query, plus deserializing `N` BLOB rows
  out of SQLite into JS `Buffer`/`Float32Array` objects on every search.
  The second cost, not the arithmetic, is what shows up first - row
  materialization and GC pressure from allocating `N` typed arrays per
  query. Back-of-envelope, low thousands of chunks stays comfortably under
  interactive latency; by roughly **10k-100k chunks** the per-query
  materialization cost starts to dominate and latency moves from
  "instant" to "noticeable," even though this repo has not benchmarked that
  range directly (worth doing before this ADR's numbers are trusted at that
  scale).
- **Memory.** Every search currently loads the full chunk table into
  process memory. That is fine at personal scale; it stops being fine once
  the corpus no longer fits comfortably in RAM alongside the embedding
  model.
- **Concurrency.** A single-user CLI has no concurrent query load. The
  moment this becomes a shared service answering multiple queries at once,
  a linear scan per request stops being "cheap enough" and becomes the
  bottleneck under load, independent of corpus size.

## Alternatives considered

- **HNSW / other in-process ANN index** (e.g. `hnswlib-node`, `sqlite-vec`'s
  own ANN mode once mature). Sub-linear query time at large N, still
  embeddable with no extra server. Rejected for now: it adds an index
  build/maintenance step and approximate-recall tuning for a corpus size
  where exact brute force is already fast. This is the first thing to
  reach for once the "when it breaks" thresholds above are actually hit.
- **`sqlite-vec`** (successor to the abandoned `sqlite-vss`). Keeps the
  "one file" property this project values while adding a real vector index
  inside SQLite itself. The most natural next step if/when brute force gets
  measurably slow, since it would replace the manual BLOB-scan loop in
  `search.ts` without giving up the single-file deployment model.
- **pgvector (Postgres).** Production-grade, battle-tested ANN indexing
  (IVFFlat/HNSW) and easy to scale to many users. Rejected: it requires
  running and operating a Postgres server, which contradicts the
  zero-infrastructure, single-user, local-first design this tool exists to
  demonstrate. Right choice if this ever becomes a multi-user hosted
  service instead of a personal CLI.
- **Managed vector DB (Pinecone, Weaviate, Qdrant Cloud, etc.).** Fastest
  path to scale and the least operational burden, but a network dependency
  and a monthly bill for a tool whose whole premise is "your notes never
  leave the machine, no API key required." Directly against the project's
  stated goal, not just an engineering tradeoff.
