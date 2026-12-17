import { useMemo, useRef, useState } from 'react';
import { useApp } from '../app/context';
import { Icon, Sheet } from '../app/ui';
import { byKind, catOf, KIND_LABEL, KINDS } from '../core/categories';
import { guessMapping, learnedLabels, naturalAmount, parseCSV, readBankLines, suggest, type BankLine, type BankMapping, type Suggestion } from '../core/csv';
import { formatNum, formatShort } from '../core/dates';
import { eurSigned } from '../core/money';
import { uid, type Operation } from '../core/types';
import { bulkSave } from '../db';

interface Item {
  line: BankLine;
  sug: Suggestion;
  categoryId: string;
  state: 'todo' | 'done' | 'skip';
}

export default function BankImport() {
  const { ops, go, toast } = useApp();
  const [rows, setRows] = useState<string[][] | null>(null);
  const [map, setMap] = useState<BankMapping | null>(null);
  const [items, setItems] = useState<Item[] | null>(null);
  const [picking, setPicking] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const onFile = async (f?: File) => {
    if (!f) return;
    const buf = await f.arrayBuffer();
    // certains relevés sont en Windows-1252 (accents illisibles en UTF-8)
    let text = new TextDecoder('utf-8').decode(buf);
    if (text.includes('�')) text = new TextDecoder('windows-1252').decode(buf);
    const r = parseCSV(text);
    if (!r.length) return toast({ msg: 'Fichier vide ou illisible.' });
    setRows(r);
    setMap(guessMapping(r));
    setItems(null);
  };

  const preview = useMemo(() => (rows && map ? readBankLines(rows, map) : null), [rows, map]);
  const cols = rows ? Math.max(...rows.slice(0, 20).map((r) => r.length)) : 0;
  const headers = rows && map ? (map.first > 0 ? rows[map.first - 1] : []) : [];
  const colName = (i: number) => `${String.fromCharCode(65 + i)}${headers[i] ? ' · ' + headers[i] : rows?.[map!.first]?.[i] ? ' · ' + rows[map!.first][i].slice(0, 18) : ''}`;

  const analyse = () => {
    if (!preview) return;
    const learned = learnedLabels(ops);
    const taken = new Set<string>();
    setItems(
      preview.lines.map((line) => {
        const sug = suggest(line, ops, learned, taken);
        if (sug.type !== 'new') taken.add(sug.opId);
        return { line, sug, categoryId: sug.categoryId, state: sug.type === 'duplicate' ? 'skip' : 'todo' };
      }),
    );
  };

  const toOps = (list: Item[]) => {
    const now = Date.now();
    const created: Operation[] = [];
    const confirms: { id: string; patch: Partial<Operation> }[] = [];
    for (const it of list) {
      const amount = naturalAmount(it.line.bank, it.categoryId);
      if (it.sug.type === 'confirm' && it.categoryId === it.sug.categoryId) {
        confirms.push({ id: it.sug.opId, patch: { date: it.line.date, amount, bankLabel: it.line.label } });
      } else {
        const c = catOf(it.categoryId);
        created.push({
          id: uid(),
          date: it.line.date,
          amount,
          categoryId: it.categoryId,
          note: '',
          status: 'done',
          loan: c.loan === 'always' ? true : undefined,
          interest: c.loan === 'always' ? null : undefined,
          bankLabel: it.line.label,
          createdAt: now,
          updatedAt: now,
        });
      }
    }
    return { created, confirms };
  };

  const validate = async (idx: number[]) => {
    if (!items) return;
    const list = idx.map((i) => items[i]);
    const { created, confirms } = toOps(list);
    await bulkSave(created, confirms);
    setItems(items.map((it, i) => (idx.includes(i) ? { ...it, state: 'done' } : it)));
    if (idx.length > 1) toast({ msg: `${idx.length} opérations enregistrées` });
  };

  const todo = items ? items.map((it, i) => (it.state === 'todo' ? i : -1)).filter((i) => i >= 0) : [];
  const doneCount = items?.filter((i) => i.state === 'done').length ?? 0;

  return (
    <div className="page">
      <div className="sub-head">
        <button className="back" onClick={() => go('reglages')} aria-label="Retour">‹</button>
        <h1 className="title">Relevé</h1>
      </div>

      {!rows && (
        <>
          <p>Exporte le relevé de ton compte pro en CSV depuis l’appli ou le site de ta banque, puis choisis le fichier.</p>
          <p className="small muted">Le fichier est lu sur le téléphone, rien n’est envoyé. Pour chaque ligne, une catégorie est proposée : tu la valides d’un geste.</p>
        </>
      )}
      <button className={'btn block' + (rows ? '' : ' primary')} onClick={() => fileRef.current?.click()}>
        {rows ? 'Choisir un autre fichier' : 'Choisir le fichier CSV'}
      </button>
      <input ref={fileRef} type="file" accept=".csv,.txt,text/csv,text/plain" onChange={(e) => onFile(e.target.files?.[0])} />

      {rows && map && !items && (
        <>
          <h2 className="section">Colonnes</h2>
          <p className="small muted">Vérifie que les colonnes sont bien reconnues.</p>
          <div className="grid2">
            <label className="field">
              <span>Date</span>
              <select value={map.date} onChange={(e) => setMap({ ...map, date: Number(e.target.value) })}>
                {Array.from({ length: cols }, (_, i) => <option key={i} value={i}>{colName(i)}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Libellé</span>
              <select value={map.label} onChange={(e) => setMap({ ...map, label: Number(e.target.value) })}>
                {Array.from({ length: cols }, (_, i) => <option key={i} value={i}>{colName(i)}</option>)}
              </select>
            </label>
          </div>
          <div className="seg" style={{ marginBottom: 12 }}>
            <button className={map.amount >= 0 ? 'on' : ''} onClick={() => setMap({ ...map, amount: map.amount >= 0 ? map.amount : 0 })}>Montant signé</button>
            <button className={map.amount < 0 ? 'on' : ''} onClick={() => setMap({ ...map, amount: -1, debit: Math.max(0, map.debit), credit: Math.max(0, map.credit) })}>Débit / crédit</button>
          </div>
          {map.amount >= 0 ? (
            <label className="field">
              <span>Montant</span>
              <select value={map.amount} onChange={(e) => setMap({ ...map, amount: Number(e.target.value) })}>
                {Array.from({ length: cols }, (_, i) => <option key={i} value={i}>{colName(i)}</option>)}
              </select>
            </label>
          ) : (
            <div className="grid2">
              <label className="field">
                <span>Débit</span>
                <select value={map.debit} onChange={(e) => setMap({ ...map, debit: Number(e.target.value) })}>
                  {Array.from({ length: cols }, (_, i) => <option key={i} value={i}>{colName(i)}</option>)}
                </select>
              </label>
              <label className="field">
                <span>Crédit</span>
                <select value={map.credit} onChange={(e) => setMap({ ...map, credit: Number(e.target.value) })}>
                  {Array.from({ length: cols }, (_, i) => <option key={i} value={i}>{colName(i)}</option>)}
                </select>
              </label>
            </div>
          )}
          {preview && (
            <>
              <p className="small">
                <b>{preview.lines.length}</b> ligne{preview.lines.length > 1 ? 's' : ''} lue{preview.lines.length > 1 ? 's' : ''}
                {preview.skipped > 0 ? ` · ${preview.skipped} ignorée(s) (sans date ou sans montant)` : ''}
              </p>
              <ul className="list preview">
                {preview.lines.slice(0, 4).map((l) => (
                  <li key={l.index} className="bl">
                    <span className="bl-d">{formatNum(l.date)}</span>
                    <span className="bl-l">{l.label}</span>
                    <span className={'num ' + (l.bank > 0 ? 'pos' : 'neg')}>{eurSigned(l.bank)}</span>
                  </li>
                ))}
              </ul>
              <button className="btn primary block" disabled={!preview.lines.length} onClick={analyse}>
                Classer les {preview.lines.length} lignes
              </button>
            </>
          )}
        </>
      )}

      {items && (
        <>
          <p className="small muted" style={{ marginTop: 14 }}>
            Touche la catégorie pour la changer, ✓ pour valider la ligne. {doneCount > 0 && <b>{doneCount} enregistrée{doneCount > 1 ? 's' : ''}.</b>}
          </p>
          <ul className="list imp">
            {items.map((it, i) => {
              const c = catOf(it.categoryId);
              const nat = naturalAmount(it.line.bank, it.categoryId);
              const target = it.sug.type !== 'new' ? ops.find((o) => o.id === (it.sug as { opId: string }).opId) : undefined;
              return (
                <li key={i} className={'imp-row ' + it.state}>
                  <div className="imp-main">
                    <div className="imp-top">
                      <span className="muted small">{formatShort(it.line.date)}</span>
                      <span className={'num ' + (it.line.bank > 0 ? 'pos' : 'neg')}>{eurSigned(it.line.bank)}</span>
                    </div>
                    <div className="imp-label">{it.line.label}</div>
                    <button className={'cat k-' + c.kind + ' on'} disabled={it.state === 'done'} onClick={() => setPicking(i)}>
                      {c.short}
                      {c.kind !== 'recette' && nat < 0 ? ' · remboursement' : ''}
                      {c.kind === 'recette' && nat < 0 ? ' · en moins' : ''}
                    </button>
                    {it.sug.type === 'confirm' && it.categoryId === it.sug.categoryId && target && (
                      <small className="imp-hint">Confirme le prévu du {formatShort(target.date)}</small>
                    )}
                    {it.sug.type === 'duplicate' && target && (
                      <small className="imp-hint warn">
                        Déjà saisi le {formatShort(target.date)}{' '}
                        {it.state === 'skip' && (
                          <button className="link" onClick={() => setItems(items.map((x, j) => (j === i ? { ...x, state: 'todo' } : x)))}>importer quand même</button>
                        )}
                      </small>
                    )}
                    {it.sug.type === 'new' && it.sug.why === 'par défaut' && it.categoryId === it.sug.categoryId && <small className="imp-hint">À vérifier</small>}
                  </div>
                  {it.state === 'done' ? (
                    <span className="imp-ok">{Icon.check}</span>
                  ) : it.state === 'todo' ? (
                    <div className="imp-act">
                      <button className="confirm" aria-label="Valider" onClick={() => validate([i])}>{Icon.check}</button>
                      <button className="skip" aria-label="Ignorer" onClick={() => setItems(items.map((x, j) => (j === i ? { ...x, state: 'skip' } : x)))}>×</button>
                    </div>
                  ) : (
                    <div className="imp-act">
                      <button className="skip" aria-label="Reprendre" onClick={() => setItems(items.map((x, j) => (j === i ? { ...x, state: 'todo' } : x)))}>↺</button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="dock">
            {todo.length > 0 ? (
              <button className="btn primary" onClick={() => validate(todo)}>
                Tout valider ({todo.length})
              </button>
            ) : (
              <button className="btn primary" onClick={() => go('journal')}>Terminé</button>
            )}
          </div>
        </>
      )}

      {picking !== null && items && (
        <Sheet title="Catégorie" onClose={() => setPicking(null)}>
          <p className="small muted">{items[picking].line.label}</p>
          {KINDS.map((k) => (
            <div key={k}>
              <p className="kicker">{KIND_LABEL[k]}</p>
              <div className="cat-grid">
                {byKind(k).map((c) => (
                  <button
                    key={c.id}
                    className={'cat k-' + c.kind + (c.id === items[picking].categoryId ? ' on' : '')}
                    onClick={() => {
                      setItems(items.map((x, j) => (j === picking ? { ...x, categoryId: c.id } : x)));
                      setPicking(null);
                    }}
                  >
                    {c.short}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </Sheet>
      )}
    </div>
  );
}
