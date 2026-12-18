// Metaveri + geçerlilik tabanlı kayıt seçimi (pilot).
// Erişim katmanındaki "önce metaveri filtresi" adımının ilk hali; üç durumlu çıktı üretir
// ve her kaydın neden seçildiğini/elendiğini iz olarak döndürür.

export type Term = "guz" | "bahar" | "yaz";
export type Curriculum = "2021" | "2018";
export type CourseCode = "YMU401" | "YMU414";

export interface QueryContext {
  academicYear?: string;
  term?: Term;
  curriculum?: Curriculum;
  course?: CourseCode;
}

export interface SourceDocument {
  id: string;
  title: string;
  url: string;
  status: "guncel" | "eski";
  academicYear: string | null;
  term: Term | null;
  curricula: string[];
  validFrom: string | null; // YYYY-MM-DD
  validUntil: string | null;
}

export interface CalendarRecord {
  id: string;
  documentId: string;
  event: string;
  academicYear: string;
  term: Term;
  curriculum: Curriculum;
  course: CourseCode | null;
  date: string;
  section: string;
  quote: string;
}

export type ContextField = keyof QueryContext;

export interface TraceEntry {
  recordId: string;
  kept: boolean;
  reason: string;
}

export interface ClarificationOption {
  field: ContextField;
  value: string;
  label: string;
}

export type Selection =
  | {
      status: "answered";
      record: CalendarRecord;
      document: SourceDocument;
      assumptions: string[];
      trace: TraceEntry[];
    }
  | {
      status: "needs_clarification";
      question: string;
      missing: ContextField[];
      options: ClarificationOption[];
      trace: TraceEntry[];
    }
  | {
      status: "no_verified_answer";
      reason: "no_matching_source" | "insufficient_evidence";
      trace: TraceEntry[];
    };

// 2021 müfredatında bitirme iki derstir; 2018'de tek süreç (ders ayrımı yok).
const COURSES_BY_CURRICULUM: Record<Curriculum, CourseCode[]> = {
  "2021": ["YMU401", "YMU414"],
  "2018": [],
};
const COURSE_LABELS: Record<CourseCode, string> = {
  YMU401: "Bitirme Projesi I (YMÜ401)",
  YMU414: "Bitirme Projesi II (YMÜ414)",
};
const TERM_LABELS: Record<Term, string> = { guz: "Güz", bahar: "Bahar", yaz: "Yaz" };

const isWithin = (day: string, from: string | null, until: string | null): boolean =>
  (from === null || from <= day) && (until === null || day <= until);

export function selectRecord(
  event: string,
  context: QueryContext,
  records: readonly CalendarRecord[],
  documents: readonly SourceDocument[],
  today: string,
): Selection {
  const trace: TraceEntry[] = [];
  const assumptions: string[] = [];
  const docById = new Map(documents.map((d) => [d.id, d]));

  // 1) Dönem: açıkça verildiyse o, verilmediyse bugün geçerli olan güncel belge(ler)in dönemi.
  if ((context.academicYear === undefined) !== (context.term === undefined)) {
    const missing: ContextField = context.academicYear === undefined ? "academicYear" : "term";
    return {
      status: "needs_clarification",
      question: missing === "term" ? "Hangi dönemi soruyorsunuz?" : "Hangi akademik yılı soruyorsunuz?",
      missing: [missing],
      options: [],
      trace,
    };
  }

  let academicYear = context.academicYear;
  let term = context.term;
  if (academicYear === undefined || term === undefined) {
    const current = documents.filter(
      (d) => d.status === "guncel" && d.academicYear !== null && d.term !== null &&
        isWithin(today, d.validFrom, d.validUntil),
    );
    const terms = new Set(current.map((d) => `${d.academicYear}|${d.term}`));
    if (terms.size !== 1) {
      return { status: "no_verified_answer", reason: "no_matching_source", trace };
    }
    const doc = current[0]!;
    academicYear = doc.academicYear!;
    term = doc.term!;
    assumptions.push(
      `Dönem belirtilmediği için ${academicYear} ${TERM_LABELS[term]} (güncel) esas alındı.`,
    );
  }

  // 2) Olay + dönem filtresi; kaynak belge eski ise yalnızca dönem açıkça istendiğinde kabul.
  const explicitTerm = context.academicYear !== undefined;
  let candidates = records.filter((r) => {
    const doc = docById.get(r.documentId);
    let reason: string | null = null;
    if (!doc) reason = "kaynak belge kayıtlı değil";
    else if (r.event !== event) reason = `olay farklı (${r.event})`;
    else if (r.academicYear !== academicYear || r.term !== term)
      reason = `dönem farklı (${r.academicYear} ${r.term})`;
    else if (doc.status === "eski" && !explicitTerm)
      reason = "eski belge; dönem açıkça sorulmadı";
    trace.push({ recordId: r.id, kept: reason === null, reason: reason ?? "olay ve dönem eşleşti" });
    return reason === null;
  });

  if (candidates.length === 0) {
    return { status: "no_verified_answer", reason: "no_matching_source", trace };
  }

  // 3) Müfredat: belge birden fazla müfredatı kapsıyorsa kullanıcıdan alınmalı.
  if (context.curriculum === undefined) {
    const covered = new Set(
      candidates.flatMap((r) => docById.get(r.documentId)?.curricula ?? []),
    );
    if (covered.size > 1) {
      return {
        status: "needs_clarification",
        question: "Hangi müfredata tabisiniz?",
        missing: ["curriculum"],
        options: [...covered].sort().reverse().map((c) => ({
          field: "curriculum" as const,
          value: c,
          label: `${c} müfredatı`,
        })),
        trace,
      };
    }
  }
  const curriculum = context.curriculum;
  candidates = narrow(candidates, trace, (r) =>
    curriculum === undefined || r.curriculum === curriculum ? null : `müfredat farklı (${r.curriculum})`,
  );

  // 4) Ders: müfredat iki adımlıysa (2021) hangi bitirme dersi olduğu sorulur.
  const courses = curriculum ? COURSES_BY_CURRICULUM[curriculum] : [];
  if (courses.length > 0) {
    if (context.course === undefined) {
      return {
        status: "needs_clarification",
        question: "Bu dönem hangi bitirme dersini alıyorsunuz?",
        missing: ["course"],
        options: courses.map((c) => ({ field: "course" as const, value: c, label: COURSE_LABELS[c] })),
        trace,
      };
    }
    const course = context.course;
    candidates = narrow(candidates, trace, (r) =>
      r.course === course ? null : `ders farklı (${r.course ?? "yok"})`,
    );
  }

  if (candidates.length === 0) {
    return { status: "no_verified_answer", reason: "no_matching_source", trace };
  }
  if (candidates.length > 1) {
    return { status: "no_verified_answer", reason: "insufficient_evidence", trace };
  }

  const record = candidates[0]!;
  return { status: "answered", record, document: docById.get(record.documentId)!, assumptions, trace };
}

function narrow(
  candidates: CalendarRecord[],
  trace: TraceEntry[],
  reject: (r: CalendarRecord) => string | null,
): CalendarRecord[] {
  return candidates.filter((r) => {
    const reason = reject(r);
    if (reason !== null) {
      const entry = trace.find((t) => t.recordId === r.id);
      if (entry) {
        entry.kept = false;
        entry.reason = reason;
      }
    }
    return reason === null;
  });
}
