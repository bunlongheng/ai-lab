// Exposes the knowledge base to Claude Code (or any MCP client) as two tools.
// Register in Claude Code with:
//   claude mcp add ai-lab -- npx tsx /absolute/path/to/ai-lab/src/mcp-server.ts
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { search, context } from "./search.js";

const server = new Server({ name: "ai-lab", version: "1.0.0" }, { capabilities: { tools: {} } });

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "kb_search",
      description: "Search the personal knowledge base (notes, Obsidian vault) and return the most relevant chunks.",
      inputSchema: {
        type: "object",
        properties: { query: { type: "string" }, limit: { type: "number", default: 5 } },
        required: ["query"],
      },
    },
    {
      name: "kb_context",
      description: "Return an assembled, token-budgeted context block for a task, ready to apply.",
      inputSchema: {
        type: "object",
        properties: { query: { type: "string" } },
        required: ["query"],
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args } = req.params;
  try {
    if (name === "kb_search") {
      const hits = await search(String(args?.query ?? ""), Number(args?.limit ?? 5));
      return { content: [{ type: "text", text: JSON.stringify(hits, null, 2) }] };
    }
    if (name === "kb_context") {
      return { content: [{ type: "text", text: await context(String(args?.query ?? "")) }] };
    }
    return { content: [{ type: "text", text: `Unknown tool: ${name}` }], isError: true };
  } catch (e) {
    return { content: [{ type: "text", text: `Error: ${e instanceof Error ? e.message : String(e)}` }], isError: true };
  }
});

await server.connect(new StdioServerTransport());
