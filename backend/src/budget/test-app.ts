// Application Hono de test : les routes du budget, avec l'utilisateur choisi par l'en-tête x-user (1 ou 2).
import { Hono } from 'hono';
import { run } from '../database/connection.ts';
import type { Env } from '../http/session.ts';
import { HTTPException } from 'hono/http-exception';
import type { User } from '../../../shared/types.ts';

for (const id of [1, 2]) run('INSERT INTO users (id, username, display_name, password_hash) VALUES (?, ?, ?, ?)', id, `u${id}`, `U${id}`, 'x');

export function testApp(mount: (app: Hono<Env>) => void) {
  const app = new Hono<Env>();
  app.onError((err, c) => (err instanceof HTTPException ? c.json({ error: err.message }, err.status) : c.json({ error: String(err) }, 500)));
  app.use('*', async (c, next) => {
    c.set('user', { id: Number(c.req.header('x-user') ?? 1) } as User);
    await next();
  });
  mount(app);
  return async <T = unknown>(method: string, path: string, body?: unknown, user = 1) => {
    const res = await app.request(path, {
      method,
      headers: { 'content-type': 'application/json', 'x-user': String(user) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as T };
  };
}
