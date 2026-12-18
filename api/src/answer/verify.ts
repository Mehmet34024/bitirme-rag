// Alıntı doğrulama (kapsam 6): modelin verdiği her alıntı, işaret ettiği pasajda BİREBİR geçmeli; cevaptaki her tarih
// ve sayı, doğrulanmış bir alıntıda (ya da soruda / varsayımlarda / alıntılanan pasajın başlık-kitle bilgisinde:
// "2026-2027 Güz", "2021 müfredatı" gibi bağlam sayıları) bulunmalı. Biri bile tutmazsa cevap verilmez (quote_verification_failed).
// Normalleştirme yalnızca biçimseldir (Unicode NFC, boşluk, tırnak türü, istemdeki "＜" kaçışı); harf/büyük-küçük harf
// değiştirilmez, kısaltma kabul edilmez.

export interface CitationCheck { passage: string; quote: string; verified: boolean; reason: string }
export interface Verification { ok: boolean; citations: CitationCheck[]; facts: { value: string; supported: boolean }[] }

export const normalize = (s: string): string => s.normalize("NFC")
  .replace(/＜/g, "<")
  .replace(/[‘’‚‛´`]/g, "'").replace(/[“”„‟]/g, '"')
  .replace(/[  -​  　]/g, " ")
  .replace(/\s+/g, " ").trim()
  .replace(/^["'«»\s]+|["'«»\s]+$/g, "");

/**
 * Doğrulanabilir pasaj metni = bölüm başlığının SON kısmı + gövde. Model başlığı da görür (istemde bolum="..."); SSS'de soru
 * metni yalnızca başlıkta durur ve kaynakta cevabın hemen üstündedir (e29: "3) ... tercih edebilir miyim? Hayır! ..." reddediliyordu).
 * Yalnızca son " / " kısmı alınır: önceki kısımlar ayrıştırıcının birleştirdiği üst başlıklardır ("BÖLÜM — ... / MADDE 8"),
 * bu birleşik hâl kaynakta birebir geçmez.
 */
export function verifiableText(section: string | null, text: string): string {
  const heading = section?.split(" / ").at(-1)?.trim();
  return heading ? `${heading}\n${text}` : text;
}

const MIN_QUOTE = 6;
/** Alıntı, tarihin/sayının NEYE ait olduğunu göstermeli: en az bu kadar harfli sözcük (yalnızca "28.12.2026" kanıt değildir). */
const MIN_QUOTE_WORDS = 3;
const letterWords = (s: string): number => s.match(/\p{L}{2,}/gu)?.length ?? 0;

export function verifyAnswer(
  answer: string, citations: readonly { passage: string; quote: string }[], passages: ReadonlyMap<string, string>,
  contextTexts: readonly string[] = [],
): Verification {
  const checks = citations.map(({ passage, quote }) => {
    const q = normalize(quote), text = passages.get(passage);
    let reason = "pasajda birebir geçiyor";
    if (text === undefined) reason = "bilinmeyen pasaj kimliği";
    else if (q.length < MIN_QUOTE) reason = `alıntı çok kısa (< ${MIN_QUOTE})`;
    else if (!normalize(text).includes(q)) reason = "alıntı pasajda geçmiyor";
    else if (letterWords(q) < MIN_QUOTE_WORDS) reason = `alıntı yalnızca sayı/tarih; neye ait olduğunu gösteren sözcük yok (< ${MIN_QUOTE_WORDS})`;
    return { passage, quote, verified: reason === "pasajda birebir geçiyor", reason };
  });
  const verifiedQuotes = checks.filter((c) => c.verified).map((c) => normalize(c.quote));
  const quoteFacts = new Set([...verifiedQuotes, ...contextTexts].flatMap(factKeys));
  const facts = extractFacts(answer).map((f) => ({ value: f.raw, supported: quoteFacts.has(f.key) }));
  const ok = checks.length > 0 && checks.every((c) => c.verified) && facts.every((f) => f.supported);
  return { ok, citations: checks, facts };
}

// --- Cevaptaki tarih ve sayılar -------------------------------------------------------------------------------
// Tarihler kanonik anahtara çevrilir (gün-ay-yıl): "06.11.2026", "6.11.2026", "6 Kasım 2026" aynı tarihtir.
// Yüzde ve diğer sayılar olduğu gibi karşılaştırılır ("%70", "40", "2.72").
const MONTHS = ["ocak", "şubat", "mart", "nisan", "mayıs", "haziran", "temmuz", "ağustos", "eylül", "ekim", "kasım", "aralık"];
const lowerTr = (s: string): string => s.replace(/I/g, "ı").replace(/İ/g, "i").toLowerCase();
// Sonda \b değil (?!\d): model eki kesmesiz yazabiliyor ("17.01.2027dir"); \b ile tarih tanınmayıp "17.01" sayısı
// ayıklanıyor ve doğru cevap reddediliyordu (canlı deneme, 18.12.2026).
const NUM_DATE = /\b(\d{1,2})\s?\.\s?(\d{1,2})\s?\.\s?(\d{4}|\d{2})(?!\d)/g;
const TEXT_DATE = new RegExp(`(?<![\\p{L}\\d])(\\d{1,2})\\s+(${MONTHS.join("|")})\\s+(\\d{4})(?![\\d])`, "gu");
const PERCENT = /%\s?(\d+(?:[.,]\d+)?)/g;
const NUMBER = /(?<![\p{L}\d.,%])(\d+(?:[.,]\d+)?)(?![\d])/gu;

interface Fact { raw: string; key: string }
const dateKey = (d: string, m: string, y: string): string =>
  `tarih:${Number(d)}-${Number(m)}-${y.length === 2 ? "20" + y : y}`;

export function extractFacts(text: string): Fact[] {
  const t = lowerTr(normalize(text));
  const facts: Fact[] = [];
  let rest = t;
  for (const m of t.matchAll(NUM_DATE)) { facts.push({ raw: m[0], key: dateKey(m[1]!, m[2]!, m[3]!) }); rest = rest.replace(m[0], " "); }
  for (const m of t.matchAll(TEXT_DATE)) {
    facts.push({ raw: m[0], key: dateKey(m[1]!, String(MONTHS.indexOf(m[2]!) + 1), m[3]!) }); rest = rest.replace(m[0], " ");
  }
  for (const m of rest.matchAll(PERCENT)) { facts.push({ raw: m[0], key: `sayı:${m[1]!.replace(",", ".")}` }); rest = rest.replace(m[0], " "); }
  for (const m of rest.matchAll(NUMBER)) facts.push({ raw: m[0], key: `sayı:${m[1]!.replace(",", ".")}` });
  return facts;
}

const factKeys = (quote: string): string[] => extractFacts(quote).map((f) => f.key);
