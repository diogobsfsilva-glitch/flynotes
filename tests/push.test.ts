import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

process.env.FLYNOTES_DATA_DIR = mkdtempSync(path.join(tmpdir(), 'fn-push-'));
const { db } = await import('../api/_lib/db.js');
const { tick } = await import('../api/_lib/push.js');

test('avisos: contam os eventos repetidos que chegaram à hora, e só esses', async () => {
  const q = await db();
  const now = Date.now(), H = 3600000, D = 24 * H;
  const add = (id: string, data: object) => q(`insert into docs (id, type, data, updated_at) values ($1, 'event', $2, $3)`, [id, JSON.stringify({ title: id, reminderMin: 60, tz: 'UTC', repeat: null, ...data }), now]);
  const daily = { freq: 'daily', interval: 1 };
  await add('unico', { start: now + H - 60000, end: now + 2 * H });
  await add('serie', { start: now - 30 * D + H - 60000, end: now - 30 * D + 2 * H, repeat: daily });
  await add('mais tarde', { start: now - 30 * D + 3 * H, end: now - 30 * D + 4 * H, repeat: daily });
  await add('acabou', { start: now - 30 * D + H - 60000, end: now - 30 * D + 2 * H, repeat: { ...daily, until: new Date(now - 5 * D).toISOString().slice(0, 10) } });
  await add('estragada', { start: 'x', end: 'y', repeat: daily });
  await q(`insert into push_subs (endpoint, data, created_at) values ('http://127.0.0.1:9/x', $1, $2)`, [JSON.stringify({ endpoint: 'http://127.0.0.1:9/x', keys: { p256dh: 'x', auth: 'y' } }), now]);
  assert.equal((await tick()).checked, 2);
});
