import { getStore } from "@netlify/blobs";
export default async (req) => {
  const store = getStore({ name: "approved", consistency: "strong" });
  if (req.method === "GET") {
    const no = new URL(req.url).searchParams.get("no") || "";
    const rec = no ? await store.get(no, { type: "json" }) : null;
    return Response.json({ rec });
  }
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const { key, no, name, type } = await req.json().catch(() => ({}));
  if (!process.env.ADMIN_KEY || key !== process.env.ADMIN_KEY) return new Response("Wrong key", { status: 401 });
  if (!/^GB-[A-Z]{2}\d{3,}$/.test(no || "") || !name) return new Response("Bad data", { status: 400 });
  await store.setJSON(no, { name, type, date: new Date().toISOString().slice(0, 10) });
  return Response.json({ ok: true });
};
export const config = { path: "/api/verify", rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ["ip", "domain"] } };
