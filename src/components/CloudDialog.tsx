// Aplicação de computador: ligar à FlyNotes na nuvem, com a opção de levar para lá as notas deste computador.
import { useEffect, useState } from 'react';
import { syncNow, pendingChanges } from '../lib/sync';
import { Icon, Modal, showModal } from '../ui';

let isOpen = false;
export async function openCloudDialog() {
  if (isOpen || !window.flynotesDesktop?.cloudLogin) return;
  isOpen = true;
  try { await showModal<void>((done) => <CloudDialog done={done} />); } finally { isOpen = false; }
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
type Step = { at: 'form' } | { at: 'ask'; notes: number; tasks: number } | { at: 'busy'; text: string } | { at: 'done'; merged: boolean; added: number; same: number; problems: string[] };

function CloudDialog({ done }: { done: () => void }) {
  const desktop = window.flynotesDesktop!;
  const [step, setStep] = useState<Step>({ at: 'form' });
  const [url, setUrl] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => desktop.onProgress?.((text) => setStep((s) => (s.at === 'busy' ? { at: 'busy', text } : s))), [desktop]);

  const connect = async (merge: boolean, back: Step) => {
    setErr('');
    setStep({ at: 'busy', text: merge ? 'A preparar…' : 'A ligar…' });
    if (merge) {
      // O que ainda só está nesta janela tem de estar guardado antes de ser lido
      await syncNow();
      if (await pendingChanges()) { setErr('Há alterações neste computador ainda por guardar. Espere um momento e tente de novo.'); return setStep(back); }
    }
    const r = await desktop.cloudConnect!(merge).catch((e) => ({ error: String(e?.message || e) }));
    if (!r || 'error' in r) {
      setErr((r?.error || 'Não foi possível ligar.') + (merge ? ' Pode tentar de novo: o que já foi enviado não se repete.' : ''));
      return setStep(back);
    }
    setStep({ at: 'done', merged: merge, ...r });
  };
  const login = async () => {
    setErr('');
    setStep({ at: 'busy', text: 'A entrar…' });
    const r = await desktop.cloudLogin!(url, pw).catch((e) => ({ error: String(e?.message || e) }));
    if (!r || 'error' in r) { setErr(r?.error || 'Não foi possível entrar.'); return setStep({ at: 'form' }); }
    setPw('');
    if (!r.notes && !r.tasks) return connect(false, { at: 'form' });
    setStep({ at: 'ask', ...r });
  };

  const error = err && <p className="danger-text" role="alert">{err}</p>;
  if (step.at === 'busy') return (
    <Modal title="Ligar à nuvem" onClose={() => {}}>
      <p role="status"><Icon name="sync" size={15} className="spin" /> {step.text}</p>
      <p className="muted small">Não feche a aplicação.</p>
    </Modal>
  );
  if (step.at === 'ask') return (
    <Modal title="Juntar as notas deste computador?" onClose={done}
      footer={<><button className="btn" onClick={() => connect(false, step)}>Não juntar</button><span className="flex-1" /><button className="btn primary" autoFocus onClick={() => connect(true, step)}>Juntar às da nuvem</button></>}>
      <p>Este computador tem {[step.notes && plural(step.notes, 'nota', 'notas'), step.tasks && plural(step.tasks, 'tarefa', 'tarefas')].filter(Boolean).join(' e ')}.</p>
      <p>Se as juntar, são acrescentadas à nuvem. As que já lá estiverem iguais não se repetem e nada da nuvem é alterado.</p>
      <p className="muted small">Em qualquer caso, as notas deste computador não são apagadas.</p>
      {error}
    </Modal>
  );
  if (step.at === 'done') return (
    <Modal title="Ligação feita" onClose={() => desktop.run('restart')}
      footer={<><span className="flex-1" /><button className="btn primary" autoFocus onClick={() => desktop.run('restart')}>Reiniciar e abrir</button></>}>
      {step.merged && <p>{plural(step.added, 'nota acrescentada', 'notas acrescentadas')} à nuvem{step.same ? `; ${plural(step.same, 'já lá estava', 'já lá estavam')}` : ''}.</p>}
      {step.problems.length > 0 && <>
        <p className="danger-text">{plural(step.problems.length, 'item não foi enviado', 'itens não foram enviados')}:</p>
        <ul className="small">{step.problems.slice(0, 20).map((p, i) => <li key={i}>{p}</li>)}</ul>
        {step.problems.length > 20 && <p className="muted small">e mais {step.problems.length - 20}.</p>}
      </>}
      <p>A FlyNotes vai reiniciar com as notas da nuvem.</p>
    </Modal>
  );
  return (
    <Modal title="Ligar à minha FlyNotes na nuvem" onClose={done}
      footer={<><button className="btn" onClick={done}>Cancelar</button><button className="btn primary" disabled={!url.trim() || !pw} onClick={login}>Ligar</button></>}>
      <p>Este computador passa a mostrar as mesmas notas do telemóvel e do navegador.</p>
      <label className="field-label" htmlFor="cl-url">Endereço (o que abre no navegador)</label>
      <input id="cl-url" className="input" type="url" autoFocus placeholder="https://a-minha-flynotes.vercel.app" value={url} onChange={(e) => setUrl(e.target.value)} />
      <label className="field-label" htmlFor="cl-pw">Password da nuvem</label>
      <input id="cl-pw" className="input" type="password" autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && url.trim() && pw) login(); }} />
      {error}
    </Modal>
  );
}
