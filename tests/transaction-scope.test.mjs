import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { randomUUID as uuid } from 'node:crypto';
import { canUseAccount, matchingCategory, scopeBlock } from '../lib/transaction-scope.ts';
import { seed } from '../lib/finance.ts';

test('Edição do âmbito de um lançamento', async (testCase) => {
  const db = new PGlite();
  testCase.after(() => db.close());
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
  const account = (
    await q(
      "insert into public.accounts(name,type,opening_on,opening_balance_cents) values ('Bolso','bank','2020-01-01',10000) returning id",
    )
  )[0].id;
  const wallet = (
    await q(
      "insert into public.accounts(name,type,opening_on,household_id) values ('Caixa','cash','2020-01-01',$1) returning id",
      [h],
    )
  )[0].id;
  const personal = (
    await q("insert into public.categories(name,kind) values('Mercado','expense') returning id")
  )[0].id;
  const original = (
    await q(
      "insert into public.transactions(account_id,category_id,kind,amount_cents,occurred_on,status,description) values($1,$2,'expense',2500,'2020-02-01','confirmed','Pedido') returning *",
      [account, personal],
    )
  )[0];
  const see = () => q('select * from public.transactions where id=$1', [original.id]);
  const share = (house) =>
    q("update public.transactions set scope='household',household_id=$1 where id=$2 returning *", [
      house,
      original.id,
    ]);
  const unshare = () =>
    q("update public.transactions set scope='personal',household_id=null where id=$1 returning *", [original.id]);
  await as(B);
  await q('select public.accept_invite($1)', [t]);
  assert.deepEqual(await see(), []);
  await as(C);
  const outside = (await q("select public.create_household('Outra casa') id"))[0].id;
  await as(A);
  await assert.rejects(share(outside), /permissão/);
  const moved = (await share(h))[0];
  assert.deepEqual(
    {
      ...moved,
      scope: original.scope,
      household_id: null,
      category_id: personal,
      updated_at: original.updated_at,
    },
    original,
  );
  assert.equal(moved.scope, 'household');
  assert.equal(moved.household_id, h);
  assert.notEqual(moved.category_id, personal);
  await as(B);
  assert.equal((await see())[0].id, original.id);
  assert.deepEqual(await unshare(), []);
  assert.deepEqual(await q('select id from public.categories where id=$1', [personal]), []);
  await as(A);
  const restored = (await unshare())[0];
  assert.deepEqual({ ...restored, updated_at: original.updated_at }, original);
  await as(B);
  assert.deepEqual(await see(), []);
  await as(A);
  assert.equal((await share(h))[0].category_id, moved.category_id);
  assert.equal(
    (await q("select * from public.audit_events where entity_id=$1 and action='UPDATE'", [original.id])).length,
    3,
  );
  await q('update public.transactions set account_id=$1 where id=$2', [wallet, original.id]);
  await assert.rejects(unshare(), /Conta não autorizada/);
  await q("update public.transactions set scope='personal',household_id=null,account_id=$1 where id=$2", [
    account,
    original.id,
  ]);
  await q("update public.transactions set scope='household',household_id=$1,category_id=$2 where id=$3", [
    h,
    moved.category_id,
    original.id,
  ]);
  await q("select public.set_transaction_split($1,$2,'equal')", [
    original.id,
    JSON.stringify([
      { user_id: A, share_cents: 1250 },
      { user_id: B, share_cents: 1250 },
    ]),
  ]);
  await assert.rejects(unshare(), /rateio/);
  assert.equal((await see())[0].scope, 'household');
  await as(B);
  const mine = (
    await q(
      "insert into public.transactions(account_id,household_id,scope,category_id,kind,amount_cents,occurred_on,status,description) values($1,$2,'household',$3,'expense',100,'2020-04-01','planned','Compra') returning id",
      [wallet, h, moved.category_id],
    )
  )[0].id;
  await as(A);
  await q('select public.remove_member($1,$2)', [h, B]);
  await as(B);
  await assert.rejects(
    q("update public.transactions set scope='personal',household_id=null where id=$1", [mine]),
    /permissão/,
  );
  await db.exec('reset role');
  assert.equal(
    Number((await q("select private.account_book_balance($1,'2020-02-02') balance", [account]))[0].balance),
    7500,
  );
});

test('o formulário mantém apenas contas e categorias compatíveis', () => {
  const d = seed();
  const [personal, , shared] = d.accounts;
  assert.equal(canUseAccount(personal, 'ana', 'household', 'casa'), true);
  assert.equal(canUseAccount(shared, 'ana', 'personal', 'casa'), false);
  assert.equal(canUseAccount(shared, 'ana', 'household', 'outra'), false);
  const c = { id: '1', name: 'Saúde', kind: 'expense' },
    label = { ...c, name: ' SAÚDE  ', id: '2' };
  assert.equal(matchingCategory([label], c), '2');
  assert.equal(matchingCategory([{ ...label, kind: 'income' }], c), '');
  assert.equal(matchingCategory([label, { ...label, id: '3' }], c), '');
  const tx = { id: 'test', user_id: 'ana', household_id: 'casa' };
  assert.equal(scopeBlock(tx, d, 'ana'), '');
  assert.ok(scopeBlock(tx, d, 'bruno'));
  d.settlements.push({ transaction_id: tx.id, status: 'pending' });
  assert.match(scopeBlock(tx, d, 'ana'), /reembolso/);
  d.household_members = [];
  assert.match(scopeBlock(tx, d, 'ana'), /parte desta casa/);
});
