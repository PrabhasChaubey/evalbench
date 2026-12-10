// GET /api/runs/[id]: one run with all its saved results.

import { getRunWithResults } from "@/lib/runs";

export async function GET(_request: Request, ctx: RouteContext<"/api/runs/[id]">): Promise<Response> {
  const { id } = await ctx.params;
  try {
    const data = await getRunWithResults(id);
    if (!data) return Response.json({ error: "Run not found" }, { status: 404 });
    return Response.json(data);
  } catch {
    // Generic message: driver errors can contain connection details.
    return Response.json({ error: "Database error" }, { status: 500 });
  }
}
