import { useState } from "react";
import { getTrace, type ApiError, type TraceRecord } from "../api";
import { TERM_LABEL, describeContext } from "../labels";

/** "Neden bu kaynak?" — /traces/:id; panel ilk açıldığında bir kez yüklenir. */
export function TracePanel({ traceId }: { traceId: string }) {
  const [data, setData] = useState<TraceRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    if (data || loading) return;
    setLoading(true); setError(null);
    try { setData(await getTrace(traceId)); }
    catch (e) { setError((e as ApiError).message); }
    finally { setLoading(false); }
  };

  return (
    <details className="trace" onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open) void load(); }}>
      <summary>Neden bu kaynak?</summary>
      {loading && <p className="muted">İz yükleniyor…</p>}
      {error && <p className="error-text">İz alınamadı: {error}</p>}
      {data && <TraceBody t={data} />}
    </details>
  );
}

function TraceBody({ t }: { t: TraceRecord }) {
  const r = t.trace.retrieval, llm = t.trace.llm, v = t.trace.verification;
  const scope = r?.scope;
  const scopeText = scope?.academicYear
    ? `${scope.academicYear}${scope.term ? " " + TERM_LABEL[scope.term] : ""} (${scope.explicit ? "soruda/seçimde belirtildi" : "bugünün dönemi varsayıldı"})`
    : "dönem kısıtı yok";
  const kept = r?.documents?.filter((d) => d.kept) ?? [], dropped = r?.documents?.filter((d) => !d.kept) ?? [];
  return (
    <div className="trace-body">
      <dl>
        <dt>Dönem kapsamı</dt><dd>{scopeText}</dd>
        {r?.restoredQuestion && <><dt>Aranan metin</dt><dd>{r.restoredQuestion} <span className="muted">(Türkçe karakterler belgelerden tamamlandı)</span></dd></>}
        <dt>Bağlam</dt><dd>{(r?.context && describeContext(r.context)) || "—"}</dd>
        {r?.assumptions && r.assumptions.length > 0 && <><dt>Varsayımlar</dt><dd>{r.assumptions.join(" · ")}</dd></>}
        <dt>Erişim süresi</dt><dd>{r?.latencyMs ?? "—"} ms{llm ? ` · model ${llm.model}: ${llm.latencyMs} ms` : ""}</dd>
      </dl>

      <h4>Belge filtresi ({kept.length} kaldı, {dropped.length} elendi)</h4>
      <table>
        <thead><tr><th>Belge</th><th>Karar</th><th>Gerekçe</th></tr></thead>
        <tbody>
          {[...kept, ...dropped].map((d) => (
            <tr key={d.documentId} className={d.kept ? "" : "dropped"}>
              <td><code>{d.documentId}</code></td><td>{d.kept ? "kaldı" : "elendi"}</td><td>{d.reason}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {r?.hits && r.hits.length > 0 && <>
        <h4>Modele giden pasajlar (hibrit sıralama)</h4>
        <table>
          <thead><tr><th>Pasaj</th><th>Belge</th><th>RRF puanı</th><th>Kosinüs</th><th>Vektör sırası</th><th>Anahtar sözcük sırası</th></tr></thead>
          <tbody>
            {r.hits.map((h) => (
              <tr key={h.chunkId}>
                <td>{h.passage}</td><td><code>{h.documentId}</code></td><td>{h.score.toFixed(4)}</td>
                <td>{h.vectorScore?.toFixed(3) ?? "—"}</td><td>{h.vectorRank ?? "—"}</td><td>{h.keywordRank ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </>}

      {v && <>
        <h4>Alıntı doğrulama: {v.ok ? "geçti" : "geçmedi"}</h4>
        <ul className="checks">
          {v.citations.map((c, i) => <li key={i} className={c.verified ? "ok" : "bad"}>{c.passage}: {c.verified ? "birebir bulundu" : c.reason}</li>)}
          {v.facts.map((f, i) => <li key={`f${i}`} className={f.supported ? "ok" : "bad"}>“{f.value}” {f.supported ? "kaynakla destekleniyor" : "kaynakta YOK"}</li>)}
        </ul>
      </>}
      <p className="muted">İz kimliği: <code>{t.traceId}</code></p>
    </div>
  );
}
