import { getStore } from "@netlify/blobs";
export default async (req) => {
  if (req.method !== "GET") return new Response("Method not allowed", { status: 405 });
  const no = (new URL(req.url).searchParams.get("no") || "").trim().toUpperCase();
  const m = /^GB-(MD|MB|HW|YB|TM)(\d{3,6})$/.exec(no);
  if (!m) return Response.json({ state: "none" });
  const rec = await getStore({ name: "approved", consistency: "strong" }).get(no, { type: "json" });
  if (rec) return Response.json({ state: "approved", date: rec.date });
  if (await getStore({ name: "rejected", consistency: "strong" }).get(no)) return Response.json({ state: "rejected" });
  const seq = await getStore({ name: "seq", consistency: "strong" }).get(m[1], { type: "json" });
  const n = Number(m[2]);
  return Response.json({ state: seq && n >= 1 && n <= seq.n ? "review" : "none" });
};
export const config = { path: "/api/status", rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ["ip", "domain"] } };
