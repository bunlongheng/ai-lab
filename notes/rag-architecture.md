# RAG Architecture

Retrieval-Augmented Generation grounds a language model in your own documents
instead of relying on what it memorized during training. The pipeline is:

1. **Ingest** - walk source files (markdown, an Obsidian vault) and split each
   into chunks small enough to embed but large enough to stay meaningful.
2. **Embed** - turn each chunk into a vector with a sentence-embedding model.
3. **Store** - keep the vectors in a database alongside the original text.
4. **Retrieve** - embed the user's question, find the nearest chunks, and pass
   them to the model as grounding context.

Good chunking matters more than the model. Splitting on heading boundaries keeps
each chunk topically coherent, which makes retrieval far more precise.
