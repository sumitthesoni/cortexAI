
import weaviate from "weaviate-client";
import { WeaviateStore } from "@langchain/weaviate";
import { embeddings } from "./embedding.js";
import dotenv from "dotenv";
import { randomUUID } from "node:crypto";

dotenv.config();

const pdfCollectionName = "PdfDocuments";
let pdfCollectionNamePromise;

const weaviateClient =
  await weaviate.connectToWeaviateCloud(
    process.env.WEAVIATE_URL,
    {
      authCredentials: new weaviate.ApiKey(
        process.env.WEAVIATE_API_KEY
      ),
    }
  );

const getPdfCollectionName = () => {
  if (!pdfCollectionNamePromise) {
    pdfCollectionNamePromise = (async () => {
      const collections = await weaviateClient.collections.listAll();
      const existingPdfCollection =
        collections.find(({ name }) => name === pdfCollectionName) ??
        collections.find(({ name }) => name.startsWith("Pdf_"));

      if (existingPdfCollection) {
        const collection = weaviateClient.collections.get(
          existingPdfCollection.name,
        );
        const config = await collection.config.get();
        const propertyNames = new Set(
          config.properties.map(({ name }) => name),
        );

        for (const name of ["text", "requestId"]) {
          if (!propertyNames.has(name)) {
            await collection.config.addProperty({
              name,
              dataType: "text",
            });
          }
        }

        if (!config.vectorizers.default) {
          await collection.config.addVector(
            weaviate.configure.vectors.selfProvided({ name: "default" }),
          );
        }

        return existingPdfCollection.name;
      }

      await weaviateClient.collections.create({
        name: pdfCollectionName,
        properties: [
          { name: "text", dataType: "text" },
          { name: "requestId", dataType: "text" },
        ],
        vectorizers: weaviate.configure.vectors.selfProvided(),
      });

      return pdfCollectionName;
    })().catch((error) => {
      pdfCollectionNamePromise = undefined;
      throw error;
    });
  }

  return pdfCollectionNamePromise;
};

export const vectorStore = async (docs) => {
  try {
    const collectionName = await getPdfCollectionName();
    const collection = weaviateClient.collections.get(collectionName);
    const requestId = randomUUID();
    const filter = collection.filter.byProperty("requestId").equal(requestId);

    // Initialize LangChain vector store
    const store = await WeaviateStore.fromExistingIndex(
      embeddings,
      {
        client: weaviateClient,
        indexName: collectionName,
      }
    );

    docs.forEach((doc) => {
      doc.metadata = { requestId };
    });

    // Insert documents and their embeddings
    await store.addDocuments(docs);

    return { store, filter };
  } catch (error) {
    console.error("Weaviate Vector Store Error:", error);
    throw error;
  }
};
