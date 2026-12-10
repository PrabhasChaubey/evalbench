// MongoDB access. SERVER ONLY: this file reads MONGODB_URI, so import it only from server code.

import { MongoClient, type Db } from "mongodb";

const DB_NAME = "evalbench";

// Keep the connecting client on globalThis so it is reused. In development Next.js reloads
// modules on every edit, which would otherwise open a new connection pool each time.
const globalForMongo = globalThis as typeof globalThis & {
  _evalbenchMongoClient?: Promise<MongoClient>;
};

// Connect once and share the client. A failed attempt is forgotten so the next call retries.
function getClient(): Promise<MongoClient> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("Missing environment variable MONGODB_URI. Set it in .env.local.");
  }

  if (!globalForMongo._evalbenchMongoClient) {
    // Fail within 10s instead of the driver's default 30s when the server is unreachable.
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10_000 });
    globalForMongo._evalbenchMongoClient = client.connect().catch((err: unknown) => {
      globalForMongo._evalbenchMongoClient = undefined;
      throw err;
    });
  }
  return globalForMongo._evalbenchMongoClient;
}

// The "evalbench" database, using the shared connection.
export async function getDb(): Promise<Db> {
  const client = await getClient();
  return client.db(DB_NAME);
}
