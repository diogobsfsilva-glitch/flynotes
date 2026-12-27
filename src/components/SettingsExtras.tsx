// Definições: cópias de segurança, notificações push e chaves de acesso (Face ID).
import { useEffect, useState } from 'react';
import { Icon, confirmDialog, toast } from '../ui';
import { formatBytes, relDate } from '../lib/util';
import { enablePush, disablePush, testPush, currentSubscription, pushSupported, isIOS, isStandalone } from '../lib/pushClient';
import { registerPasskey, passkeyStatus, deletePasskey, passkeysSupported, deviceName } from '../lib/passkeys';
import { syncNow } from '../lib/sync';
import { indexPendingPdfs } from '../lib/pdfText';
import { checkAttachments, migrateAttachments, type AttachmentReport } from '../lib/files';
import { openNote } from '../lib/router';

export function BackupsSection() {
  const [list, setList] = useState<{ pathname: string; size: number; uploadedAt: number }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => fetch('/api/backup').then((r) => r.json()).then((d) => setList(d.backups || [])).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  const label = (p: string) => (p.includes('antes-de-restaurar') ? 'Antes de restaurar' : p.includes('manual') ? 'Manual' : 'Automática');
  return (
    <section className="settings-card">
      <h3><Icon name="history" size={16} /> Cópias de segurança</h3>
      <p className="muted">Todos os dias de manhã é feita uma cópia completa das notas, cadernos, tarefas e eventos, guardada no seu armazenamento privado. São mantidas as 30 mais recentes. Os anexos de notas eliminadas são guardados durante 35 dias, para que restaurar uma cópia os traga de volta.</p>
      <div className="row gap wrap">
        <button className="btn" disabled={busy} onClick={async () => {
          setBusy(true);
          try { const r = await (await fetch('/api/backup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'create' }) })).json(); if (r.error) throw new Error(r.error); toast(`Cópia criada (${r.count} itens)`); load(); }
          catch (e: any) { toast(e.message); } finally { setBusy(false); }
        }}><Icon name="download" size={15} /> Criar cópia agora</button>
      </div>
      {list === null ? <p className="muted">A carregar…</p> : !list.length ? <p className="muted">Ainda não há cópias. A primeira automática é feita amanhã de manhã.</p> : (
        <table className="table compact">
          <thead><tr><th>Data</th><th>Tipo</th><th className="hide-sm">Tamanho</th><th /></tr></thead>
          <tbody>
            {list.slice(0, 30).map((b) => (
              <tr key={b.pathname}>
                <td>{new Date(b.uploadedAt).toLocaleString('pt-PT', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                <td className="muted">{label(b.pathname)}</td>
                <td className="muted hide-sm">{formatBytes(b.size)}</td>
                <td className="actions nowrap">
                  <a className="icon-btn small" title="Descarregar" href={`/api/backup?download=${encodeURIComponent(b.pathname)}`}><Icon name="download" size={14} /></a>
                  <button className="btn small" disabled={busy} onClick={async () => {
                    if (!(await confirmDialog(`Repor tudo como estava em ${new Date(b.uploadedAt).toLocaleString('pt-PT')}? O que foi criado depois vai para fora, mas é feita antes uma cópia do estado atual, por isso pode voltar atrás.`, { danger: true, ok: 'Restaurar' }))) return;
                    setBusy(true);
                    try {
                      const r = await (await fetch('/api/backup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'restore', name: b.pathname }) })).json();
                      if (r.error) throw new Error(r.error);
                      toast(`Restaurado: ${r.restored} itens repostos, ${r.removed} retirados`);
                      await syncNow();
                      load();
                    } catch (e: any) { toast(e.message); } finally { setBusy(false); }
                  }}>Restaurar</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function PushSection() {
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { currentSubscription().then((s) => setOn(!!s)).catch(() => setOn(false)); }, []);
  return (
    <section className="settings-card">
      <h3><Icon name="bell" size={16} /> Notificações neste dispositivo</h3>
      <p className="muted">Recebe os lembretes de notas, tarefas e eventos mesmo com a FlyNotes fechada, e um resumo do dia de manhã.</p>
      {isIOS() && !isStandalone() && <p className="banner-inline">📱 No iPhone, instale primeiro a FlyNotes no ecrã principal (Partilhar → Adicionar ao ecrã principal) e ative as notificações a partir do ícone.</p>}
      {!pushSupported() ? <p className="muted">Este browser não suporta notificações push.</p> : (
        <div className="row gap wrap">
          {on ? <>
            <span className="accent-text"><Icon name="check" size={15} /> Ativas neste dispositivo</span>
            <button className="btn" disabled={busy} onClick={async () => { setBusy(true); const n = await testPush().catch(() => 0); toast(n ? 'Notificação de teste enviada' : 'Não foi possível enviar'); setBusy(false); }}>Enviar teste</button>
            <button className="btn" disabled={busy} onClick={async () => { setBusy(true); await disablePush(); setOn(false); setBusy(false); }}>Desativar</button>
          </> : (
            <button className="btn primary" disabled={busy} onClick={async () => {
              setBusy(true);
              try { await enablePush(); setOn(true); toast('Notificações ativadas'); } catch (e: any) { toast(e.message, undefined, 8000); } finally { setBusy(false); }
            }}><Icon name="bell" size={15} /> Ativar notificações</button>
          )}
        </div>
      )}
    </section>
  );
}

/** Web Clipper: extensão para Chrome/Edge que guarda páginas na FlyNotes. */
export function ClipperSection() {
  const [tokens, setTokens] = useState<{ id: string; name: string; createdAt: number; lastUsedAt?: number }[]>([]);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => fetch('/api/clipper?tokens=1').then((r) => r.json()).then((j) => setTokens(j.tokens || [])).catch(() => {});
  useEffect(() => { load(); }, []);
  const create = async () => {
    setBusy(true);
    try {
      const ua = navigator.userAgent;
      const name = `${/Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : 'Navegador'} · ${new Date().toLocaleDateString('pt-PT')}`;
      const r = await fetch('/api/clipper', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'token', name }) });
      const j = await r.json();
      if (!r.ok) return toast(j.error || 'Não foi possível gerar o código');
      setCode(`${location.origin}#${j.token}`);
      load();
    } catch { toast('Sem ligação ao servidor'); } finally { setBusy(false); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(code); toast('Código copiado'); } catch { toast('Selecione o código e copie com Ctrl+C'); } };
  const revoke = async (id: string) => {
    if (!(await confirmDialog('Revogar este código? O navegador que o usa deixa de poder guardar páginas.', { danger: true, ok: 'Revogar' }))) return;
    await fetch('/api/clipper', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'revoke', id }) });
    load();
  };
  return (
    <section className="settings-card">
      <h3><Icon name="globe" size={16} /> Web Clipper (extensão para Chrome e Edge)</h3>
      <p className="muted">Um botão na barra do navegador para guardar artigos, páginas, seleções de texto, marcadores e capturas de ecrã diretamente nas suas notas.</p>
      <ol className="clipper-steps">
        <li><a className="btn" href="/flynotes-clipper.zip" download><Icon name="download" size={15} /> Descarregar a extensão</a> e extrair o ficheiro .zip para uma pasta.</li>
        <li>No navegador, abrir <code>chrome://extensions</code> (no Edge: <code>edge://extensions</code>), ligar o <b>Modo de programador</b> e escolher <b>Carregar expandida</b> / <b>Carregar descompactada</b>, indicando essa pasta.</li>
        <li>Gerar aqui um código de ligação e colá-lo na extensão.</li>
      </ol>
      <button className="btn primary" onClick={create} disabled={busy}>{busy ? 'A gerar…' : 'Gerar código de ligação'}</button>
      {code && (
        <div className="clipper-code">
          <p><b>Copie este código agora</b> — por segurança, não volta a ser mostrado.</p>
          <textarea className="input" readOnly rows={3} value={code} onFocus={(e) => e.currentTarget.select()} aria-label="Código de ligação" />
          <button className="btn" onClick={copy}><Icon name="copy" size={15} /> Copiar código</button>
        </div>
      )}
      {tokens.length > 0 && (
        <table className="table compact">
          <thead><tr><th>Navegador ligado</th><th>Criado</th><th>Último uso</th><th></th></tr></thead>
          <tbody>
            {tokens.map((t) => (
              <tr key={t.id}>
                <td>{t.name}</td>
                <td>{new Date(t.createdAt).toLocaleDateString('pt-PT')}</td>
                <td>{t.lastUsedAt ? relDate(t.lastUsedAt) : 'nunca'}</td>
                <td><button className="btn small" onClick={() => revoke(t.id)}>Revogar</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** Claude e Cursor: código só de leitura para fazerem perguntas sobre as notas (servidor MCP em /api/mcp). */
export function AssistantSection() {
  const [tokens, setTokens] = useState<{ id: string; name: string; createdAt: number; lastUsedAt?: number }[]>([]);
  const [code, setCode] = useState('');
  const [app, setApp] = useState<'claude' | 'cursor' | 'code'>('claude');
  const [busy, setBusy] = useState(false);
  const load = () => fetch('/api/clipper?tokens=mcp').then((r) => r.json()).then((j) => setTokens(j.tokens || [])).catch(() => {});
  useEffect(() => { load(); }, []);
  const post = (body: object) => fetch('/api/clipper', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'mcp', ...body }) });
  const LABEL = { claude: 'Claude', cursor: 'Cursor', code: 'Claude Code' };
  const url = `${location.origin}/api/mcp`;
  const local = location.protocol !== 'https:';
  const create = async () => {
    setBusy(true);
    try {
      const r = await post({ action: 'token', name: LABEL[app] });
      const j = await r.json();
      if (!r.ok) return toast(j.error || 'Não foi possível gerar o código');
      setCode(j.token);
      load();
    } catch { toast('Sem ligação ao servidor'); } finally { setBusy(false); }
  };
  const revoke = async (id: string) => {
    if (!(await confirmDialog('Revogar este código? A aplicação que o usa deixa logo de poder ler as suas notas.', { danger: true, ok: 'Revogar' }))) return;
    try {
      if (!(await post({ action: 'revoke', id })).ok) throw new Error();
      setCode('');
    } catch { toast('Não foi possível revogar o código. Tente de novo.'); }
    load();
  };
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); toast('Copiado'); } catch { toast('Selecione o texto e copie com Ctrl+C'); } };
  const field = (label: string, value: string) => (
    <label className="copy-field"><span>{label}</span>
      <span className="row gap"><input className="input" readOnly value={value} onFocus={(e) => e.currentTarget.select()} /><button type="button" className="btn" onClick={() => copy(value)} aria-label={`Copiar: ${label}`}><Icon name="copy" size={15} /> Copiar</button></span>
    </label>
  );
  const server = { url, headers: { Authorization: `Bearer ${code}` } };
  return (
    <section className="settings-card">
      <h3><Icon name="link" size={16} /> Claude e Cursor</h3>
      <p className="muted">Faça perguntas ao Claude ou ao Cursor sobre as suas notas, tarefas e agenda. Só podem ler: não alteram nem apagam nada. Das notas encriptadas só veem o título.</p>
      <p className="muted">O que for lido para responder é enviado à empresa dessa aplicação. Qualquer pessoa com o código pode ler as suas notas: não o partilhe.</p>
      <div className="seg" role="group" aria-label="Aplicação a ligar">
        {(['claude', 'cursor', 'code'] as const).map((k) => <button key={k} type="button" className={app === k ? 'on' : ''} aria-pressed={app === k} onClick={() => { setApp(k); setCode(''); }}>{LABEL[k]}</button>)}
      </div>
      {app === 'claude' && local && <p className="muted">O Claude só consegue ligar-se a uma FlyNotes publicada na internet. Nesta instalação, só neste computador, use o Cursor ou o Claude Code.</p>}
      {!code && <button className="btn primary" onClick={create} disabled={busy || (app === 'claude' && local)}>{busy ? 'A gerar…' : `Gerar código para o ${LABEL[app]}`}</button>}
      {code && (
        <div className="clipper-code">
          <p><b>Faça a ligação agora</b> — por segurança, o código não volta a ser mostrado.</p>
          {app === 'claude' && <>
            {field('Endereço', url)}
            {field('Código', code)}
            <ol className="clipper-steps">
              <li>No Claude, abrir <a href="https://claude.ai/customize/connectors" target="_blank" rel="noreferrer">Conectores</a> e escolher <b>Add</b> → <b>Add custom connector</b>.</li>
              <li>Colar o endereço e dar o nome <b>FlyNotes</b>.</li>
              <li>Na forma de entrar, escolher <b>API key</b>, colar o código e, em <b>Send as</b>, escolher <b>Authorization: Bearer</b>.</li>
              <li>Se não aparecer <b>API key</b>: em <b>Request headers</b>, escolher <b>authorization</b> e escrever <b>Bearer</b>, um espaço e o código.</li>
              <li>Clicar em <b>Add</b>.</li>
            </ol>
            <p><b>Use a sua conta pessoal.</b> Num plano Team ou Enterprise, o conector fica disponível para toda a organização e todos poderiam ler as suas notas.</p>
          </>}
          {app === 'cursor' && <>
            <p><a className="btn primary" href={`cursor://anysphere.cursor-deeplink/mcp/install?name=flynotes&config=${encodeURIComponent(btoa(JSON.stringify(server)))}`}><Icon name="plus" size={15} /> Adicionar ao Cursor</a></p>
            <p>Se o Cursor não abrir, cole isto no ficheiro <code>.cursor/mcp.json</code> da sua pasta de utilizador:</p>
            <textarea className="input" readOnly rows={10} value={JSON.stringify({ mcpServers: { flynotes: server } }, null, 2)} onFocus={(e) => e.currentTarget.select()} aria-label="Configuração para o Cursor" />
            <button className="btn" onClick={() => copy(JSON.stringify({ mcpServers: { flynotes: server } }, null, 2))}><Icon name="copy" size={15} /> Copiar</button>
          </>}
          {app === 'code' && <>
            <p>Cole este comando no terminal:</p>
            <textarea className="input" readOnly rows={4} value={`claude mcp add --transport http --scope user flynotes ${url} --header "Authorization: Bearer ${code}"`} onFocus={(e) => e.currentTarget.select()} aria-label="Comando para o Claude Code" />
            <button className="btn" onClick={() => copy(`claude mcp add --transport http --scope user flynotes ${url} --header "Authorization: Bearer ${code}"`)}><Icon name="copy" size={15} /> Copiar comando</button>
          </>}
        </div>
      )}
      {tokens.length > 0 && (
        <table className="table compact">
          <thead><tr><th>Aplicação ligada</th><th>Criado</th><th>Último uso</th><th></th></tr></thead>
          <tbody>
            {tokens.map((t) => (
              <tr key={t.id}>
                <td>{t.name}</td>
                <td>{new Date(t.createdAt).toLocaleDateString('pt-PT')}</td>
                <td>{t.lastUsedAt ? relDate(t.lastUsedAt) : 'nunca'}</td>
                <td><button className="btn small" onClick={() => revoke(t.id)}>Revogar</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** Alterar a password de acesso. */
export function PasswordSection() {
  const [open, setOpen] = useState(false);
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [revokeOthers, setRevokeOthers] = useState(true);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const mismatch = !!again && again !== next;
  const tooShort = !!next && next.length < 10;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (next.length < 10) return setErr('A nova password deve ter pelo menos 10 caracteres.');
    if (next !== again) return; // o aviso já aparece junto ao campo
    setBusy(true);
    try {
      const r = await fetch('/api/password', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ current: cur, next, revokeOthers }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return setErr(j.error || 'Não foi possível alterar a password.');
      setCur(''); setNext(''); setAgain(''); setOpen(false);
      toast(revokeOthers ? 'Password alterada. Os outros dispositivos vão pedir a nova password.' : 'Password alterada. Use a nova no próximo login.');
    } catch {
      setErr('Sem ligação ao servidor. A password não foi alterada.');
    } finally {
      setBusy(false);
    }
  };
  const revoke = async () => {
    if (!(await confirmDialog('Terminar a sessão em todos os outros dispositivos? Vão pedir a password para voltar a entrar. As notas não são apagadas.', { ok: 'Terminar sessões' }))) return;
    const r = await fetch('/api/password', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'revoke' }) }).catch(() => null);
    toast(r?.ok ? 'Sessões terminadas nos outros dispositivos' : 'Não foi possível terminar as sessões. Verifique a ligação.');
  };
  const type = show ? 'text' : 'password';
  return (
    <section className="settings-card">
      <h3><Icon name="lock" size={16} /> Password</h3>
      <p className="muted">A password de acesso à FlyNotes. Se perdeu um telemóvel ou entrou num computador que não é seu, termine a sessão nos outros dispositivos.</p>
      {!open ? <div className="row gap wrap"><button className="btn" onClick={() => setOpen(true)}>Alterar password</button><button className="btn" onClick={revoke}>Terminar sessão nos outros dispositivos</button></div> : (
        <form className="pw-form" onSubmit={submit}>
          <label className="field-label" htmlFor="pw-cur">Password atual</label>
          <input id="pw-cur" className="input" type={type} autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} autoFocus />
          <label className="field-label" htmlFor="pw-new">Nova password (mínimo 10 caracteres)</label>
          <input id="pw-new" className="input" type={type} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          {tooShort && <p className="muted small">Faltam {10 - next.length} caracteres.</p>}
          <label className="field-label" htmlFor="pw-again">Repetir a nova password</label>
          <input id="pw-again" className="input" type={type} autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
          {mismatch && <p className="danger-text">As duas passwords novas não coincidem.</p>}
          <label className="pw-show"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Mostrar passwords</label>
          <label className="pw-show"><input type="checkbox" checked={revokeOthers} onChange={(e) => setRevokeOthers(e.target.checked)} /> Terminar a sessão nos outros dispositivos</label>
          {err && <p className="danger-text" role="alert">{err}</p>}
          <div className="pw-actions">
            <button className="btn primary" disabled={busy || !cur || !next || !again}>{busy ? 'A alterar…' : 'Guardar nova password'}</button>
            <button type="button" className="btn" onClick={() => { setOpen(false); setErr(''); setCur(''); setNext(''); setAgain(''); }}>Cancelar</button>
          </div>
        </form>
      )}
    </section>
  );
}

export function PasskeySection() {
  const [creds, setCreds] = useState<{ id: string; name: string; createdAt: number }[]>([]);
  const [busy, setBusy] = useState(false);
  const load = () => passkeyStatus().then((s) => setCreds(s.credentials || []));
  useEffect(() => { load(); }, []);
  return (
    <section className="settings-card">
      <h3><Icon name="lock" size={16} /> Entrar com Face ID / impressão digital</h3>
      <p className="muted">Registe este dispositivo para entrar sem escrever a password (Face ID, Touch ID, impressão digital ou Windows Hello). A password continua a funcionar.</p>
      {!passkeysSupported() ? <p className="muted">Este browser não suporta chaves de acesso.</p> : (
        <button className="btn primary" disabled={busy} onClick={async () => {
          setBusy(true);
          try { await registerPasskey(deviceName()); toast('Dispositivo registado'); load(); }
          catch (e: any) { if (!/abort|cancel|NotAllowed/i.test(String(e?.name || e?.message))) toast(e.message); }
          finally { setBusy(false); }
        }}><Icon name="plus" size={15} /> Registar este dispositivo</button>
      )}
      {creds.length > 0 && (
        <table className="table compact">
          <tbody>
            {creds.map((c) => (
              <tr key={c.id}>
                <td><Icon name="lock" size={14} /> {c.name}</td>
                <td className="muted">registado {relDate(c.createdAt)}</td>
                <td className="actions"><button className="icon-btn small" title="Remover" onClick={async () => { if (await confirmDialog(`Remover “${c.name}”?`, { danger: true, ok: 'Remover' })) { await deletePasskey(c.id); load(); } }}><Icon name="trash" size={14} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function PdfIndexButton() {
  const [state, setState] = useState('');
  return (
    <button className="btn" disabled={!!state} onClick={async () => {
      setState('A preparar…');
      const n = await indexPendingPdfs((d, t) => setState(`A ler PDFs ${d}/${t}…`));
      setState('');
      toast(n ? `${n} PDF(s) tornados pesquisáveis` : 'Todos os PDFs já estão pesquisáveis');
    }}><Icon name="search" size={15} /> {state || 'Tornar PDFs pesquisáveis'}</button>
  );
}

export function AttachmentsSection() {
  const [busy, setBusy] = useState<string | null>(null);
  const [rep, setRep] = useState<AttachmentReport | null>(null);
  const [web, setWeb] = useState<{ notes: number; images: number; lost: number } | null>(null);
  const [thumbs, setThumbs] = useState<{ total: number; missing: string[] } | null>(null);
  const [err, setErr] = useState('');
  const run = async () => {
    setBusy('A verificar…'); setErr(''); setRep(null);
    try { setRep(await checkAttachments((d, t) => setBusy(`A verificar… ${d} de ${t}`))); setWeb(await import('../lib/webImages').then((m) => m.webImageStatus()).catch(() => null)); setThumbs(await import('../lib/thumbs').then((m) => m.thumbStatus()).catch(() => null)); }
    catch (e: any) { setErr(e?.message || String(e)); }
    finally { setBusy(null); }
  };
  const keepWeb = async () => {
    setBusy('A guardar imagens…'); setErr('');
    try {
      const { keepClippedImages, webImageStatus } = await import('../lib/webImages');
      const n = await keepClippedImages({ retry: true, onProgress: (i, t, s) => setBusy(`A guardar imagens… nota ${i} de ${t} (${s} guardadas)`) });
      toast(n < 0 ? 'As imagens já estão a ser guardadas em segundo plano.' : n === 1 ? '1 imagem guardada.' : `${n} imagens guardadas.`);
      setWeb(await webImageStatus());
    } catch (e: any) { setErr(e?.message || String(e)); }
    finally { setBusy(null); }
  };
  const migrate = async () => {
    setBusy('A copiar…'); setErr('');
    try {
      const r = await migrateAttachments((n) => setBusy(`A copiar… ${n}`));
      if (r.failed) setErr(`${r.copied} copiados; ${r.failed} não foi possível copiar. ${r.error || ''}`);
      else toast(`${r.copied} anexos copiados para o Cloudflare R2.`);
      setRep(await checkAttachments());
    } catch (e: any) { setErr(e?.message || String(e)); }
    finally { setBusy(null); }
  };
  return (
    <section className="settings-card">
      <h3><Icon name="image" size={16} /> Imagens e anexos</h3>
      <p className="muted">Se alguma imagem ou anexo aparecer com um ponto de interrogação, verifique aqui. Os que este dispositivo ainda tiver são enviados de novo.</p>
      <button className="btn" onClick={run} disabled={!!busy}>{busy || 'Verificar imagens e anexos'}</button>
      {err && <p className="danger-text">{err}</p>}
      {rep && (
        <div className="att-report">
          {rep.inBlob > 0 && (
            <p>📦 {rep.inBlob} anexos ainda estão no armazenamento antigo (Vercel Blob) e vão sendo copiados para o Cloudflare R2 à medida que são abertos.{' '}
              <button className="link-btn" disabled={!!busy} onClick={migrate}>Copiar todos agora</button></p>
          )}
          {rep.stores?.hasOld && (rep.stores.missing + rep.stores.different === 0 ? (
            <p>✅ Armazenamento antigo (Vercel): os {rep.stores.old} ficheiros estão todos no Cloudflare R2, com o mesmo tamanho.</p>
          ) : (
            <p>⚠️ Armazenamento antigo (Vercel): {rep.stores.copied} de {rep.stores.old} ficheiros estão no Cloudflare R2; faltam {rep.stores.missing}{rep.stores.different > 0 ? ` e ${rep.stores.different} têm tamanho diferente` : ''}. Não apague ainda o armazenamento da Vercel.{' '}
              {rep.stores.missing > 0 && rep.inBlob === 0 && <button className="link-btn" disabled={!!busy} onClick={migrate}>Copiar todos agora</button>}</p>
          ))}
          {rep.stores?.mode === 'fs' && <p className="muted">Esta aplicação guarda os anexos neste computador. Para verificar os da nuvem, abra o endereço da sua FlyNotes no navegador.</p>}
          {rep.unknown > 0 && <p>⚠️ Não foi possível verificar {rep.unknown} anexos. Tente de novo dentro de momentos.</p>}
          {rep.missing === 0 ? (
            rep.unknown === 0 && <p>✅ Os {rep.total} anexos das notas estão todos {rep.stores?.mode === 'fs' ? 'neste computador' : 'no servidor'}.</p>
          ) : (
            <>
              <p><strong>{rep.missing}</strong> de {rep.total} anexos não estão no servidor.</p>
              {rep.recovered > 0 && <p>🔄 {rep.recovered} estão neste dispositivo e vão ser enviados agora (pode demorar alguns minutos).</p>}
              {rep.lost.length > 0 && (
                <>
                  <p>⚠️ {rep.missing - rep.recovered} não estão neste dispositivo. Abra a FlyNotes no dispositivo onde importou ou criou estas notas e repita a verificação; se já não os tiver, importe de novo essas notas do Evernote. Notas afetadas ({rep.lost.length}):</p>
                  <ul className="att-lost">
                    {rep.lost.slice(0, 50).map((l) => (
                      <li key={l.noteId}><button className="link-btn" onClick={() => openNote(l.noteId)}>{l.title}</button> <span className="muted">({l.count})</span></li>
                    ))}
                    {rep.lost.length > 50 && <li className="muted">… e mais {rep.lost.length - 50}</li>}
                  </ul>
                </>
              )}
            </>
          )}
          {thumbs && thumbs.total > 0 && <p className="muted">Miniaturas das listas: {thumbs.total - thumbs.missing.length} de {thumbs.total} imagens.{thumbs.missing.length > 0 ? ' As que faltam são criadas sozinhas com a FlyNotes aberta no computador.' : ''}</p>}
          {web && web.images > 0 && (
            <p>🌐 Páginas recortadas: {web.images === 1 ? '1 imagem ainda está' : `${web.images} imagens ainda estão`} só no site de origem{web.lost > 0 ? (web.lost === 1 ? '; 1 já não existe ou o site não a deixa copiar' : `; ${web.lost} já não existem ou o site não as deixa copiar`) : ''}.{' '}
              <button className="link-btn" disabled={!!busy} onClick={keepWeb}>{web.lost === web.images ? 'Tentar de novo' : 'Guardar agora'}</button></p>
          )}
          {rep.pendingHere > 0 && <p className="muted">Neste dispositivo há {rep.pendingHere} anexos à espera de envio.{rep.lastError ? ` Último erro: ${rep.lastError}` : ''}</p>}
        </div>
      )}
    </section>
  );
}
