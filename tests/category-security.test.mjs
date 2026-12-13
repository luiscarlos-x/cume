import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { randomUUID as uuid } from 'node:crypto';
test('Visibilidade das categorias por usuário', async () => {
  const db = new PGlite();
  await db.exec(
    `create role anon nologin;create role authenticated nologin;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;`,
  );
  for (const f of (await readdir('supabase/migrations')).filter((f) => f.endsWith('.sql')).sort())
    await db.exec(await readFile('supabase/migrations/' + f, 'utf8'));
  const q = async (s, p = []) => (await db.query(s, p)).rows,
    as = async (id) => {
      await db.exec('reset role');
      await q("select set_config('request.jwt.claim.sub',$1,false)", [id]);
      await db.exec('set role authenticated');
    },
    A = uuid(),
    B = uuid(),
    C = uuid();
  for (const [id, n] of [
    [A, 'a'],
    [B, 'b'],
    [C, 'c'],
  ])
    await q("insert into auth.users values($1,$2,now(),'{}')", [id, n + '@cume.invalid']);
  await as(A);
  const h = (await q("select public.create_household('Casa') id"))[0].id,
    t = (await q("select public.create_invite($1,'b@cume.invalid') t", [h]))[0].t;
  const personal = (
    await q("insert into public.categories(name,kind) values ('Leitura','expense') returning id")
  )[0].id;
  const shared = (
    await q("insert into public.categories(name,kind,household_id) values ('Livros','expense',$1) returning id", [
      h,
    ])
  )[0].id;
  const hide = (id) => q('insert into public.hidden_categories(category_id) values($1)', [id]);
  await hide(personal);
  await hide(shared);
  await as(B);
  await q('select public.accept_invite($1)', [t]);
  assert.equal((await q('select * from public.hidden_categories')).length, 0);
  await assert.rejects(hide(personal));
  await assert.rejects(q('insert into public.hidden_categories(user_id,category_id) values($1,$2)', [A, shared]));
  await hide(shared);
  await q('delete from public.hidden_categories');
  await as(C);
  await assert.rejects(hide(shared));
  await as(A);
  assert.equal((await q('select * from public.hidden_categories')).length, 2);
  await q('delete from public.hidden_categories where category_id=$1', [personal]);
  assert.equal((await q('select * from public.hidden_categories')).length, 1);
  await db.close();
});
