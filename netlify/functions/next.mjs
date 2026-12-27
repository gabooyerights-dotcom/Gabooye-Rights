import { getStore } from "@netlify/blobs";
const PRE = { "Muuse Dhariyo": "MD", Madhibaan: "MB", Hawle: "HW", Yibir: "YB", Tumaal: "TM" };
export default async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const { branch } = await req.json().catch(() => ({}));
  const p = PRE[branch];
  if (!p) return new Response("Bad branch", { status: 400 });
  const store = getStore({ name: "seq", consistency: "strong" });
  for (let i = 0; i < 20; i++) {
    const cur = await store.getWithMetadata(p, { type: "json" });
    const n = (cur?.data?.n || 0) + 1;
    const res = await store.setJSON(p, { n }, cur ? { onlyIfMatch: cur.etag } : { onlyIfNew: true });
    if (res.modified) return Response.json({ no: "GB-" + p + String(n).padStart(3, "0") });
  }
  return new Response("Busy", { status: 503 });
};
export const config = { path: "/api/next", rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ["ip", "domain"] } };
