import pkg from "pg";
import { OllamaEmbeddings, ChatOllama } from "@langchain/ollama";
import { RecursiveCharacterTextSplitter } from "langchain/text_splitter";

const { Pool } = pkg;

const EMBED_DIM = 768; // nomic-embed-text output size

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const embeddings = new OllamaEmbeddings({
  model: process.env.OLLAMA_EMBED_MODEL || "nomic-embed-text",
  baseUrl: process.env.OLLAMA_BASE_URL || "http://localhost:11434",
});

const llm = new ChatOllama({
  model: process.env.OLLAMA_CHAT_MODEL || "llama3.2",
  baseUrl: process.env.OLLAMA_BASE_URL || "http://localhost:11434",
  temperature: 0.3,
});

async function initStore() {
  await pool.query(`CREATE EXTENSION IF NOT EXISTS vector;`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS chunks (
      id SERIAL PRIMARY KEY,
      content TEXT NOT NULL,
      source TEXT NOT NULL,
      chunk_index INT NOT NULL,
      embedding VECTOR(${EMBED_DIM}) NOT NULL,
      created_at TIMESTAMPTZ DEFAULT now()
    );
  `);
  // IVFFlat trains its centroids at index-build time, so building it against an empty
  // (or near-empty) table produces a degenerate index with poor recall — with the default
  // ivfflat.probes = 1, similarity queries can return far fewer rows than LIMIT, including
  // zero, even when matching rows exist. HNSW has no such build-time training step and
  // gives good recall from the very first row, so drop any old ivfflat index and use that.
  await pool.query(`DROP INDEX IF EXISTS chunks_embedding_idx;`);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS chunks_embedding_hnsw_idx
    ON chunks USING hnsw (embedding vector_cosine_ops);
  `);
  const { rows } = await pool.query(`SELECT COUNT(*)::int AS count FROM chunks;`);
  console.log(`Connected to Postgres (HNSW index). ${rows[0].count} chunks already stored.`);
}

function toVectorLiteral(embedding) {
  return `[${embedding.join(",")}]`;
}

async function ingestText(rawText, sourceName = "manual-input") {
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 1000,
    chunkOverlap: 150,
  });

  const chunks = await splitter.splitText(rawText);
  const vectors = await embeddings.embedDocuments(chunks);

  const client = await pool.connect();
  let chunksReplaced = 0;
  try {
    await client.query("BEGIN");
    // Re-uploading the same filename replaces its old chunks instead of piling up
    // duplicates alongside them (duplicates waste top-k slots on identical content).
    const deleted = await client.query(`DELETE FROM chunks WHERE source = $1`, [sourceName]);
    chunksReplaced = deleted.rowCount;
    for (let i = 0; i < chunks.length; i++) {
      await client.query(
        `INSERT INTO chunks (content, source, chunk_index, embedding)
         VALUES ($1, $2, $3, $4)`,
        [chunks[i], sourceName, i, toVectorLiteral(vectors[i])]
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  return { chunksAdded: chunks.length, chunksReplaced };
}

async function retrieve(query, k = 6) {
  const [queryVector] = await embeddings.embedDocuments([query]);
  const literal = toVectorLiteral(queryVector);

  // Over-fetch a bit and dedupe identical content client-side (re-ingesting the same
  // document under slightly different filenames can otherwise crowd out distinct chunks).
  const { rows } = await pool.query(
    `SELECT content, source, chunk_index,
            1 - (embedding <=> $1::vector) AS similarity
     FROM chunks
     ORDER BY embedding <=> $1::vector
     LIMIT $2`,
    [literal, k * 2]
  );

  const seen = new Set();
  const deduped = [];
  for (const r of rows) {
    if (seen.has(r.content)) continue;
    seen.add(r.content);
    deduped.push(r);
    if (deduped.length >= k) break;
  }

  console.log(
    `[retrieve] query="${query.slice(0, 60)}" -> ${deduped.length} chunk(s)` +
      (deduped.length ? `, top similarity=${deduped[0].similarity.toFixed(3)}` : " (no matches)")
  );

  return deduped.map((r) => ({
    pageContent: r.content,
    metadata: { source: r.source, chunk: r.chunk_index },
    similarity: r.similarity,
  }));
}

async function ragChatStream(userMessage, history = [], onToken) {
  // Build the retrieval query from the current message plus the last user turn, so
  // short follow-ups ("check projects") still retrieve against the document in play
  // instead of matching nothing on their own.
  const lastUserTurn = [...history].reverse().find((m) => m.role === "user");
  const retrievalQuery = lastUserTurn
    ? `${lastUserTurn.content}\n${userMessage}`
    : userMessage;

  const context = await retrieve(retrievalQuery, 6);

  const sources = context.map((d) => ({
    source: d.metadata.source,
    chunk: d.metadata.chunk,
    preview: d.pageContent.slice(0, 150),
    similarity: d.similarity,
  }));

  // Nothing in the knowledge base matched at all — don't let the LLM improvise an
  // "I can't access files" answer or a silent general-knowledge one; say so plainly.
  if (context.length === 0) {
    const fallback =
      "I don't have anything in the knowledge base that matches this question. " +
      "Upload a document first, or ask about something covered in an uploaded file.";
    onToken(fallback);
    return { answer: fallback, sources: [] };
  }

  const sourceNames = [...new Set(context.map((d) => d.metadata.source))].join(", ");
  const contextText = context
    .map((d, i) => `[${i + 1}] (source: ${d.metadata.source})\n${d.pageContent}`)
    .join("\n\n");

  const systemPrompt = `You are a helpful assistant answering questions about documents the user has uploaded to this app's knowledge base (currently: ${sourceNames}).

The excerpts below were retrieved from those uploaded documents because they are relevant to the user's question. Treat them as ground truth about the user's files — you DO have access to their content through this context, so never say you can't access files or have no way to view uploads.

Answer using the excerpts when they cover the question. If the excerpts don't cover it, say the knowledge base doesn't seem to cover that specific point, then you may add a general-knowledge answer as long as you clearly label it as not coming from the uploaded documents.

Excerpts:
${contextText}
`;

  const messages = [{ role: "system", content: systemPrompt }];
  for (const turn of history) {
    if (turn.role === "user" || turn.role === "assistant") {
      messages.push({ role: turn.role, content: turn.content });
    }
  }
  messages.push({ role: "user", content: userMessage });

  const stream = await llm.stream(messages);

  let fullText = "";
  for await (const chunk of stream) {
    const token = chunk.content || "";
    fullText += token;
    if (token) onToken(token);
  }

  return { answer: fullText, sources };
}

async function clearChunks() {
  const { rowCount } = await pool.query(`DELETE FROM chunks;`);
  return { chunksDeleted: rowCount };
}

async function hasStore() {
  const { rows } = await pool.query(`SELECT COUNT(*)::int AS count FROM chunks;`);
  return rows[0].count > 0;
}

async function listChunks() {
  const { rows } = await pool.query(
    `SELECT id, source, chunk_index, LEFT(content, 200) AS content_preview, created_at
     FROM chunks ORDER BY id ASC;`
  );
  return rows;
}

export { initStore, ingestText, retrieve, ragChatStream, hasStore, listChunks, clearChunks };
