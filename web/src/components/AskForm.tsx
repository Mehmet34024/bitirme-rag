import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import type { QueryContext } from "../api";
import { COURSE_OPTIONS, CURRICULUM_OPTIONS, PERIOD_OPTIONS, describeContext } from "../labels";

const MIN_LEN = 3, MAX_LEN = 500;   // sunucu ile aynı sınırlar (server.ts parseQuestion)

interface Props {
  context: QueryContext;
  onContextChange(c: QueryContext): void;
  onSubmit(question: string): void;
  busy: boolean;
}

export function AskForm({ context, onContextChange, onSubmit, busy }: Props) {
  const [question, setQuestion] = useState("");
  const [open, setOpen] = useState(false);   // bağlam seçimleri katlanır; özet her zaman görünür
  const ta = useRef<HTMLTextAreaElement>(null);
  // Soru kutusu yazdıkça büyür (en çok ~6 satır), gönderince küçülür.
  useLayoutEffect(() => {
    const el = ta.current; if (!el) return;
    el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [question]);
  const summary = describeContext(context);
  const trimmed = question.trim();
  const canSend = !busy && trimmed.length >= MIN_LEN;

  const period = context.academicYear ? `${context.academicYear}|${context.term ?? ""}` : "";
  const setPeriod = (v: string) => {
    const [academicYear, term] = v.split("|");
    const { academicYear: _a, term: _t, ...rest } = context;
    onContextChange(v ? { ...rest, academicYear, term: term as QueryContext["term"] } : rest);
  };
  const setField = (field: "curriculum" | "course", v: string) => {
    const { [field]: _old, ...rest } = context;
    onContextChange(v ? { ...rest, [field]: v } : rest);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    onSubmit(trimmed);
    setQuestion("");
  };

  return (
    <form className="ask-form" onSubmit={submit}>
      <div className="context-bar">
        <button type="button" className="context-toggle" aria-expanded={open} aria-controls="context-fields"
          onClick={() => setOpen((o) => !o)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
          Bağlam
          <span className={`context-summary${summary ? " set" : ""}`} title={summary || undefined}>{summary || "Otomatik"}</span>
          <svg className="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
        {summary && <button type="button" className="context-clear" onClick={() => onContextChange({})} disabled={busy}>Temizle</button>}
      </div>
      <fieldset className="context" id="context-fields" hidden={!open} disabled={busy}>
        <legend className="sr-only">Bağlam (isteğe bağlı)</legend>
        <label>Dönem
          <select value={period} onChange={(e) => setPeriod(e.target.value)}>
            {PERIOD_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label>Müfredat
          <select value={context.curriculum ?? ""} onChange={(e) => setField("curriculum", e.target.value)}>
            {CURRICULUM_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label>Ders
          <select value={context.course ?? ""} onChange={(e) => setField("course", e.target.value)}>
            {COURSE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
      </fieldset>
      <div className="question-row">
        <textarea
          ref={ta}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) submit(e); }}
          maxLength={MAX_LEN}
          rows={1}
          placeholder="Sorunuzu yazın…"
          aria-label="Soru"
        />
        <button type="submit" className="send" disabled={!canSend} aria-label={busy ? "Aranıyor" : "Sor"} title="Sor (Enter)">
          {busy ? <span className="spinner" aria-hidden="true" />
            : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" /></svg>}
        </button>
      </div>
      <div className="form-hint">
        <span>Enter: gönder · Shift+Enter: yeni satır</span>
        <span className={question.length > MAX_LEN - 50 ? "warn" : ""}>{question.length}/{MAX_LEN}</span>
      </div>
    </form>
  );
}
