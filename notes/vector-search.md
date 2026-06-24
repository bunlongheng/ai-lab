# Vector Search and the Vector DB

A vector database stores embeddings - fixed-length arrays of floats - and finds
the ones closest to a query vector. "Closest" is usually **cosine similarity**:
the dot product of two L2-normalized vectors. Values near 1.0 mean nearly
identical meaning; near 0.0 means unrelated.

## Why SQLite is enough here

For a personal knowledge base of a few thousand chunks, you do not need a managed
vector service. SQLite holds the embeddings as BLOBs and a brute-force cosine
scan over every chunk runs in single-digit milliseconds. An FTS5 virtual table in
the same file adds keyword recall for free.

## Hybrid retrieval

Pure vector search misses exact tokens (a product name, an error code). Pure
keyword search misses paraphrase. Unioning FTS5 candidates with dense vector
candidates, then re-scoring everything by cosine, captures both.
