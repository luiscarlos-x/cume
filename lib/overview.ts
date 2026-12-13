import type { Data, Row } from './finance';

export function breakdown(items: Row[], categories: Row[], kind: 'income' | 'expense') {
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const groups = new Map<string, { id: string; name: string; count: number; amount: number }>();
  let total = 0;
  for (const t of items) {
    if (t.status !== 'confirmed' || t.kind !== kind) continue;
    const id = t.category_id;
    const group = groups.get(id) ?? { id, name: names.get(id) || 'Sem categoria', count: 0, amount: 0 };
    group.count++;
    group.amount += Number(t.amount_cents);
    total += Number(t.amount_cents);
    groups.set(id, group);
  }
  return {
    total,
    rows: [...groups.values()].sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'pt-BR')),
  };
}

export function categoryUsage(data: Data, uid: string) {
  const hidden = new Set(data.hidden_categories.filter((r) => r.user_id === uid).map((r) => r.category_id));
  const houses = new Set(data.household_members.filter((m) => m.user_id === uid).map((m) => m.household_id));
  const count = (items: Row[]) => {
    const counts = new Map<string, number>();
    for (const r of items) counts.set(r.category_id, (counts.get(r.category_id) ?? 0) + 1);
    return counts;
  };
  const tx = count(data.transactions),
    budgets = count(data.budgets);
  return data.categories
    .filter((c) => (c.household_id ? houses.has(c.household_id) : c.owner_user_id === uid))
    .map((c) => ({
      category: c,
      hidden: hidden.has(c.id),
      transactions: tx.get(c.id) ?? 0,
      budgets: budgets.get(c.id) ?? 0,
      used: tx.has(c.id) || budgets.has(c.id),
    }))
    .sort((a, b) => a.category.name.localeCompare(b.category.name, 'pt-BR'));
}

// Use cumulative cents, not rounded display percentages, to position each boundary.
export function pieSlices({ rows, total }: ReturnType<typeof breakdown>) {
  if (total <= 0) return [];
  const point = (fraction: number, radius: number) => {
    const angle = fraction * 2 * Math.PI;
    return [radius * Math.sin(angle), -radius * Math.cos(angle)];
  };
  let before = 0;
  return rows
    .filter((row) => row.amount > 0)
    .map((row) => {
      const start = before / total;
      before += row.amount;
      const end = before / total;
      const share = row.amount / total;
      const [x, y] = point((start + end) / 2, share === 1 ? 0 : 60);
      const path =
        share === 1
          ? 'M0 -100 A100 100 0 1 1 0 100 A100 100 0 1 1 0 -100 Z'
          : `M0 0 L${point(start, 100).join(' ')} A100 100 0 ${share > 0.5 ? 1 : 0} 1 ${point(end, 100).join(' ')} Z`;
      const percent =
        share < 0.001
          ? '<0,1%'
          : share > 0.999 && share < 1
            ? '>99,9%'
            : share.toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
      return { ...row, share, path, x, y, percent };
    });
}
