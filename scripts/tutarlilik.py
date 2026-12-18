# Gun 7 tutarlilik + sure ozeti: .venv\Scripts\python -I scripts/tutarlilik.py
# Girdi: data/eval/sonuclar/gun7-yanit.json + gun7-tutarlilik-{1,2,3}.json  Cikti: gun7-tutarlilik-ozet.json
import pathlib
import json, sys, statistics
R = str(pathlib.Path(__file__).resolve().parent.parent / 'data' / 'eval' / 'sonuclar') + '/'
def rows(f): return {r['id']: r for r in json.load(open(R + f, encoding='utf8'))['models'][0]['perQuestion']}
full = rows('gun7-yanit.json')
runs = [rows(f'gun7-tutarlilik-{i}.json') for i in (1, 2, 3)]
ids = list(runs[0].keys())
alln = [full] + runs

def pct(v, p):
    v = sorted(v); k = (len(v) - 1) * p; f = int(k); c = min(f + 1, len(v) - 1)
    return round(v[f] + (v[c] - v[f]) * (k - f))

cons = []
for q in ids:
    rs = [r[q] for r in alln]
    st = [r['got'] for r in rs]
    docs = [tuple(sorted({c['documentId'] for c in (r.get('citations') or [])})) for r in rs]
    ans = [r.get('answer') for r in rs]
    cons.append({'id': q, 'statuses': st, 'statusSame': len(set(st)) == 1, 'docsSame': len(set(docs)) == 1,
                 'answerTextSame': len(set(ans)) == 1, 'answers': ans})
    print(q, 'durum', 'AYNI ' if len(set(st)) == 1 else 'FARKLI', st, '| kaynak', 'ayni' if len(set(docs)) == 1 else 'farkli',
          '| metin', 'birebir' if len(set(ans)) == 1 else f'{len(set(ans))} farkli')

ft = [r['totalMs'] for r in full.values()]
llm = [r['totalMs'] for r in full.values() if r.get('llm')]
nol = [r['totalMs'] for r in full.values() if not r.get('llm')]
gen = [r['llm']['latencyMs'] for r in full.values() if r.get('llm')]
ret = [r['retrievalMs'] for r in full.values()]
rep = [r['totalMs'] for run in runs for r in run.values()]
timing = {}
for name, v in [('tam kosu, tum sorular (n=%d)' % len(ft), ft), ('tam kosu, modele gidenler (n=%d)' % len(llm), llm),
                ('tam kosu, modele gitmeyenler (n=%d)' % len(nol), nol), ('tam kosu, yalnizca uretim (n=%d)' % len(gen), gen),
                ('tam kosu, yalnizca erisim (n=%d)' % len(ret), ret), ('3 tekrar, tum (n=%d)' % len(rep), rep)]:
    timing[name] = {'p50': pct(v, .5), 'p95': pct(v, .95), 'max': max(v)}
    print(f'{name:40s} p50 {pct(v,.5):6d} ms  p95 {pct(v,.95):6d} ms  max {max(v):6d} ms')
s = sum(c['statusSame'] for c in cons); d = sum(c['docsSame'] for c in cons); t = sum(c['answerTextSame'] for c in cons)
print(f'\nDurum 4 kosuda ayni: {s}/10, kaynak belge ayni: {d}/10, cevap metni birebir ayni: {t}/10')
json.dump({'runs': ['gun7-yanit.json'] + [f'gun7-tutarlilik-{i}.json' for i in (1, 2, 3)], 'consistency': cons,
           'summary': {'statusSame': s, 'docsSame': d, 'answerTextSame': t}, 'timingMs': timing},
          open(R + 'gun7-tutarlilik-ozet.json', 'w', encoding='utf8'), ensure_ascii=False, indent=2)
