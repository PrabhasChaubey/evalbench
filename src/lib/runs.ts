// Saving and reading runs and their results in MongoDB. SERVER ONLY (uses the database connection).

import { ObjectId, type WithId } from "mongodb";
import { getDb } from "@/lib/db";
import type { ResultRecord, RunRecord } from "@/lib/types";
import { variants } from "@/lib/variants";

// How a run is stored: MongoDB's _id takes the place of `id`.
type RunDoc = Omit<RunRecord, "id">;

// The runs collection.
async function runsCollection() {
  const db = await getDb();
  return db.collection<RunDoc>("runs");
}

// The results collection.
async function resultsCollection() {
  const db = await getDb();
  return db.collection<ResultRecord>("results");
}

// Turn a stored document into a RunRecord with a string id.
function toRunRecord(doc: WithId<RunDoc>): RunRecord {
  const { _id, ...rest } = doc;
  return { id: _id.toHexString(), ...rest };
}

// A run id is valid only if it is a 24-character hex string (a MongoDB ObjectId).
export function isValidRunId(runId: unknown): runId is string {
  return typeof runId === "string" && /^[0-9a-f]{24}$/i.test(runId);
}

function toObjectId(runId: string): ObjectId | null {
  return isValidRunId(runId) ? new ObjectId(runId) : null;
}

// Save a new run for the given tasks, with a copy of the current prompt variants.
// If customPrompt is given (already validated by the caller), it replaces Variant B's system
// prompt in this run's copy and B is labelled "Custom", so the run records exactly what was used.
export async function createRun(taskIds: string[], customPrompt?: string): Promise<RunRecord> {
  const runVariants = variants.map((v) =>
    customPrompt !== undefined && v.id === "B" ? { id: v.id, name: "Custom", systemPrompt: customPrompt } : { ...v },
  );
  const doc: RunDoc = {
    createdAt: new Date().toISOString(),
    model: process.env.GEMINI_MODEL || "unknown",
    variants: runVariants,
    taskIds: [...taskIds],
    status: "running",
    seeded: false,
  };
  const runs = await runsCollection();
  // Insert a copy: the driver adds `_id` to the object it is given, and we return `id` instead.
  const { insertedId } = await runs.insertOne({ ...doc });
  return { id: insertedId.toHexString(), ...doc };
}

// The 50 most recent runs, newest first.
export async function listRuns(): Promise<RunRecord[]> {
  const runs = await runsCollection();
  const docs = await runs.find().sort({ createdAt: -1, _id: -1 }).limit(50).toArray();
  return docs.map(toRunRecord);
}

// One run by id, or null if the id is invalid or no such run exists.
export async function getRun(runId: string): Promise<RunRecord | null> {
  const _id = toObjectId(runId);
  if (!_id) return null;
  const runs = await runsCollection();
  const doc = await runs.findOne({ _id });
  return doc ? toRunRecord(doc) : null;
}

// A run and all its saved results, or null if the id is invalid or no such run exists.
export async function getRunWithResults(
  runId: string,
): Promise<{ run: RunRecord; results: ResultRecord[] } | null> {
  const run = await getRun(runId);
  if (!run) return null;
  const results = await resultsCollection();
  // Leave out MongoDB's _id so each item is exactly a ResultRecord.
  const docs = await results
    .find({ runId: run.id }, { projection: { _id: 0 } })
    .sort({ createdAt: 1 })
    .toArray();
  return { run, results: docs as ResultRecord[] };
}

// Save one result. Saving the same runId + taskId + variantId again replaces it (no duplicates).
export async function saveResult(result: ResultRecord): Promise<void> {
  const results = await resultsCollection();
  // Harmless if the index already exists; it makes duplicates impossible even under races.
  await results.createIndex({ runId: 1, taskId: 1, variantId: 1 }, { unique: true });

  const key = { runId: result.runId, taskId: result.taskId, variantId: result.variantId };
  await results.replaceOne(key, { ...result }, { upsert: true });

  // The run is finished once every task has a result under every variant it was created with.
  // Because saving the same result twice replaces it, the count only reaches this number once
  // all distinct task/variant pairs are saved.
  const run = await getRun(result.runId);
  if (!run || run.status === "done") return;
  const count = await results.countDocuments({ runId: run.id });
  if (count === run.taskIds.length * run.variants.length) {
    const runs = await runsCollection();
    await runs.updateOne({ _id: new ObjectId(run.id) }, { $set: { status: "done" } });
  }
}
