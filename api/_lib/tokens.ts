// Códigos de ligação revogáveis. Cada tipo só serve para o que foi criado:
// o do Web Clipper cria notas; o do Claude/Cursor (mcp) só lê.
import { randomBytes } from 'node:crypto';
import { safeEqual, sign } from './auth.js';
import { db, getMetaValue, setMetaValue } from './db.js';

export type Kind = 'clipper' | 'mcp';
export type Token = { id: string; name: string; createdAt: number; lastUsedAt?: number };
const PREFIX: Record<Kind, string> = { clipper: 'fnc', mcp: 'fnm' };
const listKey = (k: Kind) => `${k}_tokens`;
// O último uso fica à parte da lista: gravá-lo nunca pode repor um código que acabou de ser revogado
const usedKey = (k: Kind, id: string) => `${k}_used:${id}`;

export const newId = (n = 20) => randomBytes(24).toString('base64url').replace(/[-_]/g, 'x').slice(0, n);

export async function findToken(req: Request, kind: Kind): Promise<Token | null> {
  const m = (req.headers.get('authorization') || '').match(/^Bearer\s+(fn[cm])_([A-Za-z0-9]+)\.([A-Za-z0-9_-]+)\s*$/i);
  if (!m || m[1] !== PREFIX[kind] || !safeEqual(sign(`${kind}:${m[2]}`), m[3])) return null;
  return (await getMetaValue<Token[]>(listKey(kind), [])).find((t) => t.id === m[2]) || null; // revogado = já não está na lista
}

export async function listTokens(kind: Kind): Promise<Token[]> {
  const list = await getMetaValue<Token[]>(listKey(kind), []);
  return Promise.all(list.map(async (t) => ({ ...t, lastUsedAt: await getMetaValue<number | undefined>(usedKey(kind, t.id), t.lastUsedAt) })));
}

export async function createToken(kind: Kind, name: string): Promise<(Token & { token: string }) | null> {
  const list = await getMetaValue<Token[]>(listKey(kind), []);
  if (list.length >= 10) return null;
  const t: Token = { id: newId(16), name: name.slice(0, 60), createdAt: Date.now() };
  await setMetaValue(listKey(kind), [...list, t]);
  // O código completo só é mostrado uma vez; o servidor guarda apenas o identificador
  return { token: `${PREFIX[kind]}_${t.id}.${sign(`${kind}:${t.id}`)}`, ...t };
}

export async function revokeToken(kind: Kind, id: string) {
  await setMetaValue(listKey(kind), (await getMetaValue<Token[]>(listKey(kind), [])).filter((t) => t.id !== id));
  await (await db())(`delete from app_meta where key = $1`, [usedKey(kind, id)]);
}

export async function touchToken(kind: Kind, id: string) {
  const now = Date.now();
  if (now - (await getMetaValue<number>(usedKey(kind, id), 0)) > 60000) await setMetaValue(usedKey(kind, id), now);
}
