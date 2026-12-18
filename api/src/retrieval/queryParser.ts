// Sorudan bağlam çıkarımı (kural tabanlı): akademik yıl, dönem, müfredat, bitirme dersi.
// İstemcinin gönderdiği context her zaman önceliklidir (netleştirme cevabı oradan gelir).
// Bilerek dar tutuldu: belirsiz ifadeler ("2021 yönergesi", "yaz" fiili) bağlam üretmez.
import type { CourseCode, Curriculum, QueryContext, Term } from "./recordSelector.ts";

export interface ParsedQuery { context: QueryContext; matched: Partial<Record<keyof QueryContext, string>> }

// Türkçe küçük harfe çevirme (I->ı, İ->i) + şapkasız yazımlar ("ü" yerine "u" yazanlar için kodlar ayrıca).
const lowerTr = (s: string): string => s.replace(/I/g, "ı").replace(/İ/g, "i").toLowerCase();

const YEAR_RE = /\b(20\d{2})\s*[-–/]\s*(20)?(\d{2})\b/;
const TERM_RES: [Term, RegExp][] = [
  // JS'de \b Türkçe harfleri tanımaz: sözcük sınırı \p{L} bakışlarıyla. "güzel" gibi sözcükler eşleşmesin
  // diye ekler açıkça sayılır; "yaz" yalnızca dönem/okul/yarıyıl ile (fiil "yaz-" eşleşmesin).
  ["guz", /(?<!\p{L})güz(?:ün|de|deki|e|ü)?(?!\p{L})/u],
  ["bahar", /(?<!\p{L})bahar(?:da|daki|ın|a|ı)?(?!\p{L})/u],
  ["yaz", /(?<!\p{L})yaz (?:dönem|okul|yarıyıl)/u],
];
const CURRICULUM_RE = /\b(2018|2021)\s*(?:müfredat|girişli|öğretim planı)|müfredat\p{L}*\s*(2018|2021)\b/u;
// "Bitirme II", "Bitirme Projesi 2", "YMÜ414"; II önce denenir (I, II'nin öneki).
const COURSE_RES: [CourseCode, RegExp][] = [
  ["YMU414", /\bymü?\s?414\b|\bymu\s?414\b|bitirme(?: projesi| ödevi)?\s*[-–]?\s*(?:ıı|ii|2)(?![\p{L}\d])/u],
  ["YMU401", /\bymü?\s?401\b|\bymu\s?401\b|bitirme(?: projesi| ödevi)?\s*[-–]?\s*(?:ı|i|1)(?![\p{L}\d])/u],
];

export function parseQuery(question: string): ParsedQuery {
  const q = lowerTr(question);
  const context: QueryContext = {};
  const matched: ParsedQuery["matched"] = {};

  const y = YEAR_RE.exec(q);
  if (y) {
    const start = Number(y[1]);
    const end = Number(`${y[2] ?? String(start).slice(0, 2)}${y[3]}`);
    if (end === start + 1) { context.academicYear = `${start}-${end}`; matched.academicYear = y[0]; }
  }
  for (const [term, re] of TERM_RES) {
    const m = re.exec(q);
    if (m) { context.term = term; matched.term = m[0]; break; }
  }
  const c = CURRICULUM_RE.exec(q);
  if (c) { context.curriculum = (c[1] ?? c[2]) as Curriculum; matched.curriculum = c[0]; }
  for (const [code, re] of COURSE_RES) {
    const m = re.exec(q);
    if (m) { context.course = code; matched.course = m[0]; break; }
  }
  return { context, matched };
}

/** İstemci bağlamı sorudan çıkarılanı ezer. */
export function mergeContext(parsed: QueryContext, client: QueryContext = {}): QueryContext {
  const out: QueryContext = { ...parsed };
  for (const [k, v] of Object.entries(client)) if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  return out;
}
