// FlyNotes para computador (Windows, Mac, Linux): uma janela com a aplicação e, dentro dela,
// o mesmo servidor da instalação local, com a base de dados guardada na pasta de dados do utilizador.
import { app, BrowserWindow, Menu, dialog, shell, session, clipboard, nativeTheme, ipcMain } from 'electron';
import path from 'node:path';
import os from 'node:os';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { fetchAll, runMerge, scratchNote, type Api, type Sent } from './merge.js';

const REPO = 'diogobsfsilva-glitch/flynotes';
const PORT = 47615; // fixo: os dados guardados no navegador interno ficam associados a este endereço
const userData = app.getPath('userData');
const envFile = path.join(userData, 'flynotes.env');
const prefsFile = path.join(userData, 'desktop.json');

type Prefs = { cloudUrl?: string; lan?: boolean; skipVersion?: string; bounds?: { width: number; height: number; x?: number; y?: number; maximized?: boolean } };
/** Mesma origem da aplicação. Comparar só o início do texto aceitava «http://127.0.0.1:47615@outro-site». */
const isApp = (url: string) => { try { return new URL(url).origin === baseUrl; } catch { return false; } };
const readPrefs = (): Prefs => { try { return JSON.parse(readFileSync(prefsFile, 'utf8')); } catch { return {}; } };
const writePrefs = (p: Prefs) => { try { writeFileSync(prefsFile, JSON.stringify(p, null, 2)); } catch { /* sem permissão */ } };

let win: BrowserWindow | null = null;
let baseUrl = '';
let firstRun = false;
let cloudMode = false; // a janela mostra a instalação na nuvem em vez das notas deste computador

// Uma só cópia aberta: abrir de novo traz a janela existente para a frente
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

function portFree(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const s = net.createServer().once('error', () => resolve(false)).once('listening', () => s.close(() => resolve(true)));
    s.listen(port, host);
  });
}

async function startBackend() {
  process.env.FLYNOTES_DATA_DIR = path.join(userData, 'data');
  delete process.env.DATABASE_URL; delete process.env.POSTGRES_URL; delete process.env.BLOB_READ_WRITE_TOKEN; delete process.env.VERCEL;
  const { loadConfig, startServer } = await import('../../server/app.js');
  ({ firstRun } = loadConfig(envFile));
  const prefs = readPrefs();
  const host = prefs.lan ? '0.0.0.0' : '127.0.0.1';
  let port = PORT;
  if (!(await portFree(port, host))) port = 0; // porta ocupada por outro programa: usa uma livre
  const server = await startServer({ port, host, webDir: path.join(__dirname, '..', 'web') });
  const real = (server.address() as net.AddressInfo).port;
  baseUrl = `http://127.0.0.1:${real}`;
  return real;
}

/** Entra automaticamente: a janela do computador não pede a password (só o telemóvel, se o acesso na rede estiver ligado). */
async function signIn() {
  const { sessionCookie } = await import('../../api/_lib/auth.js');
  const [pair] = sessionCookie().split(';');
  const [name, value] = pair.split('=');
  await session.defaultSession.cookies.set({ url: baseUrl, name, value, httpOnly: true, sameSite: 'lax', expirationDate: Date.now() / 1000 + 180 * 86400 });
}

function lanAddress() {
  return Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address;
}

function createWindow() {
  const prefs = readPrefs();
  const b = prefs.bounds || { width: 1280, height: 840 };
  win = new BrowserWindow({
    width: b.width, height: b.height, x: b.x, y: b.y,
    minWidth: 380, minHeight: 500,
    title: 'FlyNotes',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1a1a1a' : '#ffffff',
    autoHideMenuBar: process.platform !== 'darwin',
    show: false,
    icon: path.join(__dirname, '..', 'resources', 'icon.png'),
    webPreferences: { contextIsolation: true, sandbox: true, spellcheck: true, preload: path.join(__dirname, 'preload.cjs') },
  });
  if (prefs.bounds?.maximized) win.maximize();
  win.once('ready-to-show', () => win?.show());
  win.webContents.on('did-fail-load', (_e, code, _desc, _url, isMainFrame) => { if (isMainFrame && code !== -3) offlineDialog(); });
  win.loadURL(baseUrl + '/').catch(() => {}); // a falha é tratada em did-fail-load
  // Ligações externas abrem no navegador do sistema; as da própria app abrem numa janela nova
  win.webContents.setWindowOpenHandler(({ url }) => {
    // about:blank: janela de impressão / PDF de uma nota
    if (isApp(url) || url === 'about:blank') return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, icon: path.join(__dirname, '..', 'resources', 'icon.png') } };
    if (/^(https?|mailto|tel|cursor):/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!isApp(url)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  // Microfone (gravações e ditado) e câmara (fotografias): só para a própria app
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(isApp(wc.getURL()) && ['media', 'notifications', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen'].includes(permission)));
  win.on('close', () => {
    if (!win) return;
    const p = readPrefs();
    p.bounds = { ...win.getNormalBounds(), maximized: win.isMaximized() };
    writePrefs(p);
  });
  win.on('closed', () => { win = null; });
}

const GUIDE_URL = () => `https://github.com/${REPO}/blob/main/docs/INSTALAR.md`;

// Ações pedidas pelo menu Ajuda da própria aplicação (o menu do Windows fica escondido até carregar em Alt)
function setupBridge() {
  const fromApp = (e: Electron.IpcMainInvokeEvent) => e.sender === win?.webContents && isApp(e.senderFrame?.url || '');
  ipcMain.handle('fn:info', (e) => (fromApp(e) ? { version: app.getVersion(), lan: !!readPrefs().lan, cloud: cloudMode ? baseUrl : null } : null));
  ipcMain.handle('fn:action', (e, action: string) => {
    if (!fromApp(e)) return false;
    if (action === 'updates') checkUpdates(true);
    else if (action === 'dataFolder') shell.openPath(userData);
    else if (action === 'phone' && !cloudMode) showPhoneInfo();
    else if (action === 'cloudOff' && cloudMode) leaveCloud();
    else if (action === 'restart') restart();
    else if (action === 'guide') shell.openExternal(GUIDE_URL());
    else return false;
    return true;
  });
  ipcMain.handle('fn:cloudLogin', (e, url: unknown, password: unknown) => (fromApp(e) && !cloudMode ? cloudLogin(String(url || ''), String(password || '')) : null));
  ipcMain.handle('fn:cloudConnect', (e, merge: unknown) => (fromApp(e) && !cloudMode ? cloudConnect(merge === true) : null));
}

function restart() { app.relaunch(); app.exit(0); }

// ---------- Ligação à FlyNotes na nuvem ----------
const mergeFile = path.join(userData, 'cloud-merge.json'); // por endereço: o que já foi enviado (evita duplicados)
let cloudTarget = '';

/** Pedidos com a sessão (cookies) e a ligação do próprio programa, incluindo o proxy da empresa se houver. */
const apiFor = (origin: string): Api => (p, init) => session.defaultSession.fetch(origin + p, { ...init, credentials: 'include' });

function parseCloudUrl(text: string): string {
  const t = text.trim();
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(t) ? t : 'https://' + t); } catch { throw new Error('O endereço não é válido. Exemplo: https://a-minha-flynotes.vercel.app'); }
  // Sem https a password passava à vista na rede; a exceção é este próprio computador
  if (u.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(u.hostname)) throw new Error('O endereço tem de começar por https://');
  if (u.origin === baseUrl) throw new Error('Esse é o endereço da FlyNotes deste computador. Escreva o da nuvem.');
  return u.origin;
}

async function cloudLogin(url: string, password: string) {
  try {
    const origin = parseCloudUrl(url);
    const api = apiFor(origin);
    const what = await api('/api/blob-upload?health=1', { signal: AbortSignal.timeout(30000) }).catch(() => null);
    if (!what) return { error: 'Não foi possível chegar a esse endereço. Verifique-o e a ligação à internet.' };
    const info = await what.json().catch(() => null) as { mode?: string } | null;
    if (!info?.mode) return { error: 'Esse endereço não parece ser uma FlyNotes, ou é de uma versão antiga. Abra-o no navegador para confirmar.' };
    const r = await api('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }), signal: AbortSignal.timeout(30000) });
    if (!r.ok) return { error: (await r.json().catch(() => ({})) as { error?: string }).error || `A nuvem recusou a entrada (${r.status})` };
    cloudTarget = origin;
    const mine = (await fetchAll(apiFor(baseUrl))).filter((d) => !d.deleted);
    return { notes: mine.filter((d) => d.type === 'note' && !d.data.trashed).length + (scratchNote(mine) ? 1 : 0), tasks: mine.filter((d) => d.type === 'task').length };
  } catch (e: any) { return { error: String(e?.message || e) }; }
}

async function cloudConnect(merge: boolean) {
  if (!cloudTarget) return { error: 'Entre primeiro na nuvem.' };
  try {
    let result = { added: 0, same: 0, problems: [] as string[] };
    if (merge) {
      let all: Record<string, Sent> = {};
      try { all = JSON.parse(readFileSync(mergeFile, 'utf8')); } catch { /* primeira vez */ }
      const { sent, ...r } = await runMerge(apiFor(baseUrl), apiFor(cloudTarget), all[cloudTarget] || {}, (t) => win?.webContents.send('fn:progress', t));
      writeFileSync(mergeFile, JSON.stringify({ ...all, [cloudTarget]: sent }));
      result = r;
    }
    await session.defaultSession.cookies.flushStore();
    writePrefs({ ...readPrefs(), cloudUrl: cloudTarget });
    if (readPrefs().cloudUrl !== cloudTarget) throw new Error('Não foi possível guardar a configuração neste computador.');
    return result;
  } catch (e: any) { return { error: String(e?.message || e) }; }
}

function backToLocal() {
  const { cloudUrl: _c, ...rest } = readPrefs();
  writePrefs(rest);
  restart();
}

async function leaveCloud() {
  const r = await dialog.showMessageBox(win!, {
    type: 'question', buttons: ['Usar só neste computador', 'Cancelar'], defaultId: 1, cancelId: 1,
    message: 'Deixar de usar a FlyNotes da nuvem neste computador?',
    detail: 'A aplicação reinicia e volta a mostrar as notas guardadas neste computador. As notas da nuvem continuam na nuvem, mas as que criou lá não aparecem aqui. Pode voltar a ligar quando quiser.',
  });
  if (r.response !== 0) return;
  await session.defaultSession.cookies.remove(baseUrl, 'fn_session').catch(() => {});
  await session.defaultSession.cookies.flushStore();
  backToLocal();
}

let asking = false;
/** Só acontece antes da primeira sincronização: depois disso a aplicação abre sem rede. */
async function offlineDialog() {
  if (asking || !win) return;
  asking = true;
  win.show();
  const r = await dialog.showMessageBox(win, {
    type: 'warning', buttons: cloudMode ? ['Tentar de novo', 'Usar só neste computador', 'Sair'] : ['Tentar de novo', 'Sair'], defaultId: 0,
    message: 'Não foi possível abrir a FlyNotes', detail: cloudMode ? `Verifique a ligação à internet.\n${baseUrl}` : 'Tente de novo ou volte a abrir a aplicação.',
  });
  asking = false;
  if (r.response === 0) win?.loadURL(baseUrl + '/').catch(() => {});
  else if (cloudMode && r.response === 1) backToLocal();
  else app.quit();
}

function buildMenu() {
  const prefs = readPrefs();
  const isMac = process.platform === 'darwin';
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: 'appMenu' as const }] : []),
    { label: 'Ficheiro', submenu: [isMac ? { role: 'close', label: 'Fechar janela' } : { role: 'quit', label: 'Sair' }] },
    { label: 'Editar', submenu: [
      { role: 'undo', label: 'Anular' }, { role: 'redo', label: 'Refazer' }, { type: 'separator' },
      { role: 'cut', label: 'Cortar' }, { role: 'copy', label: 'Copiar' }, { role: 'paste', label: 'Colar' }, { role: 'selectAll', label: 'Selecionar tudo' },
    ] },
    { label: 'Ver', submenu: [
      { role: 'reload', label: 'Recarregar' }, { type: 'separator' },
      { role: 'zoomIn', label: 'Aumentar' }, { role: 'zoomOut', label: 'Diminuir' }, { role: 'resetZoom', label: 'Tamanho normal' },
      { type: 'separator' }, { role: 'togglefullscreen', label: 'Ecrã inteiro' },
    ] },
    ...(cloudMode ? [] : [{ label: 'Telemóvel', submenu: [
      { label: 'Permitir acesso a partir do telemóvel (mesma rede Wi-Fi)', type: 'checkbox', checked: !!prefs.lan, click: (item) => toggleLan(item.checked) },
      { label: 'Como ligar o telemóvel…', click: showPhoneInfo },
    ] } as Electron.MenuItemConstructorOptions]),
    { label: 'Ajuda', submenu: [
      cloudMode
        ? { label: 'Usar só neste computador…', click: leaveCloud }
        : { label: 'Ligar à minha FlyNotes na nuvem…', click: () => win?.webContents.executeJavaScript("window.dispatchEvent(new Event('fn:cloud'))") },
      { type: 'separator' },
      { label: 'Abrir a pasta dos dados', click: () => shell.openPath(userData) },
      { label: 'Procurar atualizações', click: () => checkUpdates(true) },
      { label: 'Guia de instalação e ajuda', click: () => shell.openExternal(GUIDE_URL()) },
      { label: 'Apoiar a FlyNotes (Ko-fi)', click: () => shell.openExternal('https://ko-fi.com/dfs78035') },
      { type: 'separator' },
      { label: 'Ferramentas de programador', role: 'toggleDevTools' },
      { label: `Versão ${app.getVersion()}`, enabled: false },
    ] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function toggleLan(on: boolean) {
  const p = readPrefs(); p.lan = on; writePrefs(p);
  const r = await dialog.showMessageBox(win!, {
    type: 'info', buttons: ['Reiniciar agora', 'Mais tarde'], defaultId: 0,
    message: on ? 'Acesso a partir do telemóvel ligado' : 'Acesso a partir do telemóvel desligado',
    detail: on ? 'Depois de reiniciar, o telemóvel pode abrir a FlyNotes enquanto estiver na mesma rede Wi-Fi e esta janela estiver aberta. Use o menu Telemóvel → Como ligar o telemóvel.' : 'Depois de reiniciar, só este computador acede à FlyNotes.',
  });
  if (r.response === 0) { app.relaunch(); app.exit(0); }
}

async function showPhoneInfo() {
  const prefs = readPrefs();
  const ip = lanAddress();
  const port = new URL(baseUrl).port;
  if (!prefs.lan) {
    const r = await dialog.showMessageBox(win!, { type: 'info', buttons: ['Ligar agora', 'Cancelar'], message: 'O acesso a partir do telemóvel está desligado', detail: 'Ligue-o para abrir a FlyNotes no telemóvel quando estiver na mesma rede Wi-Fi que este computador.' });
    if (r.response === 0) toggleLan(true);
    return;
  }
  const url = ip ? `http://${ip}:${port}` : '(sem rede)';
  const r = await dialog.showMessageBox(win!, {
    type: 'info', buttons: ['Copiar endereço', 'Copiar password', 'Fechar'], defaultId: 2,
    message: 'Abrir a FlyNotes no telemóvel',
    detail: `1. Ligue o telemóvel à mesma rede Wi-Fi.\n2. No navegador do telemóvel, abra:\n     ${url}\n3. Entre com a password:\n     ${process.env.FLYNOTES_PASSWORD}\n   (ou a que escolheu em Definições → Password, se a mudou)\n\nSó funciona com esta janela aberta. Para ter a FlyNotes no telemóvel em qualquer lugar, use a instalação na nuvem (ver Ajuda → Guia de instalação).`,
  });
  if (r.response === 0) clipboard.writeText(url);
  if (r.response === 1) clipboard.writeText(process.env.FLYNOTES_PASSWORD || '');
}

/** Avisa quando há uma versão nova no GitHub (sem a descarregar sozinha). */
async function checkUpdates(manual: boolean) {
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'FlyNotes-Desktop' } });
    if (!r.ok) throw new Error(String(r.status));
    const rel = await r.json() as { tag_name: string; html_url: string };
    const latest = String(rel.tag_name || '').replace(/^v/, '');
    const newer = latest.split('.').map(Number).some((n, i, a) => {
      const cur = app.getVersion().split('.').map(Number);
      for (let k = 0; k < Math.max(a.length, cur.length); k++) { if ((a[k] || 0) !== (cur[k] || 0)) return (a[k] || 0) > (cur[k] || 0); }
      return false;
    });
    const prefs = readPrefs();
    if (!newer) { if (manual) dialog.showMessageBox(win!, { type: 'info', message: 'Tem a versão mais recente', detail: `FlyNotes ${app.getVersion()}` }); return; }
    if (!manual && prefs.skipVersion === latest) return;
    const res = await dialog.showMessageBox(win!, {
      type: 'info', buttons: ['Descarregar', 'Mais tarde', 'Ignorar esta versão'], defaultId: 0, cancelId: 1,
      message: `Está disponível a FlyNotes ${latest}`,
      detail: `Tem a versão ${app.getVersion()}. Descarregue e instale a nova por cima desta; as suas notas mantêm-se.`,
    });
    if (res.response === 0) shell.openExternal(rel.html_url);
    if (res.response === 2) writePrefs({ ...prefs, skipVersion: latest });
  } catch {
    if (manual) dialog.showMessageBox(win!, { type: 'warning', message: 'Não foi possível procurar atualizações', detail: 'Verifique a ligação à internet e tente de novo.' });
  }
}

app.whenReady().then(async () => {
  try {
    const cloud = readPrefs().cloudUrl;
    if (cloud) { baseUrl = cloud; cloudMode = true; }
    else { await startBackend(); await signIn(); }
  } catch (e: any) {
    dialog.showErrorBox('A FlyNotes não conseguiu arrancar', `${e?.message || e}\n\nOs seus dados estão em:\n${userData}`);
    app.exit(1);
    return;
  }
  setupBridge();
  buildMenu();
  createWindow();
  if (firstRun) {
    win!.webContents.once('did-finish-load', () => dialog.showMessageBox(win!, {
      type: 'info', message: 'Bem-vindo à FlyNotes',
      detail: `As suas notas ficam guardadas neste computador, em:\n${userData}\n\nJá usa a FlyNotes na nuvem? Vá a Ajuda → Ligar à minha FlyNotes na nuvem, para ver aqui as mesmas notas.\n\nNeste computador entra sem password. A password abaixo só é precisa para abrir a FlyNotes no telemóvel (menu Telemóvel):\n\n${process.env.FLYNOTES_PASSWORD}\n\nPode mudá-la em Definições → Password.`,
    }));
  }
  setTimeout(() => checkUpdates(false), 8000);
  app.on('activate', () => { if (!win) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
