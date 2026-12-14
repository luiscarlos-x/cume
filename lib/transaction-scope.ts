import type { Data, Row } from './finance';

export function scopeBlock(tx: Row, data: Data, uid: string) {
  if (tx.user_id !== uid) return 'Só o autor pode alterar o âmbito.';
  if (
    tx.household_id &&
    !data.household_members.some((m) => m.user_id === uid && m.household_id === tx.household_id)
  )
    return 'Você não faz mais parte desta casa.';
  if (data.transaction_splits.some((s) => s.transaction_id === tx.id))
    return 'Com rateio ativo, somente a descrição pode ser alterada.';
  if (data.settlements.some((s) => s.transaction_id === tx.id && s.status !== 'cancelled'))
    return 'Não é possível mudar o âmbito enquanto houver reembolso ativo.';
  return '';
}

export function canUseAccount(account: Row, uid: string, scope: string, house: string) {
  return account.household_id
    ? scope === 'household' && account.household_id === house
    : account.owner_user_id === uid;
}

export function matchingCategory(categories: Row[], original?: Row) {
  if (!original) return '';
  const name = original.name.trim().toLocaleLowerCase('pt-BR');
  const matches = categories.filter(
    (c) => c.kind === original.kind && c.name.trim().toLocaleLowerCase('pt-BR') === name,
  );
  if (matches.some((c) => c.id === original.id)) return original.id;
  return matches.length === 1 ? matches[0].id : '';
}
