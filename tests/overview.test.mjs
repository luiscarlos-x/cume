import test from 'node:test';
import assert from 'node:assert/strict';
import { breakdown, categoryUsage, pieSlices } from '../lib/overview.ts';
import { emptyData, totals } from '../lib/finance.ts';
import { dashboardData } from '../lib/visibility.ts';
test('origens e destinos fecham com os totais confirmados e respeitam contas ocultas', () => {
  const d = emptyData();
  d.accounts = [{ id: 'active' }, { id: 'hidden', is_hidden: true }];
  d.categories = [
    { id: 'work', name: 'Trabalho' },
    { id: 'food', name: 'Almoço' },
  ];
  d.transactions = [
    ['income', 'work', 540],
    ['income', 'work', 110],
    ['expense', 'food', 122],
    ['expense', 'food', 23],
    ['expense', 'water', 45],
    ['income', 'work', 22, 'planned'],
    ['expense', 'food', 300, 'cancelled'],
    ['expense', 'food', 650, 'confirmed', 'hidden'],
  ].map(([kind, category_id, amount_cents, status = 'confirmed', account_id = 'active']) => ({
    kind,
    category_id,
    amount_cents,
    status,
    account_id,
  }));
  const { transactions } = dashboardData(d);
  for (const kind of ['expense', 'income'])
    assert.equal(breakdown(transactions, d.categories, kind).total, totals(transactions)[kind]);
  assert.deepEqual(breakdown(transactions, d.categories, 'income').rows, [
    { id: 'work', name: 'Trabalho', count: 2, amount: 650 },
  ]);
  assert.deepEqual(
    breakdown(transactions, d.categories, 'expense').rows.map((x) => x.amount),
    [145, 45],
  );
  assert.deepEqual(breakdown([], [], 'expense'), { total: 0, rows: [] });
});
test('categorias separadas por ID, vínculos em todo o histórico e preferência individual', () => {
  const d = emptyData();
  d.categories = [
    { id: 1, name: 'Almoço', owner_user_id: 'a' },
    { id: 2, name: 'Almoço', household_id: 1 },
    { id: 3, name: 'Saúde', owner_user_id: 'a' },
    { id: 4, name: 'Outro', owner_user_id: 'b' },
  ];
  d.household_members = [{ household_id: 1, user_id: 'a' }];
  d.transactions = [{ category_id: 1, status: 'cancelled' }];
  d.budgets = [{ category_id: 3 }];
  d.hidden_categories = [
    { category_id: 2, user_id: 'a' },
    { category_id: 1, user_id: 'b' },
  ];
  assert.deepEqual(
    categoryUsage(d, 'a').map((r) => [r.category.id, r.used, r.hidden]),
    [
      [1, true, false],
      [2, false, true],
      [3, true, false],
    ],
  );
});

test('pizza vazia e círculo completo com apenas uma categoria', () => {
  assert.deepEqual(pieSlices(breakdown([], [], 'income')), []);
  const [only] = pieSlices(
    breakdown([{ category_id: 'a', kind: 'income', amount_cents: 17, status: 'confirmed' }], [], 'income'),
  );
  assert.equal(only.percent, '100%');
  assert.equal(only.path.match(/A100/g).length, 2);
  assert.equal(Math.hypot(only.x, only.y), 0);
});
test('fatias consideram centavos, inclusive as categorias além das cinco primeiras', () => {
  const rows = [100000, 13000, 100, 4, 3, 2, 1].map((amount_cents, i) => ({
    category_id: String(i),
    kind: 'expense',
    amount_cents,
    status: 'confirmed',
  }));
  const slices = pieSlices(breakdown(rows, [], 'expense'));
  assert.equal(slices.length, 7);
  assert.ok(Math.abs(slices.reduce((s, r) => s + r.share, 0) - 1) < 1e-12);
  assert.equal(slices[6].percent, '<0,1%');
  assert.match(slices[0].path, /A100 100 0 1 1/);
  assert.ok(slices.every((s) => !s.path.includes('NaN') && s.path.endsWith('Z')));
});
