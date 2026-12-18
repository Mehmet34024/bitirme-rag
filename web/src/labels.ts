// Arayüz metinleri ve biçimlendirme (tek yerde).
import type { ApiErrorKind, AskResponse, QueryContext, Term } from "./api";

export const TERM_LABEL: Record<Term, string> = { guz: "Güz", bahar: "Bahar", yaz: "Yaz" };

/** Dönem seçimi: boş = API bugünün dönemini varsayar (varsayım cevapta gösterilir). */
export const PERIOD_OPTIONS: { value: string; label: string }[] = [
  { value: "", label: "Otomatik (bugünün dönemi)" },
  { value: "2026-2027|guz", label: "2026-2027 Güz" },
  { value: "2026-2027|bahar", label: "2026-2027 Bahar" },
  { value: "2025-2026|bahar", label: "2025-2026 Bahar" },
  { value: "2025-2026|guz", label: "2025-2026 Güz" },
];
export const CURRICULUM_OPTIONS = [
  { value: "", label: "Belirtilmedi" }, { value: "2021", label: "2021 müfredatı" }, { value: "2018", label: "2018 müfredatı" },
];
export const COURSE_OPTIONS = [
  { value: "", label: "Belirtilmedi" }, { value: "YMU401", label: "Bitirme Projesi I (YMÜ401)" },
  { value: "YMU414", label: "Bitirme Projesi II (YMÜ414)" },
];

export const NO_ANSWER_REASON: Record<Extract<AskResponse, { status: "no_verified_answer" }>["reason"], string> = {
  no_matching_source: "Seçilen dönem ve kapsamda bu soruya uygun resmî belge yok.",
  insufficient_evidence: "Bulunan belgeler bu soruyu yanıtlamak için yeterli bilgi içermiyor.",
  quote_verification_failed: "Üretilen cevap kaynak metinde birebir doğrulanamadı; yanlış bilgi vermemek için gösterilmiyor.",
};

export const ERROR_TITLE: Record<ApiErrorKind, string> = {
  validation: "Soru geçersiz",
  too_large: "Soru çok uzun",
  rate_limited: "İstek sınırına ulaşıldı",
  unavailable: "Hizmet şu an kullanılamıyor",
  timeout: "Zaman aşımı",
  not_found: "Bulunamadı",
  internal: "Beklenmeyen sunucu hatası",
  network: "Bağlantı hatası",
};
export const RETRYABLE: ReadonlySet<ApiErrorKind> = new Set(["rate_limited", "unavailable", "timeout", "internal", "network"]);

/** "2026-12-28" -> "28.12.2026" */
export const formatDate = (iso: string | null): string | null => {
  const m = iso ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null;
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
};

export function describeContext(c: QueryContext): string {
  const parts: string[] = [];
  if (c.academicYear) parts.push(`${c.academicYear}${c.term ? " " + TERM_LABEL[c.term] : ""}`);
  if (c.curriculum) parts.push(`${c.curriculum} müfredatı`);
  if (c.course) parts.push(COURSE_OPTIONS.find((o) => o.value === c.course)?.label ?? c.course);
  return parts.join(" · ");
}
