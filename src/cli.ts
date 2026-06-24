// Tiny CLI: ingest | search <query> | ask <query> | stats
import { ingestAll } from "./ingest.js";
import { search, context } from "./search.js";
import { getDb } from "./db.js";

const [cmd, ...rest] = process.argv.slice(2);
const arg = rest.join(" ").trim();

async function main() {
  switch (cmd) {
    case "ingest": {
      console.log("Embedding locally (first run downloads the MiniLM model)...");
      const r = await ingestAll();
      console.log(`Done. sources=${r.sources} created=${r.created} updated=${r.updated} skipped=${r.skipped} chunks=${r.chunks}`);
      break;
    }
    case "search": {
      if (!arg) return fail('Usage: npm run search "your query"');
      const hits = await search(arg, 5);
      for (const h of hits) {
        console.log(`\n[${h.sourceType}] ${h.docTitle}  (score ${h.score.toFixed(3)})`);
        console.log(h.content.split("\n").slice(0, 4).join("\n"));
      }
      break;
    }
    case "ask": {
      if (!arg) return fail('Usage: npm run ask "your query"');
      console.log(await context(arg));
      break;
    }
    case "stats": {
      const db = getDb();
      const docs = (db.prepare("SELECT count(*) c FROM documents").get() as { c: number }).c;
      const chunks = (db.prepare("SELECT count(*) c FROM chunks").get() as { c: number }).c;
      console.log(`documents=${docs} chunks=${chunks}`);
      const byType = db.prepare("SELECT source_type, count(*) c FROM documents GROUP BY source_type ORDER BY c DESC").all();
      for (const r of byType as { source_type: string; c: number }[]) console.log(`  ${r.source_type}: ${r.c}`);
      break;
    }
    default:
      fail("Commands: ingest | search <query> | ask <query> | stats");
  }
}

function fail(msg: string) {
  console.error(msg);
  process.exit(1);
}

main().catch((e) => fail(e instanceof Error ? e.message : String(e)));
