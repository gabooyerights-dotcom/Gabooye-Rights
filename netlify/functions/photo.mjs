import { getStore } from "@netlify/blobs";
import { createHmac } from "node:crypto";

const open = (name) => getStore({ name, consistency: "strong" });

// يتأكد من جلسة العضو
async function member(id, token) {
  const [exp, mac] = String(token || "").split(".");
  const user = id && (await open("users").get(String(id), { type: "json" }));
  return !!user && Number(exp) > Date.now() &&
    createHmac("sha256", "session:" + process.env.ADMIN_KEY).update(`${id}.${exp}.${user.salt}`).digest("hex") === mac;
}

// صورة العضوية: يشوفها صاحبها واللجنة فقط
export default async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const { no, id, token, img, replace } = (await req.json().catch(() => null)) || {};
  if (!/^GB-(MD|MB|HW|YB|TM)(\d{3,6}|-(MB|FReg|BC|MC|DC|GC)\d{2,6})$/.test(no || "")) return new Response("Bad data", { status: 400 });
  const store = open("photos");
  const out = async (key) => Response.json({ img: (key && (await store.get(key))) || "" }, { headers: { "Cache-Control": "no-store" } });
  const admin = process.env.ADMIN_KEY;
  if (admin && req.headers.get("x-admin-key") === admin) {
    const owner = await open("owners").get(no);
    return out(owner ? `${no}/${owner}` : (await store.list({ prefix: no + "/" })).blobs[0]?.key);
  }
  if (!(await member(id, token))) return new Response("Unauthorized", { status: 401 });
  const key = `${no}/${id}`;
  if (img !== undefined) {
    if (typeof img !== "string" || img.length > 200000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(img))
      return new Response("Bad image", { status: 400 });
    await store.set(key, img, replace ? {} : { onlyIfNew: true });
  }
  return out(key);
};
export const config = { path: "/api/photo", rateLimit: { windowSize: 60, windowLimit: 100, aggregateBy: ["ip", "domain"] } };
