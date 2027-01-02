import { getStore } from "@netlify/blobs";

const TYPES = { f: "سجل عائلة GABOOYE", k: "بطاقة عضوية", b: "إفادة ميلاد قبلية", m: "إفادة زواج قبلية", d: "إفادة وفاة قبلية", c: "شهادة حسن سيرة وسلوك" };
const TITLES = [
  { so: "Xubin", ar: "عضو", en: "Member" },
  { so: "Xubin Aasaasi", ar: "عضو مؤسس", en: "Founding Member" },
  { so: "Xubin Sharaf", ar: "عضو شرف", en: "Honorary Member" },
  { so: "Mutadawac", ar: "متطوع", en: "Volunteer" },
  { so: "Wakiil", ar: "ممثل", en: "Representative" },
  { so: "Wakiilka Dhallinyarada", ar: "ممثل الشباب", en: "Youth Representative" },
  { so: "Wakiilka Haweenka", ar: "ممثلة النساء", en: "Women’s Representative" },
  { so: "Isku-duwe", ar: "منسق", en: "Coordinator" },
  { so: "Afhayeen", ar: "المتحدث الرسمي", en: "Spokesperson" },
  { so: "La-taliye", ar: "مستشار", en: "Advisor" },
  { so: "Xubin Guddi", ar: "عضو اللجنة", en: "Committee Member" },
  { so: "Khasnaji", ar: "أمين الصندوق", en: "Treasurer" },
  { so: "Xoghaye", ar: "أمين السر", en: "Secretary" },
  { so: "Xoghayaha Guud", ar: "الأمين العام", en: "Secretary General" },
  { so: "Guddoomiye Ku-xigeen", ar: "نائب الرئيس", en: "Vice Chairperson" },
  { so: "Guddoomiye", ar: "رئيس اللجنة", en: "Chairperson" },
  { so: "Oday", ar: "وجيه", en: "Elder" },
  { so: "Oday Dhaqameed", ar: "شيخ قبيلة", en: "Traditional Elder" },
  { so: "Caaqil", ar: "عاقل", en: "Caaqil" },
  { so: "Nabadoon", ar: "رجل الصلح", en: "Peace Elder" },
  { so: "Suldaan", ar: "سلطان", en: "Sultan" },
  { so: "Ugaas", ar: "أوغاس", en: "Ugaas" },
  { so: "Garaad", ar: "غراد", en: "Garaad" },
  { so: "Boqor", ar: "بوقور (ملك القبيلة)", en: "Boqor" },
  { so: "Malaaq", ar: "ملاق", en: "Malaaq" },
  { so: "Imaam", ar: "إمام", en: "Imam" },
  { so: "Sheekh", ar: "شيخ علم", en: "Sheikh" },
];
const clean = (t) => {
  if (!t || typeof t !== "object") return null;
  const v = {};
  for (const l of ["ar", "so", "en"]) v[l] = String(t[l] || "").trim().slice(0, 40);
  const any = v.ar || v.so || v.en;
  return any ? { ar: v.ar || any, so: v.so || any, en: v.en || any } : null;
};
const open = (name) => getStore({ name, consistency: "strong" });

export default async (req) => {
  const key = process.env.ADMIN_KEY;
  if (!key || req.headers.get("x-admin-key") !== key) return new Response("Forbidden", { status: 403 });
  const details = open("details"), approved = open("approved"), rejected = open("rejected");

  if (req.method === "POST") {
    const { no, state, title } = (await req.json().catch(() => null)) || {};
    const t = clean(title);
    if (!/^GB-[A-Z]{2}(\d{3,6}|-(MB|FReg|BC|MC|DC|GC)\d{2,6})$/.test(no || "")) return new Response("Bad data", { status: 400 });
    // تغيير المسمى فقط
    if (!state && t) {
      await open("titles").setJSON(no, t);
      return Response.json({ ok: true });
    }
    if (!["approved", "review", "rejected"].includes(state)) return new Response("Bad data", { status: 400 });
    const [d, a] = await Promise.all([details.get(no, { type: "json" }), approved.get(no, { type: "json" })]);
    const info = { ...(d || {}), name: a?.name || d?.name, type: a?.type || TYPES[d?.mode] || d?.type, date: a?.date || d?.date };
    if (state === "approved") {
      if (!info.name || !info.type) return new Response("Open the form to approve", { status: 409 });
      await approved.setJSON(no, { name: info.name, type: info.type, date: info.date || new Date().toISOString().slice(0, 10) });
      await rejected.delete(no);
      if (t) await open("titles").setJSON(no, t);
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
    const [title, owner] = await Promise.all([open("titles").get(no, { type: "json" }), open("owners").get(no)]);
    // هل انرفعت وثيقة هذا الطلب لحساب العضو؟
    const user = owner && (await open("users").get(owner, { type: "json" }));
    const uploaded = !!user?.docs?.some((x) => x.no === no);
    return {
      no, title, owner, uploaded, mode: d?.mode, state: done.has(no) ? "approved" : no_.has(no) ? "rejected" : "review",
      name: a?.name || d?.name, type: a?.type || TYPES[d?.mode] || d?.type,
      details: d?.details, link: d?.link, at: d?.at || a?.date || d?.date
    };
  }));
  rows.sort((x, y) => String(y.at || "").localeCompare(String(x.at || "")));
  return Response.json({ rows: rows.slice(0, 200), titles: TITLES }, { headers: { "Cache-Control": "no-store" } });
};
export const config = { path: "/api/list", rateLimit: { windowSize: 60, windowLimit: 30, aggregateBy: ["ip", "domain"] } };
