import { useEffect, useRef, useState } from "react";
import { getDocuments, type SourceDocument } from "../api";
import { COVERAGE_TOPICS, MEASUREMENT, OUT_OF_SCOPE } from "../coverage";

interface Props {
  open: boolean;
  onClose(): void;
  onAsk(question: string): void;
  busy: boolean;   // bir soru beklenirken örnekler gönderilmez
}

/**
 * "Neler sorabilirim?" — sistemin kapsadığı konular, doğrulanmış örnek sorular, dayandığı belgeler ve kapsam dışı konular.
 * Yerleşik <dialog> (showModal): odak panelde tutulur, Esc kapatır, arka plan etkisizleşir.
 */
export function CoverageGuide({ open, onClose, onAsk, busy }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [docs, setDocs] = useState<SourceDocument[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const d = ref.current; if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  // Belge listesi panel ilk açıldığında bir kez yüklenir (hata olursa bir sonraki açılışta yeniden denenir).
  useEffect(() => {
    if (!open || docs) return;
    setError(false);
    getDocuments().then(setDocs, () => setError(true));
  }, [open, docs]);

  const byId = new Map(docs?.map((d) => [d.id, d]));
  const old = docs?.filter((d) => d.status === "eski") ?? [];
  const ask = (q: string) => { onClose(); onAsk(q); };

  return (
    <dialog ref={ref} className="coverage" aria-labelledby="coverage-title" onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>   {/* arka plana tıklayınca kapanır */}
      <div className="coverage-inner">
        <header className="coverage-head">
          <div>
            <h2 id="coverage-title">Neler sorabilirim?</h2>
            <p className="muted">Sistem yalnızca aşağıdaki resmî belgelere dayanır. Örnek soruya tıklayınca sorulur.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Kapat">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </header>

        {COVERAGE_TOPICS.map((t) => (
          <section key={t.title} className="topic">
            <h3>{t.title}</h3>
            <p className="muted">{t.summary}</p>
            <div className="topic-questions">
              {t.questions.map((q) => (
                <button key={q} type="button" className="topic-q" onClick={() => ask(q)} disabled={busy}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" /></svg>{q}
                </button>
              ))}
            </div>
            <ul className="topic-docs" aria-label={`${t.title} kaynakları`}>
              {t.documentIds.map((id) => {
                const d = byId.get(id);
                return (
                  <li key={id}>
                    {d ? <a href={d.url} target="_blank" rel="noopener noreferrer">{d.title}</a> : <code>{id}</code>}
                    {d?.publishedAt && <span className="muted"> · yayın {formatDate(d.publishedAt)}</span>}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {!docs && !error && <p className="muted">Belge listesi yükleniyor…</p>}
        {error && <p className="error-text">Belge listesi alınamadı (API kapalı olabilir). Örnek sorular yine de kullanılabilir.</p>}

        <section className="topic out-of-scope">
          <h3>Cevaplayamadıkları</h3>
          <p className="muted">Bunlar belgelerde yok; sistem tarih uydurmaz, “doğrulanmış cevap yok” der.</p>
          <ul>{OUT_OF_SCOPE.map((o) => <li key={o}>{o}</li>)}</ul>
        </section>

        {old.length > 0 && (
          <details className="topic old-docs">
            <summary>Kullanılmayan eski sürümler ({old.length})</summary>
            <p className="muted">Yerlerine yenisi yayımlandığı ya da dönemi geçtiği için cevaplarda kullanılmaz; yalnızca karşılaştırma için saklanır.</p>
            <ul>
              {old.map((d) => (
                <li key={d.id}><a href={d.url} target="_blank" rel="noopener noreferrer">{d.title}</a>
                  {d.publishedAt && <span className="muted"> · yayın {formatDate(d.publishedAt)}</span>}</li>
              ))}
            </ul>
          </details>
        )}

        <section className="measure" aria-label="Ölçüm özeti">
          <h3>Nasıl ölçüldü?</h3>
          <p>
            Sistem, ölçümden önce dondurulmuş <strong>{MEASUREMENT.setSize} soruluk</strong> bir sette sınandı (eski dönem,
            farklı müfredat, belgede olmayan konu ve istem saldırısı tuzakları dahil):
          </p>
          <dl>
            <dt>Doğru kaynak ilk 3 sonuçta</dt><dd>{MEASUREMENT.recall}</dd>
            <dt>Eski / başka kitleye ait tarih sızıntısı</dt><dd>{MEASUREMENT.leaks}</dd>
            <dt>Cevap doğruluğu (insan kontrolü, iki koşu)</dt><dd>{MEASUREMENT.humanAccuracy}</dd>
          </dl>
          <p className="muted">Ayrıntılar ve bilinen sınırlar proje raporundadır.</p>
        </section>
      </div>
    </dialog>
  );
}

const formatDate = (iso: string): string => {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return d && m && y ? `${d}.${m}.${y}` : iso;
};
