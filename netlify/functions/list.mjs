import { getStore } from "@netlify/blobs";

const TYPES = { f: "سجل عائلة GABOOYE", k: "بطاقة عضوية", b: "إفادة ميلاد قبلية", m: "إفادة زواج قبلية", d: "إفادة وفاة قبلية", c: "شهادة حسن سيرة وسلوك" };
const open = (name) => getStore({ name, consistency: "strong" });

export default async (req) => {
  const key = process.env.ADMIN_KEY;
  if (!key || req.headers.get("x-admin-key") !== key) return new Response("Forbidden", { status: 403 });
  const details = open("details"), approved = open("approved"), rejected = open("rejected");

  if (req.method === "POST") {
    const { no, state } = (await req.json().catch(() => null)) || {};
    if (!/^GB-[A-Z]{2}\d{3,6}$/.test(no || "") || !["approved", "review", "rejected"].includes(state))
      return new Response("Bad data", { status: 400 });
    const [d, a] = await Promise.all([details.get(no, { type: "json" }), approved.get(no, { type: "json" })]);
    const info = { ...(d || {}), name: a?.name || d?.name, type: a?.type || TYPES[d?.mode] || d?.type, date: a?.date || d?.date };
    if (state === "approved") {
      if (!info.name || !info.type) return new Response("Open the form to approve", { status: 409 });
      await approved.setJSON(no, { name: info.name, type: info.type, date: info.date || new Date().toISOString().slice(0, 10) });
      await rejected.delete(no);
    } else {
      await details.setJSON(no, info);
      await approved.delete(no);
      if (state === "rejected") await rejected.setJSON(no, { at: new Date().toISOString() });
      else await rejected.delete(no);
    }
    return Response.json({ ok: true });
  }

  const lists = await Promise.all([details, approved, rejected].map((s) => s.list({ prefix: "GB-" })));
  const [, done, no_] = lists.map((l) => new Set(l.blobs.map((x) => x.key)));
  const all = [...new Set(lists.flatMap((l) => l.blobs.map((x) => x.key)))];
  const rows = await Promise.all(all.map(async (no) => {
    const [d, a] = await Promise.all([details.get(no, { type: "json" }), done.has(no) ? approved.get(no, { type: "json" }) : null]);
    return {
      no, state: done.has(no) ? "approved" : no_.has(no) ? "rejected" : "review",
      name: a?.name || d?.name, type: a?.type || TYPES[d?.mode] || d?.type,
      details: d?.details, link: d?.link, at: d?.at || a?.date || d?.date
    };
  }));
  rows.sort((x, y) => String(y.at || "").localeCompare(String(x.at || "")));
  return Response.json({ rows: rows.slice(0, 200) }, { headers: { "Cache-Control": "no-store" } });
};
export const config = { path: "/api/list", rateLimit: { windowSize: 60, windowLimit: 30, aggregateBy: ["ip", "domain"] } };
