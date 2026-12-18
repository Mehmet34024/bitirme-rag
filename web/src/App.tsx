import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, askQuestion, getHealth, type ClarificationOption, type Health, type QueryContext } from "./api";
import { AskForm } from "./components/AskForm";
import { TurnCard, type Turn } from "./components/TurnCard";
import { CoverageGuide } from "./components/CoverageGuide";

/** Boş ekrandaki örnekler: demo senaryosundaki doğrulanmış sorular (docs/demo-senaryosu.md). */
const EXAMPLES: { label: string; question: string }[] = [
  { label: "Cevap", question: "2021 müfredatındayım, Bitirme I alıyorum. Birinci ara rapor ne zaman?" },
  { label: "Netleştirme", question: "Ara rapor ne zaman?" },
  { label: "Staj", question: "Staj kaç gün?" },
  { label: "Cevap yok", question: "Yemekhane menüsünde bu hafta ne var?" },
];
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function App() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [context, setContext] = useState<QueryContext>({});
  const [health, setHealth] = useState<Health | "down" | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const nextId = useRef(1);
  const lastTurnRef = useRef<HTMLDivElement>(null);
  const busy = turns.some((t) => t.state === "loading");

  const refreshHealth = useCallback(() => {
    getHealth().then(setHealth, () => setHealth("down"));
  }, []);
  useEffect(refreshHealth, [refreshHealth]);
  // Kaydırma (canlı deneme bulgusu): eski kod sona "block: end" ile kayıyordu; sabit soru kutusu son kartın altını
  // örtüyordu. Artık son turun BAŞI görünür yapılır (scroll-margin, CSS) -> uzun cevap da baştan okunur.
  const lastKey = turns.length ? `${turns[turns.length - 1]!.id}:${turns[turns.length - 1]!.state}` : "";
  useEffect(() => {
    if (!lastKey) return;
    lastTurnRef.current?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
    // Klavye odağı (denetim bulgusu): tıklanan örnek kaybolunca / netleştirme düğmesi devre dışı kalınca odak sayfa başına
    // düşüyordu. Odak kaybolduysa yeni netleştirmenin ilk seçeneğine, değilse soru kutusuna taşınır; kullanıcı başka bir
    // öğedeyse dokunulmaz.
    if (lastKey.endsWith(":loading")) return;   // odak yalnız sonuç gelince taşınır
    const a = document.activeElement;
    if (a && a !== document.body && !(a as HTMLButtonElement).disabled && a.isConnected) return;
    const target = lastTurnRef.current?.querySelector<HTMLButtonElement>(".options button:not(:disabled)")
      ?? document.querySelector<HTMLTextAreaElement>(".question-row textarea");
    target?.focus({ preventScroll: true });
  }, [lastKey]);

  const run = useCallback(async (id: number, question: string, ctx: QueryContext) => {
    try {
      const response = await askQuestion(question, ctx);
      setTurns((ts) => ts.map((t) => (t.id === id ? { id, question, context: ctx, state: "done", response } : t)));
    } catch (e) {
      const error = e instanceof ApiError ? e : new ApiError("internal", "Beklenmeyen hata");
      setTurns((ts) => ts.map((t) => (t.id === id ? { id, question, context: ctx, state: "error", error } : t)));
      if (error.kind === "network" || error.kind === "unavailable") refreshHealth();
    }
  }, [refreshHealth]);

  const submit = (question: string, ctx: QueryContext = context) => {
    const id = nextId.current++;
    setTurns((ts) => [...ts, { id, question, context: ctx, state: "loading" }]);
    void run(id, question, ctx);
  };

  const retry = (turn: Turn) => {
    setTurns((ts) => ts.map((t) => (t.id === turn.id ? { id: t.id, question: t.question, context: t.context, state: "loading" } : t)));
    void run(turn.id, turn.question, turn.context);
  };

  /** Netleştirme seçeneği: aynı soru, seçilen alanla genişletilmiş bağlamla yeniden sorulur; seçim forma da yansır. */
  const clarify = (turn: Turn, o: ClarificationOption) => {
    const ctx = { ...turn.context, [o.field]: o.value } as QueryContext;
    setContext(ctx);
    submit(turn.question, ctx);
  };

  const newChat = () => { setTurns([]); setContext({}); };

  const last = turns[turns.length - 1];
  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 6.5C10.2 5.2 7.6 4.6 4 4.8v13.4c3.6-.2 6.2.4 8 1.7 1.8-1.3 4.4-1.9 8-1.7V4.8c-3.6-.2-6.2.4-8 1.7Z" />
              <path d="M12 6.5v13.4" />
            </svg>
          </span>
          <div>
            <h1>Belge Asistanı</h1>
            <p className="subtitle">Fırat Üniversitesi Yazılım Mühendisliği — resmî belgelere dayalı soru-cevap</p>
          </div>
        </div>
        <div className="header-actions">
          <button type="button" className="ghost" onClick={() => setGuideOpen(true)} aria-haspopup="dialog"
            title="Konular, örnek sorular ve kaynak belgeler" aria-label="Neler sorabilirim?">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.6M12 17h.01" /></svg>
            <span className="ghost-text">Neler sorabilirim?</span>
          </button>
          {turns.length > 0 && (
            <button type="button" className="ghost" onClick={newChat} disabled={busy} title="Sohbeti ve bağlamı temizle"
              aria-label="Yeni sohbet">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
              <span className="ghost-text">Yeni sohbet</span>
            </button>
          )}
          <HealthBadge health={health} onRefresh={refreshHealth} />
        </div>
      </header>

      <main className="conversation" role="log" aria-live="polite" aria-label="Sohbet">   {/* yeni cevaplar ekran okuyucuya duyurulur */}
        {turns.length === 0 && (
          <div className="empty">
            <p className="empty-title">Staj, sınav, bitirme projesi ve akademik takvimle ilgili sorunuzu yazın.</p>
            <p className="muted">Cevaplar yalnızca resmî belgelerden üretilir; her cevapta kaynak ve birebir alıntı gösterilir.
              Bilgi yetersizse sistem tarih uydurmaz: netleştirme sorar ya da “doğrulanmış cevap yok” der.</p>
            <div className="examples" role="group" aria-label="Örnek sorular">
              {EXAMPLES.map((e) => (
                <button key={e.question} type="button" className="example" onClick={() => submit(e.question)}>
                  <span className="example-tag">{e.label}</span>{e.question}
                </button>
              ))}
            </div>
            <button type="button" className="link-btn" onClick={() => setGuideOpen(true)} aria-haspopup="dialog">
              Tüm konular, örnek sorular ve kaynak belgeler →
            </button>
          </div>
        )}
        {turns.map((t) => (
          <div key={t.id} ref={t === last ? lastTurnRef : undefined} className="turn-anchor">
            <TurnCard turn={t} onRetry={retry} onClarify={clarify} interactive={t === last && !busy} />
          </div>
        ))}
      </main>

      <CoverageGuide open={guideOpen} onClose={() => setGuideOpen(false)} onAsk={(q) => submit(q)} busy={busy} />

      <footer className="composer">
        <AskForm context={context} onContextChange={setContext} onSubmit={(q) => submit(q)} busy={busy} />
        <p className="privacy">Sorunuza kişisel bilgi (ad, numara, T.C. kimlik vb.) yazmayın. Kesin bilgi için kaynak belgeyi açın.</p>
      </footer>
    </div>
  );
}

function HealthBadge({ health, onRefresh }: { health: Health | "down" | null; onRefresh(): void }) {
  const [cls, text] =
    health === null ? ["pending", "Bağlanıyor…"]
    : health === "down" ? ["down", "API kapalı"]
    : health.db !== "ok" ? ["down", "Veritabanı kapalı"]
    : health.llm !== "ok" ? ["warn", "Dil modeli yapılandırılmamış"]
    : ["ok", "Hazır"];
  return <button type="button" className={`health ${cls}`} onClick={onRefresh} title="Durumu yenile">● {text}</button>;
}
