import { getStore } from "@netlify/blobs";
import { createHmac } from "node:crypto";

// يتأكد إن صاحب الطلب مسجل دخول
async function signedIn(raw) {
  try {
    const { id, token } = JSON.parse(raw);
    const [exp, mac] = String(token).split(".");
    const user = await getStore({ name: "users", consistency: "strong" }).get(id, { type: "json" });
    return !!user && Number(exp) > Date.now() && createHmac("sha256", "session:" + process.env.ADMIN_KEY).update(`${id}.${exp}.${user.salt}`).digest("hex") === mac;
  } catch { return false; }
}
const PRE = { "Muuse Dhariyo": "MD", Madhibaan: "MB", Hawle: "HW", Yibir: "YB", Tumaal: "TM" };
export default async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const { branch, session } = await req.json().catch(() => ({}));
  if (!(await signedIn(session))) return new Response("Sign in first", { status: 401 });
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
