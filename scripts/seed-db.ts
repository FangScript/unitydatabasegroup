import { checkDbHealth, closeDbPool } from "../src/db/client.server";
import { upsertRecord } from "../src/db/repositories/cms.repository";
import { initialCollections, type Collection } from "../src/lib/demo-data";
import { syncCmsKnowledgeToRag } from "../src/lib/rag/ingestion.server";
import { DEFAULT_CHATBOT_SETTINGS } from "../src/db/repositories/chatbot.repository";

async function main() {
  await checkDbHealth();
  const seed = initialCollections();
  const collections: Collection[] = [
    "pages",
    "services",
    "testimonials",
    "partners",
    "case-studies",
    "blog-posts",
    "media",
    "knowledge",
    "leads",
  ];

  let count = 0;
  for (const col of collections) {
    for (const item of seed[col]) {
      await upsertRecord(col, item);
      count += 1;
    }
  }

  const rag = await syncCmsKnowledgeToRag(
    {
      provider: DEFAULT_CHATBOT_SETTINGS.embeddingProvider,
      model: DEFAULT_CHATBOT_SETTINGS.embeddingModel,
      dimensions: DEFAULT_CHATBOT_SETTINGS.embeddingDimensions,
      batchSize: DEFAULT_CHATBOT_SETTINGS.embeddingBatchSize,
    },
    false,
  );

  console.log(`Seeded ${count} CMS records and synced ${rag.totalSources} RAG knowledge sources.`);
  await closeDbPool();
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
