// GET /api/health: checks that the app can reach MongoDB.

import { connection } from "next/server";
import { getDb } from "@/lib/db";

export async function GET(): Promise<Response> {
  // Wait for a real request: with cacheComponents, a GET handler that reads no request
  // data would otherwise be prerendered at build time and return a frozen result.
  await connection();

  try {
    const db = await getDb();
    await db.command({ ping: 1 });
    return Response.json({ ok: true });
  } catch {
    // No details: driver errors can contain the host or user from the connection string.
    return Response.json({ ok: false, error: "Database connection failed" }, { status: 500 });
  }
}
