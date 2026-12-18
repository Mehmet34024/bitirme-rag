// Dönem kapsamı + belge geçerliliği (erişimde "önce metaveri filtresi" adımı). Saf modül: DB'ye dokunmaz,
// belge listesi dışarıdan verilir; her belge için tutuldu/elendi kararı ve nedeni iz olarak döner.
//
// Kurallar (Gün 4, Mehmet onayı 16.12.2026):
// 1) Kapsam (akademik yıl + dönem): soruda/bağlamda açıkça verildiyse o; verilmediyse bugün geçerli olan
//    dönem. "Bugün geçerli dönem" YALNIZCA status=guncel, dönemi dolu ve geçerlilik aralığı İKİ UCU DA belli
//    belgelerden türetilir: validUntil=null olan dönemlik belge süresiz geçerli SAYILMAZ (Gün 2 notu).
// 2) Dönemlik belge (academicYear dolu): yıl/dönem kapsamla eşleşmeli. Eski sürüm, aynı tür+yıl+dönemde
//    güncel bir belge varsa her zaman elenir (sürüm çatışması); yoksa yalnızca dönem açıkça sorulduysa tutulur.
// 3) Dönemsiz belge (mevzuat, SSS): yalnızca güncel ve bugün yürürlükte olan tutulur.
import type { QueryContext, Term } from "./recordSelector.ts";

export interface DocumentMeta {
  id: string;
  title: string;
  url: string;
  docType: string;
  status: "guncel" | "eski";
  academicYear: string | null;
  term: Term | null;
  validFrom: string | null;   // YYYY-MM-DD
  validUntil: string | null;
}

export interface Scope {
  academicYear: string | null;   // null: dönem kısıtı yok (ör. hiç dönemlik belge geçerli değil)
  term: Term | null;             // null: yılın tamamı
  explicit: boolean;             // kullanıcı dönemi açıkça verdi mi
}

export interface DocumentDecision { documentId: string; kept: boolean; reason: string }

const TERM_LABELS: Record<Term, string> = { guz: "Güz", bahar: "Bahar", yaz: "Yaz" };
export const scopeLabel = (s: Scope): string =>
  s.academicYear === null ? "dönem kısıtı yok" : `${s.academicYear}${s.term ? " " + TERM_LABELS[s.term] : ""}`;

const within = (day: string, from: string | null, until: string | null): boolean =>
  (from === null || from <= day) && (until === null || day <= until);

/** Bağlamdan kapsamı çıkarır; dönem verilmediyse bugünün dönemi varsayılır ve varsayım yazılır. */
export function resolveScope(
  context: QueryContext, documents: readonly DocumentMeta[], today: string,
): { scope: Scope; assumptions: string[] } {
  const assumptions: string[] = [];
  const current = documents.filter((d) =>
    d.status === "guncel" && d.academicYear !== null && d.term !== null &&
    d.validFrom !== null && d.validUntil !== null && within(today, d.validFrom, d.validUntil));
  const terms = [...new Set(current.map((d) => `${d.academicYear}|${d.term}`))].sort();
  const [curYear, curTerm] = terms.length === 1 ? terms[0]!.split("|") as [string, Term] : [null, null];

  if (context.academicYear !== undefined) {
    return { scope: { academicYear: context.academicYear, term: context.term ?? null, explicit: true }, assumptions };
  }
  if (context.term !== undefined) {
    // Yalnızca dönem adı verildi ("bahar"): içinde bulunulan akademik yıl esas alınır.
    const year = curYear ?? yearOf(today);
    assumptions.push(`Akademik yıl belirtilmediği için ${year} esas alındı.`);
    return { scope: { academicYear: year, term: context.term, explicit: true }, assumptions };
  }
  if (curYear === null) {
    assumptions.push(terms.length > 1
      ? `Bugün birden fazla dönem geçerli görünüyor (${terms.join(", ")}); dönem kısıtı uygulanmadı.`
      : "Bugün geçerli dönemlik belge yok; dönem kısıtı uygulanmadı.");
    return { scope: { academicYear: null, term: null, explicit: false }, assumptions };
  }
  const scope: Scope = { academicYear: curYear, term: curTerm, explicit: false };
  assumptions.push(`Dönem belirtilmediği için ${scopeLabel(scope)} (güncel) esas alındı.`);
  return { scope, assumptions };
}

/** Akademik yıl, Eylül başında değişir (Güz yarıyılı Eylül'de başlar). */
export function yearOf(day: string): string {
  const y = Number(day.slice(0, 4));
  return Number(day.slice(5, 7)) >= 9 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}

export function decideDocuments(
  documents: readonly DocumentMeta[], scope: Scope, today: string,
): DocumentDecision[] {
  return documents.map((d) => ({ documentId: d.id, ...decide(d, documents, scope, today) }));
}

function decide(d: DocumentMeta, all: readonly DocumentMeta[], scope: Scope, today: string):
  { kept: boolean; reason: string } {
  if (d.academicYear === null) {
    if (d.status === "eski") return { kept: false, reason: "eski sürüm (mevzuat/genel belge)" };
    if (!within(today, d.validFrom, d.validUntil)) return { kept: false, reason: "bugün yürürlükte değil" };
    return { kept: true, reason: "dönemden bağımsız, güncel" };
  }
  if (scope.academicYear !== null && d.academicYear !== scope.academicYear)
    return { kept: false, reason: `farklı akademik yıl (${d.academicYear})` };
  if (scope.term !== null && d.term !== null && d.term !== scope.term)
    return { kept: false, reason: `farklı dönem (${d.term})` };
  if (d.status === "eski") {
    const newer = all.find((o) => o.status === "guncel" && o.docType === d.docType &&
      o.academicYear === d.academicYear && o.term === d.term);
    if (newer) return { kept: false, reason: `eski sürüm; yerine geçen: ${newer.id}` };
    if (!scope.explicit) return { kept: false, reason: "eski belge; dönem açıkça sorulmadı" };
    return { kept: true, reason: "eski dönem açıkça soruldu" };
  }
  if (d.validFrom !== null && today < d.validFrom && !scope.explicit)
    return { kept: false, reason: `henüz yürürlükte değil (${d.validFrom})` };
  if (d.validUntil === null) return { kept: true, reason: "dönem eşleşti; geçerlilik bitişi belgede yok (uyarı)" };
  if (today > d.validUntil) return { kept: true, reason: `dönem eşleşti; takvimi ${d.validUntil} tarihinde bitti` };
  return { kept: true, reason: "dönem eşleşti, güncel" };
}
