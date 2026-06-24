# Local Embeddings and Local LLMs

You do not have to send your notes to a cloud API to embed them. transformers.js
runs sentence-embedding models directly in Node with no API key and no network
after the first model download.

## The model

`all-MiniLM-L6-v2` maps text to a 384-dimensional vector. It is small (~90 MB),
fast on CPU, and strong on semantic similarity - the standard workhorse for
local RAG. Output vectors are mean-pooled over tokens and L2-normalized, so a raw
dot product is already cosine similarity.

## Why local matters

- **Privacy** - personal notes, meeting transcripts, and credentials in your vault
  never leave the machine.
- **Cost** - embedding tens of thousands of chunks is free.
- **Latency** - no round trip; ingestion is bound only by CPU.

The same principle extends to generation: a local LLM (via Ollama or llama.cpp)
can answer over the retrieved context entirely offline.
