# Second Brain

A "second brain" is a searchable store of everything you have learned, decided,
or written - notes, project docs, meeting summaries - that an assistant can query
on your behalf. The value is not the storage; it is **retrieval at the moment of
need**.

## Connected to Obsidian

Obsidian keeps your notes as plain markdown files in a local vault. That makes it
an ideal source for RAG: point the ingester at the vault root, skip the
`.obsidian` config folder, and every note becomes retrievable. Edit a note in
Obsidian, re-run ingest, and the second brain stays in sync - content-hashing
means only changed files are re-embedded.

## Exposed to your assistant

Wiring the knowledge base into Claude Code over MCP turns it from a search box
into a tool the model reaches for on its own: before answering, the assistant
pulls the relevant notes and grounds its response in what you actually know.
