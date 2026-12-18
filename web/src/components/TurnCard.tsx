import { useEffect, useState } from "react";
import type { ApiError, AskResponse, ClarificationOption, QueryContext } from "../api";
import { ERROR_TITLE, NO_ANSWER_REASON, RETRYABLE, describeContext } from "../labels";
import { CitationCard } from "./CitationCard";
import { TracePanel } from "./TracePanel";

export type Turn =
  | { id: number; question: string; context: QueryContext; state: "loading" }
  | { id: number; question: string; context: QueryContext; state: "done"; response: AskResponse }
  | { id: number; question: string; context: QueryContext; state: "error"; error: ApiError };

interface Props {
  turn: Turn;
  onRetry(turn: Turn): void;
  onClarify(turn: Turn, option: ClarificationOption): void;
  interactive: boolean;   // yalnızca son tur netleştirme düğmeleri / yeniden dene sunar
}

export function TurnCard({ turn, onRetry, onClarify, interactive }: Props) {
  const ctx = describeContext(turn.context);
  return (
    <section className="turn">
      <div className="user-question">
        <p>{turn.question}</p>
        {ctx && <span className="context-chip">{ctx}</span>}
      </div>
      {turn.state === "loading" && (
        <div className="card loading" aria-live="polite">
          <span className="typing" aria-hidden="true"><i /><i /><i /></span> Belgeler taranıyor ve cevap doğrulanıyor…
        </div>
      )}
      {turn.state === "error" && <ErrorCard error={turn.error} onRetry={interactive ? () => onRetry(turn) : undefined} />}
      {turn.state === "done" && <ResponseCard r={turn.response} onClarify={interactive ? (o) => onClarify(turn, o) : undefined} />}
    </section>
  );
}

function ResponseCard({ r, onClarify }: { r: AskResponse; onClarify?: (o: ClarificationOption) => void }) {
  const timing = `${(r.timingsMs.total / 1000).toFixed(1)} sn`;
  if (r.status === "answered") return (
    <div className="card answered">
      <div className="card-label">✓ Doğrulanmış cevap</div>
      <p className="answer">{r.answer}</p>
      {r.assumptions.length > 0 && <p className="assumption">Varsayım: {r.assumptions.join(" · ")}</p>}
      <h3>Kaynak</h3>
      {r.citations.map((c, i) => <CitationCard key={i} c={c} />)}
      <Footer traceId={r.traceId} timing={timing} />
    </div>
  );
  if (r.status === "needs_clarification") return (
    <div className="card clarify">
      <div className="card-label">? Netleştirme gerekli</div>
      <p className="answer">{r.clarification.question}</p>
      <div className="options">
        {r.clarification.options.map((o) => (
          <button key={`${o.field}:${o.value}`} type="button" disabled={!onClarify} onClick={() => onClarify?.(o)}>{o.label}</button>
        ))}
      </div>
      <Footer traceId={r.traceId} timing={timing} />
    </div>
  );
  return (
    <div className="card no-answer">
      <div className="card-label">— Doğrulanmış cevap yok</div>
      <p className="answer">{r.message}</p>
      <p className="muted">{NO_ANSWER_REASON[r.reason]}</p>
      {r.suggestedSources.length > 0 && <>
        <h3>İlgili olabilecek belgeler</h3>
        {r.suggestedSources.map((c, i) => <CitationCard key={i} c={c} verifiedLabel={false} />)}
      </>}
      <Footer traceId={r.traceId} timing={timing} />
    </div>
  );
}

function Footer({ traceId, timing }: { traceId: string; timing: string }) {
  return (
    <div className="card-footer">
      <TracePanel traceId={traceId} />
      <span className="muted">{timing}</span>
    </div>
  );
}

function ErrorCard({ error, onRetry }: { error: ApiError; onRetry?: () => void }) {
  const [wait, setWait] = useState(error.retryAfterSec ?? 0);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);
  const canRetry = onRetry && RETRYABLE.has(error.kind);
  return (
    <div className="card error" role="alert">
      <div className="card-label">! {ERROR_TITLE[error.kind]}{error.status ? ` (HTTP ${error.status})` : ""}</div>
      <p>{error.message}</p>
      {canRetry && (
        <button type="button" onClick={onRetry} disabled={wait > 0}>
          {wait > 0 ? `${wait} sn sonra tekrar deneyin` : "Tekrar dene"}
        </button>
      )}
    </div>
  );
}
