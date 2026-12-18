import { useLayoutEffect, useRef, useState } from "react";
import type { Citation } from "../api";
import { formatDate } from "../labels";

/** verifiedLabel=false: önerilen kaynaklar (cevabı desteklediği iddia edilmez). */
export function CitationCard({ c, verifiedLabel = true }: { c: Citation; verifiedLabel?: boolean }) {
  const pages = c.pageFrom ? (c.pageTo && c.pageTo !== c.pageFrom ? `s. ${c.pageFrom}–${c.pageTo}` : `s. ${c.pageFrom}`) : null;
  const section = c.section && c.section !== c.title ? c.section : null;   // HTML takvimlerinde bölüm = belge adı
  const meta = [section, pages, c.publishedAt ? `yayın ${formatDate(c.publishedAt)}` : null].filter(Boolean);
  // Uzun alıntı 4 satıra kısaltılır; düğme yalnız metin gerçekten kesildiyse görünür (genişliğe göre ölçülür).
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const quoteRef = useRef<HTMLQuoteElement>(null);
  useLayoutEffect(() => {
    const el = quoteRef.current;
    if (!el || open) return;
    const measure = () => setLong(el.scrollHeight > el.clientHeight + 1);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, c.quote]);
  return (
    <article className="citation">
      <header>
        <a href={c.url} target="_blank" rel="noopener noreferrer">{c.title}</a>
        <span className={`badge ${c.status}`}>{c.status === "guncel" ? "güncel" : "eski sürüm"}</span>
      </header>
      {meta.length > 0 && <div className="citation-meta">{meta.join(" · ")}</div>}
      <blockquote ref={quoteRef} className={open ? undefined : "clamped"}>{c.quote}</blockquote>
      <div className="citation-foot">
        {verifiedLabel && c.quoteVerified ? <span className="verified">✓ Alıntı kaynak metinde birebir doğrulandı</span> : <span />}
        {(long || open) && <button type="button" className="quote-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Kısalt" : "Tamamını göster"}</button>}
      </div>
    </article>
  );
}
