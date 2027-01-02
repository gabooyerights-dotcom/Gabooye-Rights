import { getStore } from "@netlify/blobs";
import { createHmac } from "node:crypto";

const open = (name) => getStore({ name, consistency: "strong" });

// يربط الطلب بحساب صاحبه
async function link(no, raw) {
  const { id, token } = JSON.parse(raw);
  const [exp, mac] = String(token).split(".");
  const user = await open("users").get(id, { type: "json" });
  if (!user || !(Number(exp) > Date.now()) || createHmac("sha256", "session:" + process.env.ADMIN_KEY).update(`${id}.${exp}.${user.salt}`).digest("hex") !== mac) return;
  const { modified } = await open("owners").set(no, id, { onlyIfNew: true });
  if (!modified) return;
  const mine = (await open("myorders").get(id, { type: "json" })) || [];
  await open("myorders").setJSON(id, [...mine, no]);
}

// يشتغل تلقائياً من Netlify بعد كل طلب يوصل من النموذج
export default {
  async formSubmitted(event) {
    const d = event.data || {};
    const no = String(d.number || "").trim();
    if (!/^GB-(MD|MB|HW|YB|TM)(\d{3,6}|-(MB|FReg|BC|MC|DC|GC)\d{2,6})$/.test(no)) return;
    try { await link(no, d.session); } catch {}
    const cut = (v, n) => String(v || "").slice(0, n);
    let name = "";
    try { name = JSON.parse(decodeURIComponent(String(d.link).split("#d=")[1])).v[1]; } catch {}
    await getStore({ name: "details", consistency: "strong" }).setJSON(no, {
      name: cut(name, 80),
      mode: cut(d.type, 1),
      details: cut(d.details, 1500),
      link: cut(d.link, 8000),
      at: new Date().toISOString()
    }, { onlyIfNew: true });
  }
};
