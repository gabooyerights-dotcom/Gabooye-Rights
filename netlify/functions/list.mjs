import { getStore } from "@netlify/blobs";

export default async (req) => {
  const key = process.env.ADMIN_KEY;
  if (!key || req.headers.get("x-admin-key") !== key) return new Response("Forbidden", { status: 403 });
  const details = getStore({ name: "details", consistency: "strong" });
  const approved = getStore({ name: "approved", consistency: "strong" });
  const [a, b] = await Promise.all([details.list({ prefix: "GB-" }), approved.list({ prefix: "GB-" })]);
  const done = new Set(b.blobs.map((x) => x.key));
  const all = [...new Set([...a.blobs, ...b.blobs].map((x) => x.key))];
  const rows = await Promise.all(all.map(async (no) => {
    const [d, r] = await Promise.all([details.get(no, { type: "json" }), done.has(no) ? approved.get(no, { type: "json" }) : null]);
    return { no, state: done.has(no) ? "approved" : "review", name: r?.name, details: d?.details, link: d?.link, at: d?.at || r?.date };
  }));
  rows.sort((x, y) => String(y.at || "").localeCompare(String(x.at || "")));
  return Response.json({ rows: rows.slice(0, 200) }, { headers: { "Cache-Control": "no-store" } });
};
export const config = { path: "/api/list", rateLimit: { windowSize: 60, windowLimit: 20, aggregateBy: ["ip", "domain"] } };
