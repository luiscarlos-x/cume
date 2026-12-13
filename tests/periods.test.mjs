import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodBounds } from '../lib/intelligence.ts';
import { chartScale } from '../lib/chart-scale.ts';

test('meses completos na virada de ano e em ano bissexto', () => {
  assert.deepEqual(periodBounds('Mês passado', '2027-01-11'), { start: '2026-12-01', end: '2026-12-31' });
  assert.deepEqual(periodBounds('Este mês', '2026-12-13'), { start: '2026-12-01', end: '2026-12-31' });
  assert.deepEqual(periodBounds('Mês passado', '2024-03-31'), { start: '2024-02-01', end: '2024-02-29' });
});
test('semanas incluem segunda a domingo mesmo entre meses', () => {
  assert.deepEqual(periodBounds('Esta semana', '2026-12-13'), { start: '2026-12-07', end: '2026-12-13' });
  assert.deepEqual(periodBounds('Semana passada', '2026-12-07'), { start: '2026-11-30', end: '2026-12-06' });
});
test('todo o período inclui datas fora do mês atual, inclusive histórico não ordenado', () => {
  const source = ['2026-12-03', '2027-02-18', '2025-01-02'].map((occurred_on) => ({ occurred_on }));
  assert.deepEqual(periodBounds('Todo o período', '2026-12-13', source), {
    start: '2025-01-02',
    end: '2027-02-18',
  });
  assert.deepEqual(periodBounds('Todo o período', '2026-12-13', []), { start: '2026-12-13', end: '2026-12-13' });
});
test('escala de saldo inclui valores negativos e mantém saldos constantes visíveis', () => {
  for (const values of [[0], [1], [-320000], [-3800, 250000], [600000, 600001]]) {
    const scale = chartScale(values);
    for (const value of values) assert.ok(scale.position(value) > 0 && scale.position(value) < 1);
    assert.ok(scale.position(values[0] - 1) > scale.position(values[0]));
    assert.ok(scale.ticks.every(Number.isInteger));
  }
});
test('escala de movimentações parte de zero e se adapta a um centavo', () => {
  for (const max of [0, 1, 130, 192305]) {
    const scale = chartScale([0, max], true);
    assert.equal(scale.position(0), 1);
    assert.ok(scale.position(max) >= 0);
    if (max > 0) assert.ok(scale.position(max) < 0.6);
  }
});
