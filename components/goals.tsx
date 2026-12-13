'use client';
import { useState, useRef, FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Data, Row, money, cents, today, dateLabel } from '../lib/finance';
import { goalState } from '../lib/goals';
import { inputMoney, accountBalance, monthDate } from '../lib/intelligence';
import {
  Plus,
  Pencil,
  CalendarDays,
  Check,
  ArrowDownLeft,
  ArrowUpRight,
  ShieldCheck,
  Mountain,
} from 'lucide-react';
import MountainScene from './mountain';
export default function GoalPanel({
  data: d,
  uid,
  house,
  setHouse,
  db,
  demo,
  refresh,
  setData,
}: {
  data: Data;
  uid: string;
  house: string;
  setHouse: (v: string) => void;
  db: SupabaseClient | null;
  demo: boolean;
  refresh: () => Promise<void>;
  setData: (d: Data) => void;
}) {
  const [selected, setSelected] = useState(''),
    [mode, setMode] = useState(''),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [projection, setProjection] = useState(3);
  const request = useRef(crypto.randomUUID()),
    locked = useRef(false);
  const goals = d.goals.filter((g) => g.household_id === house),
    g = goals.find((x) => x.id === selected) || goals[0],
    state = g ? goalState(g, d) : null,
    members = d.household_members.filter((m) => m.household_id === house),
    name = (id: string) => d.profiles.find((p) => p.id === id)?.display_name || 'Membro',
    accounts = d.accounts.filter((a) => a.owner_user_id === uid && !a.household_id),
    own = g
      ? d.goal_contributions
          .filter((c) => c.goal_id === g.id && c.user_id === uid && c.status === 'confirmed')
          .reduce((s, c) => s + (c.kind === 'deposit' ? 1 : -1) * Number(c.amount_cents), 0)
      : 0;
  function open(m: string) {
    if (locked.current) return;
    request.current = crypto.randomUUID();
    setMode(m);
    window.scrollTo({ top: 0 });
    setError('');
    setNotice('');
  }
  async function command(action: string, p: Row) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      if (demo) {
        const next = structuredClone(d),
          id = p.id,
          now = new Date().toISOString();
        if (action === 'create') {
          next.goals.unshift({ ...p, id, created_by: uid, created_at: now });
          setSelected(id);
        } else if (action === 'edit') {
          Object.assign(next.goals.find((x) => x.id === g.id)!, p);
        } else if (action === 'commit') {
          const c = next.goal_commitments.find((x) => x.goal_id === g.id && x.user_id === uid);
          if (c) c.monthly_cents = p.monthly_cents;
          else
            next.goal_commitments.push({
              id,
              goal_id: g.id,
              user_id: uid,
              monthly_cents: p.monthly_cents,
              created_at: now,
            });
        } else if (action === 'move') {
          const a = accounts.find((a) => a.id === p.account_id);
          if (!a) throw Error('Selecione sua conta.');
          if (p.occurred_on < a.opening_on || p.occurred_on > today()) throw Error('Data inválida.');
          if (p.amount_cents <= 0) throw Error('Valor inválido.');
          if (p.kind === 'deposit' && p.amount_cents > accountBalance(a, d, p.occurred_on))
            throw Error('Saldo insuficiente.');
          if (p.kind === 'withdraw' && p.amount_cents > own) throw Error('Resgate excede sua reserva.');
          next.goal_contributions.unshift({ ...p, id, user_id: uid, status: 'confirmed', created_at: now });
          next.goal_cash_entries.push({
            id,
            account_id: a.id,
            owner_user_id: uid,
            amount_cents: (p.kind === 'deposit' ? -1 : 1) * p.amount_cents,
            occurred_on: p.occurred_on,
            active: true,
            created_at: now,
          });
        } else if (action === 'cancel') {
          const c = next.goal_contributions.find((x) => x.id === id)!;
          if (c.kind === 'deposit' && own < c.amount_cents) throw Error('Este aporte já foi usado em um resgate.');
          c.status = 'cancelled';
          next.goal_cash_entries.find((x) => x.id === id)!.active = false;
        } else if (action === 'check') {
          next.goal_checks.unshift({
            ...p,
            goal_id: g.id,
            user_id: uid,
            book_cents: state!.reserved,
            created_at: now,
          });
        }
        setData(next);
      } else {
        if (!db) throw Error('Sessão indisponível.');
        const r = await db.rpc('goal_command', { action, p });
        if (r.error) throw r.error;
        if (action === 'create') setSelected(r.data);
        await refresh();
      }
      setMode('');
      setNotice('Salvo. Os dados foram atualizados.');
      request.current = crypto.randomUUID();
    } catch (e: any) {
      setError(e.message || 'Não foi possível salvar.');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      const f = new FormData(e.currentTarget),
        v = (k: string) => String(f.get(k) || ''),
        p: Row = { id: request.current, goal_id: g?.id };
      if (mode === 'create' || mode === 'edit') {
        Object.assign(p, {
          household_id: house,
          name: v('name'),
          target_cents: cents(v('target')),
          deadline: v('deadline'),
          custody: v('custody'),
        });
        if (p.target_cents <= 0) throw Error('O valor-alvo precisa ser positivo.');
        command(mode, p);
      } else if (mode === 'commit') {
        p.monthly_cents = cents(v('amount'));
        if (p.monthly_cents < 0) throw Error('Use zero ou um valor positivo.');
        command('commit', p);
      } else if (mode === 'check') {
        Object.assign(p, { reported_cents: cents(v('amount')), expected_cents: state!.reserved, note: v('note') });
        if (p.reported_cents < 0) throw Error('Saldo inválido.');
        command('check', p);
      } else {
        Object.assign(p, {
          amount_cents: cents(v('amount')),
          account_id: v('account'),
          occurred_on: v('date'),
          note: v('note'),
          kind: mode,
        });
        if (p.amount_cents <= 0) throw Error('O valor precisa ser positivo.');
        command('move', p);
      }
    } catch (e: any) {
      setError(e.message);
    }
  }
  if (!d.households.length)
    return (
      <section className="panel padded">
        <h2>Crie sua casa primeiro</h2>
        <p>Abra “Casa” no menu para criar o grupo e convidar os participantes da meta.</p>
      </section>
    );
  const forecast = state ? state.reserved + state.monthly * projection : 0;
  const check = g
      ? d.goal_checks.filter((c) => c.goal_id === g.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
      : null,
    deadlineMonths = g?.deadline
      ? Math.max(
          1,
          Math.ceil(
            (Date.parse(g.deadline + 'T12:00:00') - Date.parse(today() + 'T12:00:00')) / 86400000 / 30.4375,
          ),
        )
      : null;
  return (
    <div className="goals-functional">
      <div className="goal-toolbar">
        <label>
          Casa
          <select
            disabled={busy}
            value={house}
            onChange={(e) => {
              setHouse(e.target.value);
              setSelected('');
              setMode('');
            }}
          >
            {d.households.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>
        </label>
        {goals.length > 0 && (
          <label>
            Meta
            <select
              disabled={busy}
              value={g?.id || ''}
              onChange={(e) => {
                setSelected(e.target.value);
                setMode('');
              }}
            >
              {goals.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <button className="primary" onClick={() => open('create')}>
          <Plus size={17} />
          Nova meta
        </button>
      </div>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      {mode && (
        <form className="panel padded goal-form" onSubmit={submit} key={mode + g?.id}>
          <h2>
            {
              (
                {
                  create: 'Criar meta conjunta',
                  edit: 'Editar meta',
                  deposit: 'Confirmar aporte',
                  withdraw: 'Confirmar resgate',
                  commit: 'Meu compromisso mensal',
                  check: 'Conferir a caixinha',
                } as Row
              )[mode]
            }
          </h2>
          <fieldset disabled={busy}>
            {mode === 'create' || mode === 'edit' ? (
              <>
                <label>
                  Nome
                  <input name="name" maxLength={80} required defaultValue={mode === 'edit' ? g.name : ''} />
                </label>
                <label>
                  Valor-alvo (R$)
                  <input
                    name="target"
                    inputMode="decimal"
                    required
                    defaultValue={mode === 'edit' ? inputMoney(g.target_cents) : ''}
                    placeholder="30.000,00"
                  />
                </label>
                <label>
                  Prazo opcional
                  <input name="deadline" type="date" defaultValue={mode === 'edit' ? g.deadline || '' : ''} />
                </label>
                <label>
                  Onde o dinheiro fica guardado?
                  <input
                    name="custody"
                    maxLength={120}
                    required
                    placeholder="Ex.: Caixinha Reserva da casa"
                    defaultValue={mode === 'edit' ? g.custody : ''}
                  />
                </label>
                <p>
                  A meta começa em zero. Para incluir dinheiro já reservado, registre um aporte a partir da conta
                  onde esse valor está contabilizado. Não cadastre a mesma reserva novamente em outra conta.
                </p>
              </>
            ) : (
              <>
                <label>
                  {mode === 'commit'
                    ? 'Quanto pretendo aportar por mês (R$)'
                    : mode === 'check'
                      ? 'Saldo no extrato da caixinha (R$)'
                      : 'Valor (R$)'}
                  <input
                    name="amount"
                    required
                    inputMode="decimal"
                    defaultValue={
                      mode === 'commit'
                        ? inputMoney(
                            d.goal_commitments.find((c) => c.goal_id === g.id && c.user_id === uid)
                              ?.monthly_cents || 0,
                          )
                        : ''
                    }
                  />
                </label>
                {(mode === 'deposit' || mode === 'withdraw') && (
                  <>
                    <label>
                      Conta pessoal de {mode === 'deposit' ? 'origem' : 'destino'}
                      <select name="account" required defaultValue="">
                        <option value="" disabled>
                          Selecione sua conta
                        </option>
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} · {money(accountBalance(a, d, today()))}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Data efetiva
                      <input name="date" type="date" required max={today()} defaultValue={today()} />
                    </label>
                    <p>
                      {mode === 'withdraw'
                        ? `Você pode resgatar até ${money(own)} da sua contribuição líquida.`
                        : 'O aporte transfere saldo disponível para a reserva e mantém as despesas iguais.'}
                    </p>
                    <label className="goal-confirm">
                      <input type="checkbox" required /> Confirmo que a movimentação já ocorreu na conta/caixinha
                      real.
                    </label>
                  </>
                )}
                {mode !== 'commit' && (
                  <label>
                    {mode === 'withdraw' ? 'Motivo do resgate' : 'Descrição / referência do extrato'}
                    <input name="note" required maxLength={200} />
                  </label>
                )}
                {mode === 'commit' && (
                  <p>
                    Compromisso voluntário. Só você altera o seu valor. A previsão não aumenta o saldo reservado
                    nem programa transferência bancária.
                  </p>
                )}
                {mode === 'check' && (
                  <p>
                    Registrado: {money(state!.reserved)}. A conferência registra a diferença sem ajustar o saldo
                    automaticamente.
                  </p>
                )}
              </>
            )}
            <div className="goal-toolbar">
              <button type="submit" className="primary">
                {busy ? 'Salvando…' : 'Confirmar'}
              </button>
              <button type="button" className="secondary" onClick={() => setMode('')}>
                Cancelar
              </button>
            </div>
          </fieldset>
        </form>
      )}
      {!g && !mode && (
        <section className="panel goal-blank">
          <Mountain size={56} />
          <h2>Qual é a próxima meta da casa?</h2>
          <p>Escolha um valor e acompanhe quanto falta a cada aporte.</p>
          <button className="primary" onClick={() => open('create')}>
            <Plus size={17} />
            Criar primeira meta
          </button>
        </section>
      )}
      {g && state && !mode && (
        <>
          <div className="climb">
            <section className="summit">
              <div className="summit-title">
                <h2>{g.name}</h2>
                {g.created_by === uid && (
                  <button aria-label="Editar meta" onClick={() => open('edit')}>
                    <Pencil size={17} />
                    Editar
                  </button>
                )}
              </div>
              <div className="summit-meta">
                <span>{g.custody}</span>
                <span>
                  <CalendarDays size={16} />
                  {g.deadline ? g.deadline.split('-').reverse().join('/') : 'Sem prazo'}
                </span>
              </div>
              <div className="summit-value">
                <small>Saldo reservado</small>
                <strong>{money(state.reserved)}</strong>
                <span>de {money(g.target_cents)}</span>
              </div>
              <div className="climb-line">
                <b>{state.remaining ? 'Faltam ' + money(state.remaining) : 'Meta alcançada'}</b>
                <b>{(Math.floor(state.progress * 1000) / 10).toLocaleString('pt-BR')}%</b>
              </div>
              <progress aria-label="Progresso da meta" value={state.progress} max="1" />
              <div className="summit-buttons">
                <button onClick={() => open('deposit')}>
                  <ArrowDownLeft size={18} />
                  Registrar aporte
                </button>
                <button onClick={() => open('withdraw')}>
                  <ArrowUpRight size={18} />
                  Resgatar
                </button>
              </div>
            </section>
            <MountainScene
              labels={members.map((m) => name(m.user_id))}
              progress={state.progress}
              projected={Math.min(1, forecast / g.target_cents)}
            />
          </div>
          <div className="goal-milestones">
            {[
              ['Primeiro aporte', state.entries.some((c) => c.kind === 'deposit')],
              ['10% da meta', state.progress >= 0.1],
              ['Metade do caminho', state.progress >= 0.5],
              ['Cume conquistado', state.progress >= 1],
            ].map(([label, ok]) => (
              <span className={ok ? 'reached' : ''} key={String(label)}>
                <i>{ok && <Check size={15} />}</i>
                {label}
              </span>
            ))}
          </div>
          <div className="goal-detail">
            <section className="panel padded projection">
              <h2>Projeção da reserva</h2>
              <p>
                {state.remaining === 0
                  ? 'Meta alcançada.'
                  : state.months
                    ? 'Estimativa de ' +
                      state.months +
                      (state.months === 1 ? ' mês' : ' meses') +
                      ' com ' +
                      money(state.monthly) +
                      '/mês.'
                    : 'Defina um compromisso mensal para projetar novos aportes.'}
              </p>
              <label>
                Em {projection} {projection === 1 ? 'mês' : 'meses'}
                <strong>{money(forecast)}</strong>
                <input
                  aria-label="Meses de projeção"
                  type="range"
                  min="1"
                  max="24"
                  value={projection}
                  onChange={(e) => setProjection(+e.target.value)}
                />
              </label>
              <div className="compare">
                <span>Hoje</span>
                <div>
                  <i style={{ width: (100 * state.reserved) / Math.max(forecast, g.target_cents) + '%' }} />
                </div>
                <b>{money(state.reserved)}</b>
              </div>
              <div className="compare">
                <span>Projeção</span>
                <div>
                  <i style={{ width: (100 * forecast) / Math.max(forecast, g.target_cents) + '%' }} />
                </div>
                <b>{money(forecast)}</b>
              </div>
              <p>Estimativa sem rendimentos. Os aportes futuros ainda não fazem parte do saldo.</p>
              {deadlineMonths && state.remaining > 0 && (
                <p>
                  {g.deadline < today()
                    ? 'O prazo venceu. Revise a data da meta.'
                    : 'Para chegar no prazo, reservem cerca de ' +
                      money(Math.ceil(state.remaining / deadlineMonths)) +
                      ' por mês.'}
                </p>
              )}
            </section>
            <section className="panel padded members">
              <h2>Contribuições</h2>
              <p>Seu saldo na reserva é de {money(own)}.</p>
              {members.map((m, i) => {
                const monthly = Number(
                    d.goal_commitments.find((c) => c.goal_id === g.id && c.user_id === m.user_id)?.monthly_cents ||
                      0,
                  ),
                  net = state.entries
                    .filter((c) => c.user_id === m.user_id)
                    .reduce((s, c) => s + (c.kind === 'deposit' ? 1 : -1) * c.amount_cents, 0),
                  thisMonth = state.entries
                    .filter((c) => c.user_id === m.user_id && c.occurred_on.startsWith(today().slice(0, 7)))
                    .reduce((s, c) => s + (c.kind === 'deposit' ? 1 : -1) * c.amount_cents, 0);
                return (
                  <div className="settings-row" key={m.user_id}>
                    <span className="avatar">{name(m.user_id)[0]}</span>
                    <div>
                      <strong>
                        {name(m.user_id)}
                        {m.user_id === uid ? ' · você' : ''}
                      </strong>
                      <small>
                        {money(net)} reservados · {money(monthly)}/mês combinados
                      </small>
                    </div>
                    <span>
                      {monthly
                        ? Math.max(0, Math.round((thisMonth / monthly) * 100)) + '% do compromisso no mês'
                        : 'Sem compromisso definido'}
                    </span>
                  </div>
                );
              })}
              <p>O compromisso é voluntário e não agenda transferências.</p>
              <button className="secondary" onClick={() => open('commit')}>
                Ajustar meu compromisso
              </button>
            </section>
          </div>
          <section className="panel padded check-reserve">
            <div className="climb-line">
              <h2>Última conferência</h2>
              <button className="secondary" onClick={() => open('check')}>
                <ShieldCheck size={17} />
                Conferir reserva
              </button>
            </div>
            {check ? (
              <>
                <p>
                  {new Date(check.created_at).toLocaleString('pt-BR')} · {name(check.user_id)}
                </p>
                <p>
                  Registro: {money(check.book_cents)} · Extrato informado: {money(check.reported_cents)} ·
                  Diferença: {money(check.reported_cents - check.book_cents)}
                </p>
                <p>{check.note}</p>
                {d.goal_contributions.some((c) => c.goal_id === g.id && c.created_at > check.created_at) && (
                  <p>Houve movimentações depois desta conferência.</p>
                )}
              </>
            ) : (
              <p>
                A reserva ainda não foi conferida com o extrato. Os valores são registros manuais, sem integração
                bancária.
              </p>
            )}
          </section>
          <section className="panel">
            <div className="panel-head">
              <h2>Histórico da meta</h2>
            </div>
            {d.goal_contributions
              .filter((c) => c.goal_id === g.id)
              .map((c) => (
                <div className="settings-row" key={c.id}>
                  <div>
                    <strong>
                      {c.kind === 'deposit' ? 'Aporte' : 'Resgate'} · {money(c.amount_cents)}
                    </strong>
                    <small>
                      {name(c.user_id)} · {dateLabel(c.occurred_on)} ·{' '}
                      {c.status === 'cancelled' ? 'Desfeito' : 'Confirmado'}
                    </small>
                    <p>{c.note}</p>
                  </div>
                  {c.user_id === uid && c.status === 'confirmed' && (
                    <button
                      className="text-button"
                      disabled={busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            'Desfazer este registro e seu efeito na conta? Use apenas para corrigir um lançamento incorreto.',
                          )
                        )
                          command('cancel', { id: c.id, goal_id: g.id });
                      }}
                    >
                      Desfazer
                    </button>
                  )}
                </div>
              ))}
            {!d.goal_contributions.some((c) => c.goal_id === g.id) && (
              <p className="empty-inline">Nenhuma movimentação registrada.</p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
