import { getStore } from "@netlify/blobs";
import { randomBytes, randomInt, randomUUID, scryptSync, createHmac, timingSafeEqual } from "node:crypto";

const open = (name) => getStore({ name, consistency: "strong" });
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const hash = (pw, salt) => scryptSync(pw, salt, 32).toString("hex");
const bad = (status) => new Response("Error", { status });
const cleanId = (v) => {
  const s = String(v || "").trim().toLowerCase();
  if (s.includes("@")) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 100 ? s : "";
  const n = s.replace(/\D/g, "");
  return n.length >= 7 && n.length <= 15 ? n : "";
};
const TYPES = { "image/jpeg": 1, "image/png": 1, "application/pdf": 1 };

export default async (req) => {
  const admin = process.env.ADMIN_KEY;
  if (req.method !== "POST" || !admin) return bad(405);
  const b = (await req.json().catch(() => null)) || {};
  const id = cleanId(b.id);
  const users = open("users"), files = open("files"), owners = open("owners");
  const sign = (s) => createHmac("sha256", "session:" + admin).update(s).digest("hex");
  const setPassword = (u, pw) => { u.salt = randomBytes(16).toString("hex"); u.hash = hash(pw, u.salt); };
  const session = (u, key) => { const exp = Date.now() + 30 * 864e5; return Response.json({ id: key, token: exp + "." + sign(`${key}.${exp}.${u.salt}`) }); };

  // ---- الإدارة ----
  if (b.action === "add" || b.action === "reset") {
    if (!same(req.headers.get("x-admin-key") || "", admin)) return bad(403);
    const no = String(b.no || "").slice(0, 20);
    const who = b.action === "add" ? await owners.get(no) : id;
    const user = who && (await users.get(who, { type: "json" }));
    if (!user) return bad(404);
    let password;
    if (b.action === "reset") { password = String(randomInt(10000000, 99999999)); setPassword(user, password); }
    else {
      const m = /^data:([^;]+);base64,(.+)$/.exec(String(b.file || ""));
      if (!m || !TYPES[m[1]] || m[2].length > 5_500_000) return bad(400);
      const doc = randomUUID();
      await files.set(doc, m[2]);
      user.docs.push({ id: doc, no, type: m[1], title: String(b.title || "وثيقة").slice(0, 80), at: new Date().toISOString() });
    }
    await users.setJSON(who, user);
    return Response.json({ id: who, password });
  }

  // ---- العميل ----
  if (!id) return bad(400);
  const pw = String(b.password || "");
  const pending = open("pending");
  if (b.action === "register") {
    if (!id.includes("@") || pw.length < 8) return bad(400);
    if (await users.get(id)) return bad(409);
    const old = await pending.get(id, { type: "json" });
    if (old && Date.now() - old.sent < 60000) return bad(429);
    const code = String(randomInt(100000, 1000000));
    const draft = { name: String(b.name || "").slice(0, 80), docs: [] };
    setPassword(draft, pw);
    const mail = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + process.env.RESEND_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: `Gabooye <${process.env.MAIL_FROM}>`,
        to: [id],
        subject: "Gabooye: " + code,
        text: `رمز التحقق: ${code}\nKoodhka xaqiijinta: ${code}\nYour code: ${code}\n\n10 min`
      })
    }).catch(() => null);
    if (!mail?.ok) return bad(502);
    await pending.setJSON(id, { draft, code: sign(id + code), sent: Date.now(), tries: 0 });
    return Response.json({ sent: true });
  }
  if (b.action === "verify") {
    const p = await pending.get(id, { type: "json" });
    if (!p || Date.now() - p.sent > 600000 || p.tries >= 5) return bad(410);
    if (!same(sign(id + String(b.code || "").trim()), p.code)) {
      await pending.setJSON(id, { ...p, tries: p.tries + 1 });
      return bad(401);
    }
    const { modified } = await users.setJSON(id, p.draft, { onlyIfNew: true });
    await pending.delete(id);
    return modified ? session(p.draft, id) : bad(409);
  }
  const user = await users.get(id, { type: "json" });
  if (b.action === "login") return user && same(hash(pw, user.salt), user.hash) ? session(user, id) : bad(401);
  const [exp, mac] = String(b.token || "").split(".");
  if (!user || !(Number(exp) > Date.now()) || !same(String(mac || ""), sign(`${id}.${exp}.${user.salt}`))) return bad(401);
  if (b.action === "me") {
    const mine = (await open("myorders").get(id, { type: "json" })) || [];
    const orders = await Promise.all(mine.map(async (no) => ({ no,
      state: (await open("approved").get(no)) ? "approved" : (await open("rejected").get(no)) ? "rejected" : "review" })));
    return Response.json({ name: user.name, docs: user.docs, orders }, { headers: { "Cache-Control": "no-store" } });
  }
  if (b.action === "file") {
    const doc = user.docs.find((d) => d.id === b.doc);
    const data = doc && (await files.get(doc.id));
    if (!data) return bad(404);
    return new Response(Buffer.from(data, "base64"), { headers: { "Content-Type": doc.type, "Cache-Control": "no-store" } });
  }
  return bad(400);
};
export const config = { path: "/api/account", rateLimit: { windowSize: 60, windowLimit: 15, aggregateBy: ["ip", "domain"] } };
