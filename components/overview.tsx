'use client';
import { useState } from 'react';
import {
  ArrowUpRight,
  ArrowDownLeft,
  ChevronRight,
  Search,
  Eye,
  EyeOff,
  House,
  UserRound,
  Pencil,
  Trash2,
  Tag,
  Banknote,
  GraduationCap,
  Shirt,
  Droplets,
  LifeBuoy,
  Utensils,
  ShoppingBasket,
  Car,
  HeartPulse,
  BriefcaseBusiness,
  ChevronDown,
} from 'lucide-react';
import { money, type Row, type Data } from '../lib/finance';
import { breakdown, categoryUsage } from '../lib/overview';
import { canDeleteRecord } from '../lib/deletion';

const normal = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
const symbols: [RegExp, typeof Tag][] = [
  [/salario|divida|emprestimo|renda/, Banknote],
  [/educa|curso|livro|escola/, GraduationCap],
  [/roupa|acessor/, Shirt],
  [/agua/, Droplets],
  [/imprevist/, LifeBuoy],
  [/aliment|restaur|refeic|lanche|comida/, Utensils],
  [/mercado|compras/, ShoppingBasket],
  [/gasolina|transporte|uber|carro/, Car],
  [/saude|medic|farmac/, HeartPulse],
  [/trabalho|freela/, BriefcaseBusiness],
  [/moradia|aluguel|casa/, House],
];
function SymbolTag({ name }: { name: string }) {
  const key = normal(name),
    index = symbols.findIndex(([rx]) => rx.test(key));
  const Icon = symbols[index]?.[1] ?? Tag;
  const tone = (index < 0 ? Array.from(key).reduce((s, c) => s + c.charCodeAt(0), 0) : index) % 6;
  return (
    <span className={'symbol-tag tone' + tone}>
      <Icon size={19} />
    </span>
  );
}
export function Flow({
  items,
  categories,
  kind,
  select,
}: {
  items: Row[];
  categories: Row[];
  kind: 'income' | 'expense';
  select: (id: string) => void;
}) {
  const { rows, total } = breakdown(items, categories, kind),
    incoming = kind === 'income';
  const [expanded, setExpanded] = useState(false);
  const Arrow = incoming ? ArrowDownLeft : ArrowUpRight;
  return (
    <section className={'flow ' + kind}>
      <header>
        <span className="flow-arrow">
          <Arrow size={22} />
        </span>
        <div>
          <h3>{incoming ? 'De onde veio?' : 'Para onde foi?'}</h3>
          <strong>{money(total)}</strong>
        </div>
      </header>
      {!rows.length ? (
        <p>Nenhuma {incoming ? 'entrada confirmada' : 'saída confirmada'} no período.</p>
      ) : (
        <>
          <div className="flow-label">
            <span>Categoria e participação</span>
            <span>Valor</span>
          </div>
          {(expanded ? rows : rows.slice(0, 5)).map((r) => (
            <button
              className="flow-record"
              key={r.id}
              onClick={() => select(r.id)}
              title={'Ver no extrato • ' + r.count + ' lançamento(s)'}
            >
              <SymbolTag name={r.name} />
              <span className="flow-body">
                <span>
                  <b>{r.name}</b>{' '}
                  <small>
                    {(r.amount / total).toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: 1 })}
                  </small>
                </span>
                <span className="flow-track">
                  <span style={{ width: (r.amount / total) * 100 + '%' }} />
                </span>
              </span>
              <b>{money(r.amount)}</b>
              <ChevronRight size={15} />
            </button>
          ))}
          {rows.length > 5 && (
            <button
              className="text-button more-flow"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? 'Recolher' : 'Ver todas as categorias (' + rows.length + ')'}
              <ChevronDown size={16} />
            </button>
          )}
        </>
      )}
    </section>
  );
}
export function CategoryList({
  data,
  uid,
  toggle,
  open,
  busy,
}: {
  data: Data;
  uid: string;
  toggle: (id: string, hidden: boolean) => void;
  open: (name: string, c: Row) => void;
  busy: boolean;
}) {
  const [tab, setTab] = useState('Todas'),
    [scope, setScope] = useState(''),
    [query, setQuery] = useState('');
  const rows = categoryUsage(data, uid).filter(
    ({ category: c }) =>
      (!scope || (scope === 'personal' ? !c.household_id : c.household_id === scope)) &&
      normal(c.name).includes(normal(query)),
  );
  const tabs = ['Todas', 'Em uso', 'Sem uso', 'Ocultas'];
  const show = (label: string) =>
    rows.filter(
      (r) => label === 'Todas' || (label === 'Ocultas' ? r.hidden : label === 'Em uso' ? r.used : !r.used),
    );
  const visible = show(tab);
  return (
    <section className="panel cat-manager">
      <div className="cat-controls">
        <label>
          <Search size={18} />
          <input
            aria-label="Buscar categoria"
            placeholder="Buscar categoria"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <select aria-label="Espaço das categorias" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="">Pessoal e Casa</option>
          <option value="personal">Pessoal</option>
          {data.households.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name}
            </option>
          ))}
        </select>
      </div>
      <div className="cat-tabs">
        {tabs.map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t} <span>{show(t).length}</span>
          </button>
        ))}
      </div>
      <p className="cat-tip">
        O uso considera todo o histórico disponível. Ocultar só muda suas sugestões em novos lançamentos.
      </p>
      {visible.map(({ category: c, hidden, used, transactions, budgets }) => {
        const personal = !c.household_id,
          Scope = personal ? UserRound : House;
        const label = personal ? 'Pessoal' : data.households.find((h) => h.id === c.household_id)?.name || 'Casa';
        return (
          <div className="cat-item" key={c.id}>
            <div className="cat-name">
              <SymbolTag name={c.name} />
              <div>
                <strong>{c.name}</strong>
                <small>
                  {c.kind === 'income' ? 'Receita' : 'Despesa'}
                  {hidden ? ' · Oculta' : ''}
                </small>
              </div>
            </div>
            <span className="cat-space">
              <Scope size={16} />
              {label}
            </span>
            <span className="cat-use">
              {used
                ? [
                    transactions ? transactions + (transactions === 1 ? ' lançamento' : ' lançamentos') : '',
                    budgets ? budgets + (budgets === 1 ? ' orçamento' : ' orçamentos') : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : 'Sem uso'}
            </span>
            <div className="cat-actions">
              <button
                className="text-button"
                disabled={busy}
                onClick={() => toggle(c.id, !hidden)}
                aria-label={(hidden ? 'Reativar ' : 'Ocultar ') + c.name + ' • ' + label}
              >
                {hidden ? <Eye size={17} /> : <EyeOff size={17} />}
                {hidden ? 'Reativar' : 'Ocultar'}
              </button>
              {c.owner_user_id === uid && (
                <button
                  className="icon-button"
                  aria-label={'Editar categoria: ' + c.name}
                  onClick={() => open('category', c)}
                >
                  <Pencil size={16} />
                </button>
              )}
              {!used && canDeleteRecord('categories', c, uid, data) && (
                <button
                  className="icon-button danger"
                  aria-label={'Apagar categoria: ' + c.name}
                  onClick={() => open('delete-category', c)}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          </div>
        );
      })}
      {!visible.length && (
        <p className="empty-inline" role="status">
          Nenhuma categoria nesta seleção.
        </p>
      )}
    </section>
  );
}
