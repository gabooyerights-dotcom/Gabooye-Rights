import { getStore } from "@netlify/blobs";

// يشتغل تلقائياً من Netlify بعد كل طلب يوصل من النموذج
export default {
  async formSubmitted(event) {
    const d = event.data || {};
    const no = String(d.number || "").trim().toUpperCase();
    if (!/^GB-(MD|MB|HW|YB|TM)\d{3,6}$/.test(no)) return;
    const cut = (v, n) => String(v || "").slice(0, n);
    await getStore({ name: "details", consistency: "strong" }).setJSON(no, {
      details: cut(d.details, 1500),
      link: cut(d.link, 8000),
      at: new Date().toISOString()
    }, { onlyIfNew: true });
  }
};
