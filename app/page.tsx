'use client';
import { useState, useEffect, useRef, FormEvent } from 'react';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  Mountain,
  ArrowRight,
  ArrowUpRight,
  ArrowDownLeft,
  Plus,
  X,
  Check,
  House,
  Wallet,
  Tag,
  ShieldCheck,
  LayoutDashboard,
  ArrowLeftRight,
  LockKeyhole,
  Menu,
  LogOut,
  RefreshCw,
  Search,
  Pencil,
  ChevronRight,
  CalendarDays,
  Copy,
  Info,
  CheckCircle2,
  ChartNoAxesCombined,
  Calculator,
  Target,
  Trash2,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  Row,
  Data,
  emptyData,
  money,
  today,
  dateLabel,
  cents,
  totals,
  seed,
  accountTypes,
  transactionCategories,
} from '../lib/finance';
import { canUseAccount, matchingCategory, scopeBlock } from '../lib/transaction-scope';
import { readData } from '../lib/data';
import ThemeToggle from '../components/theme-toggle';
import CsvExport from '../components/csv-export';
import AccountSettings from '../components/account-settings';
import { createBrowserAuthStorage } from '../lib/auth-storage';
import GoalPanel from '../components/goals';
import Intelligence, { SafeSummary } from '../components/intelligence';
import { dashboardData } from '../lib/visibility';
import { accountBalance, monthEnd, presets, periodBounds, type Preset } from '../lib/intelligence';
import { canDeleteRecord, deletionBlock, deletionError, type DeletableTable } from '../lib/deletion';
import { CategoryList, Flow } from '../components/overview';
import { Settings, Download } from 'lucide-react';
const pages = [
  ['overview', 'Início', LayoutDashboard],
  ['transactions', 'Extrato', ArrowLeftRight],
  ['accounts', 'Contas', Wallet],
  ['planning', 'Planejamento', Target],
  ['mountain', 'Metas', Mountain],
  ['categories', 'Categorias', Tag],
  ['house', 'Casa', House],
  ['calendar', 'Calendário', CalendarDays],
  ['daily', 'Fluxo diário', ChartNoAxesCombined],
  ['simulate', 'Simular compra', Calculator],
  ['reconcile', 'Conferir saldos', CheckCircle2],
  ['privacy', 'Privacidade', ShieldCheck],
  ['settings', 'Perfil e ajustes', Settings],
] as const;
const groups = [
  ['transactions', 'calendar', 'daily'],
  ['accounts', 'reconcile'],
  ['planning', 'simulate'],
  ['settings', 'privacy'],
];
export default function App() {
  const authStorage = useRef<ReturnType<typeof createBrowserAuthStorage> | null>(null),
    client = useRef<SupabaseClient | null>(null),
    uid = useRef<string | null>(null),
    sequence = useRef(0),
    monthRef = useRef(today().slice(0, 7));
  const [exporting, setExporting] = useState(false),
    [chartRange, setChartRange] = useState<Preset | { start: string; end: string } | null>(null),
    [rangeStart, setRangeStart] = useState(today().slice(0, 7) + '-01'),
    [rangeEnd, setRangeEnd] = useState(today()),
    [rangeError, setRangeError] = useState(''),
    [visibleOnly, setVisibleOnly] = useState(false),
    [showHidden, setShowHidden] = useState(false),
    [ready, setReady] = useState(false),
    [demo, setDemo] = useState(false),
    [user, setUser] = useState<Row | null>(null),
    [data, setData] = useState<Data>(emptyData),
    [page, setPage] = useState('overview'),
    [scope, setScope] = useState('personal'),
    [house, setHouse] = useState(''),
    [month, setMonth] = useState(today().slice(0, 7)),
    [modal, setModal] = useState(''),
    [editing, setEditing] = useState<Row | null>(null),
    [error, setError] = useState(''),
    [toast, setToast] = useState(''),
    [busy, setBusy] = useState(false),
    [mobile, setMobile] = useState(false),
    [kind, setKind] = useState('expense'),
    [formScope, setFormScope] = useState('personal'),
    [authMode, setAuthMode] = useState('login'),
    [rememberLogin, setRememberLogin] = useState(true),
    [search, setSearch] = useState(''),
    [filter, setFilter] = useState('all'),
    [catFilter, setCatFilter] = useState(''),
    [invite, setInvite] = useState(''),
    [inviteResult, setInviteResult] = useState(''),
    [transactionAccount, setTransactionAccount] = useState(''),
    [transactionDate, setTransactionDate] = useState(today());
  useEffect(() => {
    if (!mobile) return;
    const previous = document.activeElement as HTMLElement | null,
      old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const drawer = document.getElementById('cume-sidebar');
    drawer?.querySelector<HTMLButtonElement>('button')?.focus();
    const handle = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobile(false);
      if (e.key === 'Tab') {
        const items = Array.from(drawer?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href]') || []),
          first = items[0],
          last = items.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener('keydown', handle);
    return () => {
      document.body.style.overflow = old;
      document.removeEventListener('keydown', handle);
      previous?.focus();
    };
  }, [mobile]);
  const me = data.profiles.find((p) => p.id === user?.id),
    myHouse = data.households.find((h) => h.id === house),
    name = (id: string) => data.profiles.find((p) => p.id === id)?.display_name || 'Membro',
    owner = data.household_members.some(
      (m) => m.household_id === house && m.user_id === user?.id && m.role === 'owner',
    );
  useEffect(() => {
    setChartRange(null);
  }, [month]);
  function syncDates(bounds: { start: string; end: string }) {
    setRangeStart(bounds.start);
    setRangeEnd(bounds.end);
    setRangeError('');
  }
  function applyRange(value: typeof chartRange) {
    setChartRange(value);
    syncDates(
      typeof value === 'string'
        ? periodBounds(value, today(), transactions)
        : value || { start: month + '-01', end: monthEnd(month) },
    );
  }
  function notify(s: string) {
    setToast(s);
    setTimeout(() => setToast(''), 5000);
  }
  async function refresh() {
    if (!client.current || !uid.current) return;
    const seq = ++sequence.current;
    try {
      const d = await readData(client.current, uid.current, monthRef.current);
      if (seq !== sequence.current) return;
      setData(d);
      setHouse((h) => (d.households.some((x) => x.id === h) ? h : d.households[0]?.id || ''));
    } catch (e) {
      if (seq === sequence.current) {
        setData(emptyData());
        throw e;
      }
    }
  }
  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e: any) {
      setError(e.message || 'Não foi possível concluir.');
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    let disposed = false,
      unsub = () => {};
    fetch('/api/config')
      .then((r) => r.json())
      .then((cfg: any) => {
        if (disposed) return;
        const tok = new URLSearchParams(location.hash.slice(1)).get('invite');
        if (tok) {
          setInvite(tok);
          setPage('house');
          history.replaceState(null, '', location.pathname);
        }
        const isDemo = new URLSearchParams(location.search).get('demo') === '1';
        if (isDemo) {
          setDemo(true);
          setData(seed());
          setUser({ id: 'ana' });
          setHouse('casa');
          setReady(true);
        } else if (cfg.configured) {
          const storage = createBrowserAuthStorage();
          authStorage.current = storage;
          setRememberLogin(storage.getRemember());
          const db = createClient(cfg.url, cfg.key, {
            auth: { persistSession: true, storage, autoRefreshToken: true, detectSessionInUrl: true },
          });
          client.current = db;
          const s = db.auth.onAuthStateChange((_event, session) => {
            if (disposed) return;
            const nextUserId = session?.user.id || null,
              changed = uid.current !== nextUserId;
            uid.current = nextUserId;
            setUser(session?.user || null);
            if (changed) {
              sequence.current++;
              setData(emptyData());
              if (session)
                setTimeout(() => {
                  if (!disposed) refresh().catch((e) => setError(e.message));
                }, 0);
            }
            setReady(true);
          });
          unsub = () => {
            s.data.subscription.unsubscribe();
            db.auth.stopAutoRefresh();
          };
        } else {
          setError('O ambiente ainda não foi configurado. Você pode explorar a demonstração.');
          setReady(true);
        }
      })
      .catch(() => {
        if (!disposed) {
          setError('Não foi possível carregar o CUME. Atualize a página.');
          setReady(true);
        }
      });
    return () => {
      disposed = true;
      unsub();
      sequence.current++;
    };
  }, []);
  useEffect(() => {
    monthRef.current = month;
    if (!user || demo) return;
    const run = () => refresh().catch((e) => setError(e.message));
    const offline = () => {
      sequence.current++;
      setData(emptyData());
      setError('Sem conexão. Reconecte para atualizar seus dados.');
    };
    run();
    const tick = setInterval(() => {
      if (document.visibilityState === 'visible') run();
    }, 15000);
    window.addEventListener('focus', run);
    window.addEventListener('offline', offline);
    return () => {
      clearInterval(tick);
      window.removeEventListener('focus', run);
      window.removeEventListener('offline', offline);
    };
  }, [month, user?.id, demo]);
  useEffect(() => {
    if (!modal) return;
    const old = document.body.style.overflow,
      previous = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';
    const handle = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) setModal('');
      if (e.key === 'Tab') {
        const a = Array.from(
          document.querySelectorAll<HTMLElement>(
            '[role="dialog"] button:not(:disabled),[role="dialog"] input:not(:disabled),[role="dialog"] select:not(:disabled)',
          ),
        );
        if (e.shiftKey && document.activeElement === a[0]) {
          e.preventDefault();
          a.at(-1)?.focus();
        } else if (!e.shiftKey && document.activeElement === a.at(-1)) {
          e.preventDefault();
          a[0]?.focus();
        }
      }
    };
    document.addEventListener('keydown', handle);
    return () => {
      document.body.style.overflow = old;
      document.removeEventListener('keydown', handle);
      previous?.focus();
    };
  }, [modal, busy]);
  function open(m: string, r: Row | null = null) {
    const nextScope = r?.scope || (scope === 'household' && !house ? 'personal' : scope),
      nextHouse = r?.household_id || house,
      allowed = data.accounts
        .filter((a) => !a.is_hidden || a.id === r?.account_id)
        .filter((a) => canUseAccount(a, user!.id, nextScope, nextHouse));
    setTransactionAccount(r?.account_id || (allowed.length === 1 ? allowed[0].id : ''));
    setTransactionDate(r?.occurred_on || today());
    setMobile(false);
    setEditing(r);
    setModal(m);
    setKind(r?.kind || 'expense');
    setFormScope(r?.scope || (scope === 'household' && !house ? 'personal' : scope));
    if (r?.household_id) setHouse(r.household_id);
    setError('');
    setInviteResult('');
  }
  async function write(table: keyof Data, payload: Row, id?: string) {
    if (demo) {
      if (table === 'transactions') {
        const c = data.categories.find((c) => c.id === payload.category_id);
        if (c && c.household_id !== payload.household_id) {
          let target = data.categories.find(
            (x) =>
              x.household_id === payload.household_id &&
              (x.household_id || x.owner_user_id === user!.id) &&
              x.kind === c.kind &&
              x.name.trim().toLowerCase() === c.name.trim().toLowerCase(),
          );
          if (!target) {
            target = {
              ...c,
              id: crypto.randomUUID(),
              owner_user_id: user!.id,
              household_id: payload.household_id,
            };
            const created = target;
            setData((d) => ({ ...d, categories: [...d.categories, created] }));
          }
          payload = { ...payload, category_id: target.id };
        }
      }
      setData((d) => ({
        ...d,
        [table]: id
          ? d[table].map((r) => (r.id === id ? { ...r, ...payload } : r))
          : [...d[table], { ...payload, id: crypto.randomUUID() }],
        audit_events: [
          {
            id: crypto.randomUUID(),
            entity: table,
            action: id ? 'UPDATE' : 'INSERT',
            created_at: new Date().toISOString(),
          },
          ...d.audit_events,
        ],
      }));
      return;
    }
    const q = id
      ? client.current!.from(table).update(payload).eq('id', id)
      : client.current!.from(table).insert(payload);
    const r = await q.select();
    if (r.error) throw r.error;
    if (!r.data.length) throw new Error('Sem permissão para alterar esse registro.');
    await refresh();
  }
  async function rpc(fn: string, args: Row) {
    const r = await client.current!.rpc(fn, args);
    if (r.error) throw r.error;
    return r.data;
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      v = (k: string) => String(f.get(k) || '').trim();
    await act(async () => {
      if (modal === 'transaction') {
        const amount = cents(v('amount')),
          a = data.accounts.find((a) => a.id === v('account'));
        if (amount <= 0) throw new Error('Informe um valor maior que zero.');
        if (editing && changingScope && scopeProblem) throw new Error(scopeProblem);
        if (formScope === 'household' && !myHouse) throw new Error('Selecione uma casa.');
        if (!a || !canUseAccount(a, user!.id, formScope, house))
          throw new Error('Selecione uma conta válida para este âmbito.');
        if (!v('category')) throw new Error('Selecione uma categoria.');
        if (
          editing &&
          data.transaction_splits.some((s) => s.transaction_id === editing.id) &&
          (amount !== Number(editing.amount_cents) ||
            v('account') !== editing.account_id ||
            v('category') !== editing.category_id ||
            kind !== editing.kind ||
            v('date') !== editing.occurred_on ||
            v('status') !== editing.status)
        )
          throw new Error('Este lançamento tem uma divisão registrada. Só é possível editar a descrição.');
        if (v('status') === 'confirmed' && v('date') > today())
          throw new Error('Para uma data futura, selecione previsto.');
        await write(
          'transactions',
          {
            user_id: user!.id,
            description: v('description'),
            amount_cents: amount,
            kind,
            scope: formScope,
            household_id: formScope === 'household' ? house : null,
            account_id: v('account'),
            category_id: v('category'),
            occurred_on: v('date'),
            status: v('status'),
          },
          editing?.id,
        );
      } else if (modal === 'account') {
        if (v('date') > today()) throw new Error('A data do saldo inicial deve ser atual ou passada.');
        await write(
          'accounts',
          {
            name: v('name'),
            owner_user_id: user!.id,
            type: v('type'),
            household_id: editing ? editing.household_id : v('scope') === 'household' ? house : null,
            opening_on: editing && deletionBlock('accounts', editing, data) ? editing.opening_on : v('date'),
            opening_balance_cents:
              editing && deletionBlock('accounts', editing, data)
                ? editing.opening_balance_cents
                : cents(v('amount')),
          },
          editing?.id,
        );
      } else if (modal === 'category') {
        if (!v('name')) throw new Error('Informe o nome da categoria.');
        await write(
          'categories',
          editing
            ? { name: v('name') }
            : {
                name: v('name'),
                owner_user_id: user!.id,
                kind: v('kind'),
                household_id: v('scope') === 'household' ? house : null,
              },
          editing?.id,
        );
      } else if (modal === 'house') {
        if (demo) {
          const id = crypto.randomUUID();
          setData((d) => ({
            ...d,
            households: [...d.households, { id, name: v('name'), created_by: user!.id }],
            household_members: [...d.household_members, { household_id: id, user_id: user!.id, role: 'owner' }],
          }));
          setHouse(id);
        } else {
          const id = await rpc('create_household', { house_name: v('name') });
          await refresh();
          setHouse(id);
        }
      } else if (modal === 'invite') {
        if (demo) {
          setInviteResult('Entre na sua conta para criar um convite real.');
          return;
        }
        const token = await rpc('create_invite', { house_id: house, invite_email: v('email') });
        setInviteResult(location.origin + '/#invite=' + token);
        await refresh();
        return;
      }
      setModal('');
      notify(
        changingScope
          ? formScope === 'personal'
            ? 'Lançamento alterado para Pessoal.'
            : 'Lançamento compartilhado com ' + myHouse?.name + '.'
          : demo
            ? 'Salvo na demonstração.'
            : 'Salvo com sucesso.',
      );
    });
  }
  async function toggleAccount(account: Row) {
    await act(async () => {
      if (account.owner_user_id !== user?.id) throw new Error('Somente o dono pode ocultar esta conta.');
      await write('accounts', { is_hidden: !account.is_hidden }, account.id);
      notify(
        account.is_hidden
          ? 'Conta visível novamente.'
          : 'Conta oculta. Seus valores não entram no painel central.',
      );
    });
  }
  async function confirmDeletion() {
    if (busy || !editing) return;
    const table: DeletableTable =
        modal === 'delete-account' ? 'accounts' : modal === 'delete-category' ? 'categories' : 'transactions',
      id = editing.id;
    await act(async () => {
      const record = data[table].find((item) => item.id === id);
      if (!record || !user || !canDeleteRecord(table, record, user.id, data))
        throw new Error('Registro indisponível ou sem permissão para apagar.');
      const problem = deletionBlock(table, record, data);
      if (problem) throw new Error(problem);
      if (!demo) {
        const result = await client.current!.from(table).delete().eq('id', id).select('id').maybeSingle();
        if (result.error) throw new Error(deletionError(table, result.error));
        if (!result.data) throw new Error('O registro não existe mais ou você não tem permissão para apagá-lo.');
      }
      sequence.current++;
      setData((d) => ({ ...d, [table]: d[table].filter((item) => item.id !== id) }));
      if (table === 'categories' && catFilter === id) setCatFilter('');
      setModal('');
      setEditing(null);
      notify(
        table === 'accounts'
          ? 'Conta apagada.'
          : table === 'categories'
            ? 'Categoria apagada.'
            : 'Lançamento apagado.',
      );
      if (!demo) {
        try {
          await refresh();
        } catch {
          throw new Error(
            'O registro foi apagado, mas não foi possível atualizar os dados. Tente atualizar novamente.',
          );
        }
      }
    });
  }
  async function permission(peer: string, level: string) {
    await act(async () => {
      if (demo) {
        setData((d) => ({
          ...d,
          data_permissions: [
            ...d.data_permissions.filter(
              (p) => !(p.owner_user_id === user!.id && p.grantee_user_id === peer && p.household_id === house),
            ),
            ...(level === 'private'
              ? []
              : [{ owner_user_id: user!.id, grantee_user_id: peer, household_id: house, level }]),
          ],
        }));
        notify('Permissão simulada.');
        return;
      }
      const r =
        level === 'private'
          ? await client
              .current!.from('data_permissions')
              .delete()
              .eq('owner_user_id', user!.id)
              .eq('grantee_user_id', peer)
              .eq('household_id', house)
          : await client.current!.from('data_permissions').upsert({
              owner_user_id: user!.id,
              grantee_user_id: peer,
              household_id: house,
              level,
              updated_at: new Date().toISOString(),
            });
      if (r.error) throw r.error;
      await refresh();
      notify('Permissão atualizada.');
    });
  }
  const dashboard = dashboardData(data),
    overviewData = page === 'overview' || (page === 'transactions' && visibleOnly) ? dashboard : data;
  const accounts = overviewData.accounts.filter((a) =>
      scope === 'personal' ? a.owner_user_id === user?.id && !a.household_id : a.household_id === house,
    ),
    transactions = overviewData.transactions.filter((t) =>
      scope === 'personal' ? t.user_id === user?.id : t.scope === 'household' && t.household_id === house,
    ),
    period = transactions.filter((t) => t.occurred_on.startsWith(month)),
    sum = totals(period),
    available = accounts.reduce((s, a) => s + accountBalance(a, data, today()), 0),
    planned = period
      .filter((t) => t.status === 'planned')
      .reduce((s, t) => s + (t.kind === 'income' ? 1 : -1) * Number(t.amount_cents), 0),
    bounds = typeof chartRange === 'string' ? periodBounds(chartRange, today(), transactions) : chartRange,
    periodCaption =
      typeof chartRange === 'string'
        ? chartRange
        : bounds
          ? [bounds.start, bounds.end].map((day) => day.split('-').reverse().join('/')).join(' – ')
          : 'Mês selecionado',
    analysisRows =
      chartRange === 'Todo o período'
        ? transactions
        : bounds
          ? transactions.filter((t) => t.occurred_on >= bounds.start && t.occurred_on <= bounds.end)
          : period,
    rows = (
      page === 'overview'
        ? period
        : analysisRows.filter(
            (t) =>
              t.description.toLowerCase().includes(search.toLowerCase()) &&
              (filter === 'all' || t.status === filter) &&
              (!catFilter || t.category_id === catFilter),
          )
    )
      .slice()
      .sort((a, b) => b.occurred_on.localeCompare(a.occurred_on));
  const group = groups.find((g) => g.includes(page)),
    parent = group?.[0] || page;
  const hiddenIds = new Set(
    data.hidden_categories.filter((h) => h.user_id === user?.id).map((h) => h.category_id),
  );
  function go(id: string, category = '') {
    setPage(id);
    setSearch('');
    setCatFilter(category);
    setFilter(category ? 'confirmed' : 'all');
    setVisibleOnly(!!category);
    setMobile(false);
    setError('');
    setExporting(false);
    if (!category && id !== 'overview') setChartRange(null);
    window.scrollTo({ top: 0 });
  }
  async function toggleCategory(id: string, hide: boolean) {
    if (!user || busy) return;
    await act(async () => {
      const record = { user_id: user.id, category_id: id };
      if (!demo) {
        const table = client.current!.from('hidden_categories');
        const result = hide ? await table.insert(record) : await table.delete().match(record);
        if (result.error) throw result.error;
      }
      setData((d) => ({
        ...d,
        hidden_categories: [...d.hidden_categories.filter((h) => h.category_id !== id), ...(hide ? [record] : [])],
      }));
      notify(hide ? 'Oculta nas suas sugestões.' : 'Categoria reativada.');
    });
  }
  const deleting = modal === 'delete-transaction' || modal === 'delete-category' || modal === 'delete-account',
    deleteTable: DeletableTable =
      modal === 'delete-account' ? 'accounts' : modal === 'delete-category' ? 'categories' : 'transactions',
    deleteProblem = deleting && editing ? deletionBlock(deleteTable, editing, data) : '';
  const editingTx = modal === 'transaction' ? editing : null;
  const changingScope = !!editingTx && editingTx.scope !== formScope;
  const scopeProblem = editingTx ? scopeBlock(editingTx, data, user?.id) : '';
  const originalCategory = editingTx ? data.categories.find((c) => c.id === editingTx.category_id) : undefined;
  const categoryOptions =
    modal === 'transaction'
      ? transactionCategories(data.categories, data.household_members, user?.id, kind, formScope, house).filter(
          (c) => !hiddenIds.has(c.id) || c.id === editingTx?.category_id,
        )
      : [];
  const categoryDefault = matchingCategory(categoryOptions, originalCategory);
  const offerCopy =
    changingScope && formScope === 'household' && originalCategory?.kind === kind && !categoryDefault;
  if (!ready)
    return (
      <div className="loading">
        <Mountain />
        <p>Preparando seu CUME…</p>
      </div>
    );
  if (!user)
    return (
      <div className="auth">
        <section className="auth-art">
          <Logo />
          <h1>
            Seu próximo passo
            <br />
            começa com clareza.
          </h1>
          <p>
            Finanças pessoais e da casa, no mesmo lugar.
            <br />
            Cada pessoa no controle dos próprios dados.
          </p>
          <MountainArt />
        </section>
        <section className="auth-panel">
          <div className="auth-theme">
            <ThemeToggle />
          </div>
          <span className="eyebrow">CUME / UM PASSO DE CADA VEZ</span>
          <h2>{authMode === 'login' ? 'Bem-vindo de volta.' : 'Comece sua jornada.'}</h2>
          <p>
            {authMode === 'login'
              ? 'Entre para acompanhar seu dinheiro.'
              : 'Crie sua conta. Seus dados começam privados.'}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              act(async () => {
                if (!client.current) throw new Error('Configuração indisponível.');
                authStorage.current?.setRemember(rememberLogin);
                const cred = { email: String(f.get('email')), password: String(f.get('password')) };
                const r =
                  authMode === 'login'
                    ? await client.current.auth.signInWithPassword(cred)
                    : await client.current.auth.signUp({
                        ...cred,
                        options: { data: { display_name: f.get('name') }, emailRedirectTo: location.origin },
                      });
                if (r.error) throw r.error;
                if (authMode === 'signup' && !r.data.session)
                  notify('Confirme seu e-mail e depois volte ao CUME para entrar.');
              });
            }}
          >
            {authMode === 'signup' && <Field label="Seu nome" name="name" maxLength={80} autoComplete="name" />}
            <Field label="E-mail" name="email" type="email" autoComplete="email" />
            <Field
              label="Senha"
              name="password"
              type="password"
              minLength={authMode === 'signup' ? 12 : 1}
              autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
            />
            {authMode === 'signup' && <p className="form-note">Use pelo menos 12 caracteres.</p>}
            <label className="remember-login">
              <input
                type="checkbox"
                name="rememberLogin"
                checked={rememberLogin}
                disabled={busy}
                onChange={(e) => setRememberLogin(e.target.checked)}
              />
              <span>Manter conectado neste navegador</span>
            </label>
            {error && (
              <div className="error" role="alert">
                {error}
              </div>
            )}
            <button className="primary full" disabled={busy}>
              {busy ? 'Aguarde…' : authMode === 'login' ? 'Entrar' : 'Criar conta'}
              <ArrowRight size={16} />
            </button>
          </form>
          <button
            className="text-button"
            onClick={() => {
              setAuthMode(authMode === 'login' ? 'signup' : 'login');
              setError('');
            }}
          >
            {authMode === 'login' ? 'Ainda não tem conta? Cadastre-se' : 'Já tenho uma conta'}
          </button>
          <a className="demo-link" href="/?demo=1">
            Explorar demonstração <ArrowRight size={14} />
          </a>
          <span className="secure">
            <LockKeyhole size={14} />
            Seus registros são privados por padrão.
          </span>
        </section>
        {toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )}
      </div>
    );
  function table(items: Row[], compact = false) {
    return items.length ? (
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Lançamento</th>
              <th>Origem ou destino</th>
              <th>Data</th>
              <th>Status</th>
              <th className="right">Valor</th>
              <th aria-label="Ações" />
            </tr>
          </thead>
          <tbody>
            {items.slice(0, compact ? 5 : items.length).map((t) => (
              <tr key={t.id}>
                <td>
                  <div className="transaction-title">
                    <span className={'transaction-icon ' + t.kind}>
                      {t.kind === 'income' ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}
                    </span>
                    <span>
                      <strong>{t.description}</strong>
                      <small>
                        {(t.kind === 'income' ? 'Entrada' : 'Saída') +
                          ' · ' +
                          (data.accounts.find((a) => a.id === t.account_id)?.name || 'Conta compartilhada') +
                          (t.scope === 'household' ? ' · Casa · ' + name(t.user_id) : ' · Pessoal')}
                      </small>
                      <small className="compact-category">
                        {data.categories.find((c) => c.id === t.category_id)?.name || 'Sem categoria'}
                      </small>
                      <small className="mobile-transaction-meta">
                        {dateLabel(t.occurred_on)} ·{' '}
                        {t.status === 'confirmed'
                          ? 'Confirmado'
                          : t.status === 'planned'
                            ? 'Previsto'
                            : 'Cancelado'}
                      </small>
                    </span>
                  </div>
                </td>
                <td>
                  <span className="chip">
                    {data.categories.find((c) => c.id === t.category_id)?.name || 'Categoria'}
                  </span>
                </td>
                <td>{dateLabel(t.occurred_on)}</td>
                <td>
                  <span className={'status ' + t.status}>
                    {t.status === 'confirmed' ? 'Confirmado' : t.status === 'planned' ? 'Previsto' : 'Cancelado'}
                  </span>
                </td>
                <td className={'amount right ' + (t.kind === 'income' ? 'green' : '')}>
                  {t.kind === 'income' ? '+' : '−'} {money(Number(t.amount_cents))}
                </td>
                <td>
                  <div className="record-actions">
                    {t.user_id === user!.id && (
                      <button
                        className="icon-button"
                        aria-label={'Editar ' + t.description}
                        onClick={() => open('transaction', t)}
                      >
                        <Pencil size={15} />
                      </button>
                    )}
                    {canDeleteRecord('transactions', t, user!.id, data) && (
                      <button
                        className="icon-button danger"
                        aria-label={'Apagar lançamento: ' + t.description}
                        title="Apagar lançamento"
                        onClick={() => open('delete-transaction', t)}
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ) : (
      <Empty
        title="Nenhum lançamento por aqui."
        text="Registre uma entrada ou saída para começar."
        onClick={() => open('transaction')}
        label="Registrar lançamento"
      />
    );
  }
  function scopeSelect() {
    return (
      <label>
        Âmbito
        <select name="scope" defaultValue={scope}>
          <option value="personal">Pessoal</option>
          {house && <option value="household">Casa</option>}
        </select>
      </label>
    );
  }
  return (
    <div className="app">
      <aside
        id="cume-sidebar"
        role={mobile ? 'dialog' : undefined}
        aria-modal={mobile ? true : undefined}
        aria-label="Menu principal"
        className={'sidebar ' + (mobile ? 'visible' : '')}
      >
        <button className="mobile-close icon-button" aria-label="Fechar menu" onClick={() => setMobile(false)}>
          <X size={22} />
        </button>
        <Logo />
        <button className="primary side-register" onClick={() => open('transaction')}>
          <Plus size={19} />
          Registrar
        </button>
        <nav aria-label="Navegação principal">
          {pages.slice(0, 7).map(([id, label, Icon], i) => (
            <div key={id}>
              {[0, 3, 6].includes(i) && (
                <span className="nav-label">
                  {i === 0 ? 'DIA A DIA' : i === 3 ? 'ORGANIZAÇÃO' : 'COMPARTILHADO'}
                </span>
              )}
              <button
                aria-current={parent === id ? 'page' : undefined}
                className={parent === id ? 'active' : ''}
                onClick={() => go(id)}
              >
                <Icon size={19} />
                {label}
              </button>
            </div>
          ))}
        </nav>
        <button
          className={'profile-link ' + (parent === 'settings' ? 'current' : '')}
          onClick={() => go('settings')}
        >
          <Settings size={18} />
          Perfil e ajustes
          <ChevronRight size={16} />
        </button>
        <div className="profile">
          <span className="avatar">{me?.display_name?.[0] || 'V'}</span>
          <div>
            <strong>{me?.display_name || 'Você'}</strong>
            <small>{demo ? 'Conta de demonstração' : 'Conta pessoal'}</small>
          </div>
          <button
            className="icon-button"
            aria-label={demo ? 'Reiniciar demonstração' : 'Sair'}
            onClick={() => {
              if (demo) {
                setData(seed());
                setHouse('casa');
                notify('Demonstração reiniciada.');
              } else
                act(async () => {
                  const r = await client.current!.auth.signOut();
                  if (r.error) throw r.error;
                  setModal('');
                });
            }}
          >
            {demo ? <RefreshCw size={16} /> : <LogOut size={16} />}
          </button>
        </div>
      </aside>
      {mobile && <button className="mobile-backdrop" onClick={() => setMobile(false)} aria-label="Fechar menu" />}
      <div className="main">
        <header className="topbar">
          <div>
            <button
              className="mobile-menu icon-button"
              aria-label="Abrir menu"
              aria-controls="cume-sidebar"
              aria-expanded={mobile}
              onClick={() => setMobile(true)}
            >
              <Menu size={21} />
            </button>
            <span>
              CUME
              <ChevronRight size={13} />
              <b>{pages.find((p) => p[0] === page)?.[1]}</b>
            </span>
          </div>
          <div className="topbar-actions">
            <ThemeToggle />
            <small>
              <i className="live-dot" />
              {demo ? 'Ambiente demonstrativo' : 'Sessão autenticada'}
              <ShieldCheck size={16} />
            </small>
          </div>
        </header>
        {demo && (
          <div className="demo-bar">
            <Info size={15} />
            <span>
              <b>Demonstração interativa.</b> Dados fictícios; alterações duram até recarregar.
            </span>
            <a href="/">
              Entrar na minha conta <ArrowUpRight size={13} />
            </a>
          </div>
        )}
        <main>
          <div className="page-heading">
            <div>
              <span className="eyebrow">
                {page === 'overview' ? 'SEU DINHEIRO, COM PERSPECTIVA' : 'CUME / SEU ESPAÇO'}
              </span>
              <h1>
                {page === 'overview'
                  ? `Olá, ${me?.display_name?.split(' ')[0] || 'você'}.`
                  : pages.find((p) => p[0] === page)?.[1]}
              </h1>
              <p>
                {
                  (
                    {
                      overview: 'Veja as entradas, as saídas e o saldo das suas contas.',
                      transactions: 'Cada movimento conta. Acompanhe os seus aqui.',
                      accounts: 'Seu saldo real começa por contas bem organizadas.',
                      categories: 'Organize os lançamentos do seu jeito.',
                      mountain: 'Acompanhe a reserva da casa e planeje os próximos aportes.',
                      planning: 'Seu dinheiro disponível, seus compromissos e seus limites.',
                      calendar: 'Veja quando o dinheiro entrou e o que ainda está previsto.',
                      daily: 'Acompanhe seu ritmo com números de cada dia.',
                      simulate: 'Entenda o impacto antes de assumir um compromisso.',
                      reconcile: 'Confira seus registros com o saldo do extrato.',
                      house: 'Compartilhe a casa. Preserve sua individualidade.',
                      privacy: 'Você decide o que compartilhar e com quem.',
                      settings: 'Gerencie o acesso à sua conta do CUME.',
                    } as Row
                  )[page]
                }
              </p>
            </div>
            {(page === 'accounts' || page === 'categories') && (
              <button className="primary" onClick={() => open(page === 'accounts' ? 'account' : 'category')}>
                <Plus size={17} />
                {page === 'accounts' ? 'Nova conta' : 'Nova categoria'}
              </button>
            )}
          </div>
          {group && (
            <div className="sub-switch">
              {group.map((id) => {
                const [key, label, Icon] = pages.find((p) => p[0] === id)!;
                return (
                  <button key={key} aria-pressed={page === id} onClick={() => go(id)}>
                    <Icon size={17} />
                    {id === 'transactions'
                      ? 'Lista'
                      : id === 'accounts'
                        ? 'Minhas contas'
                        : id === 'planning'
                          ? 'Orçamento'
                          : id === 'settings'
                            ? 'Minha conta'
                            : label}
                  </button>
                );
              })}
            </div>
          )}
          {error && !modal && (
            <div className="error" role="alert">
              {error}
              <button className="text-button" onClick={() => act(refresh)}>
                Tentar novamente
              </button>
            </div>
          )}
          {['overview', 'transactions', 'planning', 'calendar', 'daily'].includes(page) && (
            <div className="view-toolbar">
              <div className="segmented">
                <button className={scope === 'personal' ? 'selected' : ''} onClick={() => setScope('personal')}>
                  <span className="tiny-avatar">{me?.display_name?.[0] || 'E'}</span>Pessoal
                </button>
                <button className={scope === 'household' ? 'selected' : ''} onClick={() => setScope('household')}>
                  <House size={15} />
                  Casa
                </button>
              </div>
              <div className="toolbar-right">
                {page === 'overview' && (
                  <button
                    className="secondary csv-open"
                    aria-expanded={exporting}
                    onClick={() => setExporting(!exporting)}
                  >
                    <Download size={16} />
                    {exporting ? 'Fechar' : 'Exportar CSV'}
                  </button>
                )}
                {scope === 'household' && (
                  <select aria-label="Selecionar casa" value={house} onChange={(e) => setHouse(e.target.value)}>
                    <option value="" disabled>
                      Selecione uma casa
                    </option>
                    {data.households.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                )}
                <label className="month-filter">
                  <CalendarDays size={15} />
                  <input
                    aria-label="Mês dos lançamentos"
                    type="month"
                    value={month}
                    onChange={(e) => {
                      if (e.target.value) setMonth(e.target.value);
                    }}
                  />
                </label>
              </div>
            </div>
          )}
          {page === 'mountain' && (
            <GoalPanel
              data={data}
              uid={user.id}
              house={house}
              setHouse={setHouse}
              db={client.current}
              demo={demo}
              refresh={refresh}
              setData={setData}
            />
          )}
          {page === 'overview' && (
            <>
              {exporting && <CsvExport data={data} uid={user.id} db={client.current} demo={demo} house={house} />}
              {scope === 'personal' && (
                <SafeSummary data={dashboard} uid={user.id} onOpen={() => go('planning')} />
              )}
              {scope === 'household' && !house && (
                <Empty
                  title="Sua casa começa aqui."
                  text="Crie um grupo para organizar as despesas compartilhadas."
                  label="Criar casa"
                  onClick={() => open('house')}
                />
              )}
              <div className="metrics">
                <div className="metric balance-card">
                  <div className="metric-label">
                    {scope === 'personal' ? 'Saldo das minhas contas' : 'Saldo das contas da casa'}
                    <Wallet size={18} />
                  </div>
                  <strong>{money(available)}</strong>
                  <small>● Saldo atual · somente confirmados</small>
                  <Mountain size={110} />
                </div>
                <Metric
                  title="Entradas do mês"
                  value={money(sum.income)}
                  detail="Receitas confirmadas"
                  tone="green"
                  icon={<ArrowDownLeft size={18} />}
                />
                <Metric
                  title="Saídas do mês"
                  value={money(sum.expense)}
                  detail={scope === 'personal' ? 'Pagamentos feitos por você' : 'Despesas compartilhadas'}
                  tone="rust"
                  icon={<ArrowUpRight size={18} />}
                />
                <Metric
                  title="Movimentos previstos"
                  value={money(planned)}
                  detail="Pendentes · não alteram o saldo"
                  tone="gold"
                  icon={<CalendarDays size={18} />}
                />
              </div>
              <section className="panel flow-panel">
                <div className="flow-heading">
                  <div>
                    <h2>Movimentações por categoria</h2>
                    <p>Valores confirmados. Selecione uma categoria para abrir o extrato.</p>
                  </div>
                  <details
                    className="period-select"
                    onToggle={(e) => {
                      if (e.currentTarget.open)
                        syncDates(bounds || { start: month + '-01', end: monthEnd(month) });
                    }}
                  >
                    <summary>
                      <CalendarDays size={16} />
                      {periodCaption}
                      <ChevronRight size={15} />
                    </summary>
                    <form
                      className="category-period"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!rangeStart || !rangeEnd || rangeStart > rangeEnd) {
                          setRangeError('A data final deve ser igual ou posterior à data inicial.');
                          return;
                        }
                        applyRange({ start: rangeStart, end: rangeEnd });
                        setRangeError('');
                        e.currentTarget.closest('details')?.removeAttribute('open');
                      }}
                    >
                      <div className="range-quick" role="group" aria-label="Períodos rápidos">
                        {presets.map((label) => (
                          <button
                            type="button"
                            className="secondary"
                            key={label}
                            aria-pressed={chartRange === label}
                            onClick={(e) => {
                              applyRange(label);
                              e.currentTarget.closest('details')?.removeAttribute('open');
                            }}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <div className="form-grid">
                        <label>
                          Data inicial
                          <input
                            type="date"
                            required
                            value={rangeStart}
                            onChange={(e) => setRangeStart(e.target.value)}
                          />
                        </label>
                        <label>
                          Data final
                          <input
                            type="date"
                            required
                            value={rangeEnd}
                            onChange={(e) => setRangeEnd(e.target.value)}
                          />
                        </label>
                      </div>
                      <div className="period-actions">
                        <button type="submit" className="primary">
                          Aplicar período
                        </button>
                        {chartRange && (
                          <button type="button" className="text-button" onClick={() => applyRange(null)}>
                            Voltar ao mês
                          </button>
                        )}
                      </div>
                      {rangeError && (
                        <p className="error" role="alert">
                          {rangeError}
                        </p>
                      )}
                    </form>
                  </details>
                </div>
                <div className="flows">
                  {(['income', 'expense'] as const).map((kind) => (
                    <Flow
                      key={kind}
                      items={analysisRows}
                      categories={data.categories}
                      kind={kind}
                      select={(id) => go('transactions', id)}
                    />
                  ))}
                </div>
              </section>
              <div className="dashboard-grid">
                <section className="panel transactions-panel">
                  <div className="panel-head">
                    <div>
                      <h2>Últimos lançamentos</h2>
                      <p>Movimentos do mês selecionado.</p>
                    </div>
                    <button
                      className="text-button"
                      onClick={() => {
                        go('transactions');
                        setVisibleOnly(true);
                      }}
                    >
                      Ver todos <ArrowRight size={14} />
                    </button>
                  </div>
                  {table(rows, true)}
                  <div className="panel-foot">
                    <LockKeyhole size={13} />
                    {scope === 'personal'
                      ? 'Seus lançamentos pessoais são privados por padrão.'
                      : 'Apenas lançamentos explicitamente compartilhados com a casa.'}
                  </div>
                </section>
                <section className="panel accounts-panel">
                  <div className="panel-head">
                    <h2>{scope === 'personal' ? 'Minhas contas' : 'Contas da casa'}</h2>
                    <button className="icon-button" aria-label="Adicionar conta" onClick={() => open('account')}>
                      <Plus size={18} />
                    </button>
                  </div>
                  {accounts.length ? (
                    accounts.map((a, i) => (
                      <div className="account-line" key={a.id}>
                        <span className={'account-icon color-' + i}>
                          <Wallet size={19} />
                        </span>
                        <div>
                          <strong>{a.name}</strong>
                          <small>{accountTypes[a.type]}</small>
                        </div>
                        <b>{money(accountBalance(a, data, today()))}</b>
                      </div>
                    ))
                  ) : (
                    <p className="empty-inline">Nenhuma conta cadastrada.</p>
                  )}
                  <button className="account-manage" onClick={() => go('accounts')}>
                    Gerenciar contas <ArrowUpRight size={15} />
                  </button>
                </section>
              </div>
              <div className="bottom-note">
                <span>
                  <ShieldCheck size={14} />
                  Privacidade é parte do caminho.
                </span>
                <span>BRL · Horário de Fortaleza</span>
              </div>
            </>
          )}
          {page === 'transactions' && (
            <section className="panel">
              {visibleOnly && (
                <div className="info-banner">
                  Contas ocultas não incluídas.
                  <button className="text-button" onClick={() => setVisibleOnly(false)}>
                    Incluir contas ocultas
                  </button>
                </div>
              )}
              {chartRange && (
                <div className="info-banner">
                  Período selecionado · {periodCaption}
                  <button className="text-button" onClick={() => applyRange(null)}>
                    Voltar ao mês
                  </button>
                </div>
              )}
              <div className="filters">
                <label className="search">
                  <Search size={17} />
                  <input
                    aria-label="Buscar lançamento"
                    placeholder="Buscar lançamento…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
                <select aria-label="Filtrar status" value={filter} onChange={(e) => setFilter(e.target.value)}>
                  <option value="all">Todos os status</option>
                  <option value="confirmed">Confirmados</option>
                  <option value="planned">Previstos</option>
                  <option value="cancelled">Cancelados</option>
                </select>
                <select
                  aria-label="Filtrar categoria"
                  value={catFilter}
                  onChange={(e) => setCatFilter(e.target.value)}
                >
                  <option value="">Todas as categorias</option>
                  {data.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              {table(rows)}
              <div className="panel-foot">{rows.length} lançamento(s) · Cancelamentos preservam o histórico.</div>
            </section>
          )}
          {page === 'accounts' && (
            <>
              <div className="info-banner">
                <Info size={19} />
                <span>
                  O saldo inclui o saldo inicial e as movimentações a partir dessa data. Lançamentos anteriores
                  ficam no histórico, sem alterar esse saldo. Despesas da casa pagas por você também reduzem sua
                  conta.
                </span>
              </div>
              <div className="hidden-accounts-toolbar">
                <button className="secondary" onClick={() => setShowHidden(!showHidden)}>
                  {showHidden
                    ? 'Esconder contas ocultas'
                    : `Mostrar contas ocultas (${data.accounts.filter((a) => a.is_hidden).length})`}
                </button>
                <p>Contas ocultas ficam fora do painel central. O histórico é preservado.</p>
              </div>
              <div className="account-grid">
                {data.accounts
                  .filter((a) => showHidden || !a.is_hidden)
                  .map((a) => (
                    <section key={a.id} className="panel account-card">
                      <div className="panel-head">
                        <span className="account-icon">
                          <Wallet />
                        </span>
                        <span className="chip">{a.household_id ? 'Casa' : 'Pessoal'}</span>
                      </div>
                      <h2>{a.name}</h2>
                      <p>
                        {accountTypes[a.type]}
                        {a.is_hidden ? ' · Oculta' : ''}
                      </p>
                      <strong className="big-amount">{money(accountBalance(a, data, today()))}</strong>
                      <div className="account-details">
                        <span>
                          Saldo inicial<b>{money(Number(a.opening_balance_cents))}</b>
                        </span>
                        <span>
                          Data de referência<b>{dateLabel(a.opening_on)}</b>
                        </span>
                      </div>
                      {canDeleteRecord('accounts', a, user.id, data) && (
                        <div className="record-actions">
                          <button className="secondary" onClick={() => open('account', a)}>
                            <Pencil size={16} />
                            Editar
                          </button>
                          <button className="secondary" disabled={busy} onClick={() => toggleAccount(a)}>
                            {a.is_hidden ? <Eye size={16} /> : <EyeOff size={16} />}{' '}
                            {a.is_hidden ? 'Mostrar' : 'Ocultar'}
                          </button>
                          <button
                            className="icon-button danger"
                            aria-label={'Apagar conta: ' + a.name}
                            onClick={() => open('delete-account', a)}
                          >
                            <Trash2 size={18} />
                          </button>
                        </div>
                      )}
                    </section>
                  ))}
                <button className="add-card" onClick={() => open('account')}>
                  <Plus size={27} />
                  <strong>Adicionar uma conta</strong>
                  <small>Banco, carteira ou dinheiro</small>
                </button>
              </div>
            </>
          )}
          {page === 'categories' && (
            <CategoryList data={data} uid={user.id} toggle={toggleCategory} open={open} busy={busy} />
          )}
          {page === 'house' && (
            <>
              <div className="house-toolbar">
                <select aria-label="Casa selecionada" value={house} onChange={(e) => setHouse(e.target.value)}>
                  <option value="">Selecione uma casa</option>
                  {data.households.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
                <button className="secondary" onClick={() => open('house')}>
                  <Plus size={16} />
                  Criar casa
                </button>
              </div>
              {myHouse && (
                <section className="panel">
                  <div className="panel-head">
                    <div>
                      <h2>{myHouse.name}</h2>
                      <p>Dados pessoais continuam privados.</p>
                    </div>
                    {owner && (
                      <button className="secondary" onClick={() => open('invite')}>
                        <Plus size={15} />
                        Convidar
                      </button>
                    )}
                  </div>
                  {data.household_members
                    .filter((m) => m.household_id === house)
                    .map((m) => (
                      <div className="settings-row" key={m.user_id}>
                        <span className="avatar">{name(m.user_id)[0]}</span>
                        <div>
                          <strong>
                            {name(m.user_id)}
                            {m.user_id === user.id ? ' (você)' : ''}
                          </strong>
                          <small>{m.role === 'owner' ? 'Administrador' : 'Membro'}</small>
                        </div>
                        {m.role !== 'owner' && (owner || m.user_id === user.id) && (
                          <button className="text-button danger" onClick={() => open('remove', m)}>
                            Remover
                          </button>
                        )}
                      </div>
                    ))}
                  <div className="panel-foot">
                    <ShieldCheck size={14} />
                    Administrar a casa não dá acesso a gastos pessoais.
                  </div>
                </section>
              )}
              <section className="panel join-panel">
                <h2>Recebeu um convite?</h2>
                <p>Use o mesmo e-mail confirmado para o qual o convite foi criado.</p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    act(async () => {
                      if (demo) throw new Error('Entre na sua conta para aceitar um convite real.');
                      const token = invite.includes('#')
                        ? new URLSearchParams(invite.split('#')[1]).get('invite')
                        : invite;
                      const h = await rpc('accept_invite', { invite_token: token?.trim() });
                      await refresh();
                      setHouse(h);
                      setInvite('');
                      notify('Você entrou na casa.');
                    });
                  }}
                >
                  <input
                    value={invite}
                    onChange={(e) => setInvite(e.target.value)}
                    placeholder="Cole o link ou código do convite"
                    aria-label="Código do convite"
                    required
                  />
                  <button className="primary" disabled={busy}>
                    Aceitar convite
                  </button>
                </form>
              </section>
              {data.household_invites.filter((i) => i.household_id === house).length > 0 && (
                <section className="panel">
                  <div className="panel-head">
                    <h2>Convites</h2>
                  </div>
                  {data.household_invites
                    .filter((i) => i.household_id === house)
                    .map((i) => (
                      <div className="settings-row" key={i.id}>
                        <div>
                          <strong>{i.email}</strong>
                          <small>
                            {i.revoked_at
                              ? 'Revogado'
                              : i.accepted_at
                                ? 'Aceito'
                                : new Date(i.expires_at) < new Date()
                                  ? 'Expirado'
                                  : 'Pendente'}{' '}
                            · {new Date(i.expires_at).toLocaleDateString('pt-BR')}
                          </small>
                        </div>
                        {!i.accepted_at && !i.revoked_at && (
                          <button
                            className="text-button"
                            disabled={busy}
                            onClick={() =>
                              act(async () => {
                                await rpc('revoke_invite', { invite_id: i.id });
                                await refresh();
                              })
                            }
                          >
                            Revogar
                          </button>
                        )}
                      </div>
                    ))}
                </section>
              )}
            </>
          )}
          {page === 'settings' && (
            <AccountSettings
              db={client.current}
              email={user.email || ''}
              demo={demo}
              onSaved={() => notify('Senha alterada com sucesso. Use a nova senha no próximo login.')}
            />
          )}
          {page === 'privacy' && (
            <>
              <div className="privacy-hero">
                <ShieldCheck size={34} />
                <div>
                  <h2>Seus dados começam privados.</h2>
                  <p>Libere um resumo ou detalhes para cada pessoa. Quem recebe acesso pode apenas ler.</p>
                </div>
                <span className="chip">Você no controle</span>
              </div>
              <section className="panel">
                <div className="panel-head">
                  <h2>O que compartilho</h2>
                  <select
                    aria-label="Casa das permissões"
                    value={house}
                    onChange={(e) => setHouse(e.target.value)}
                  >
                    {data.households.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                </div>
                {data.household_members
                  .filter((m) => m.household_id === house && m.user_id !== user.id)
                  .map((m) => (
                    <div className="settings-row permission-row" key={m.user_id}>
                      <span className="avatar">{name(m.user_id)[0]}</span>
                      <div>
                        <strong>{name(m.user_id)}</strong>
                        <small>Acesso aos meus lançamentos pessoais</small>
                      </div>
                      <select
                        aria-label={'Compartilhar com ' + name(m.user_id)}
                        disabled={busy}
                        value={
                          data.data_permissions.find(
                            (p) =>
                              p.owner_user_id === user.id &&
                              p.grantee_user_id === m.user_id &&
                              p.household_id === house,
                          )?.level || 'private'
                        }
                        onChange={(e) => permission(m.user_id, e.target.value)}
                      >
                        <option value="private">Privado</option>
                        <option value="summary">Somente resumo</option>
                        <option value="details">Detalhes · leitura</option>
                      </select>
                    </div>
                  ))}
                <div className="permission-key">
                  <p>
                    <b>Privado</b> Ninguém vê seus lançamentos pessoais.
                  </p>
                  <p>
                    <b>Resumo</b> Somente totais mensais de entradas e saídas pessoais.
                  </p>
                  <p>
                    <b>Detalhes</b> Lançamentos pessoais e categorias; sem edição ou acesso ao saldo inicial das
                    contas.
                  </p>
                </div>
              </section>
              <section className="panel">
                <div className="panel-head">
                  <h2>Compartilhado comigo</h2>
                  <label className="month-filter">
                    <input
                      type="month"
                      aria-label="Mês do resumo compartilhado"
                      value={month}
                      onChange={(e) => {
                        if (e.target.value) setMonth(e.target.value);
                      }}
                    />
                  </label>
                </div>
                {data.summaries.filter((p) => p.household_id === house).length ? (
                  data.summaries
                    .filter((p) => p.household_id === house)
                    .map((p) => (
                      <div className="settings-row" key={p.owner_user_id}>
                        <div>
                          <strong>{name(p.owner_user_id)}</strong>
                          <small>Resumo pessoal de {month.split('-').reverse().join('/')}</small>
                        </div>
                        <span>
                          Entradas: {money(Number(p.income_cents))}
                          <br />
                          Saídas: {money(Number(p.expense_cents))}
                        </span>
                      </div>
                    ))
                ) : (
                  <p className="empty-inline">Nenhum resumo foi compartilhado com você.</p>
                )}
                {data.data_permissions
                  .filter(
                    (p) => p.household_id === house && p.grantee_user_id === user.id && p.level === 'details',
                  )
                  .map((p) => (
                    <div key={p.owner_user_id}>
                      {table(
                        data.transactions.filter(
                          (t) =>
                            t.user_id === p.owner_user_id &&
                            t.scope === 'personal' &&
                            t.occurred_on.startsWith(month),
                        ),
                      )}
                    </div>
                  ))}
              </section>
              <section className="panel">
                <div className="panel-head">
                  <h2>Meu histórico de alterações</h2>
                  <span className="chip">Últimos 50 eventos</span>
                </div>
                {data.audit_events.length ? (
                  data.audit_events.slice(0, 50).map((a) => (
                    <div className="audit-row" key={a.id}>
                      <CheckCircle2 size={15} />
                      <span>
                        {(
                          {
                            transactions: 'Lançamento',
                            accounts: 'Conta',
                            categories: 'Categoria',
                            data_permissions: 'Permissão',
                            budgets: 'Orçamento',
                            spending_plans: 'Planejamento',
                            transaction_splits: 'Rateio',
                            settlements: 'Reembolso',
                            reconciliations: 'Conferência',
                            account_adjustments: 'Ajuste de saldo',
                          } as Row
                        )[a.entity] || a.entity}{' '}
                        ·{' '}
                        {
                          (
                            {
                              INSERT: 'criado',
                              UPDATE: 'atualizado',
                              DELETE: a.entity === 'data_permissions' ? 'revogado' : 'apagado',
                            } as Row
                          )[a.action]
                        }
                      </span>
                      <small>
                        {new Date(a.created_at).toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' })}
                      </small>
                    </div>
                  ))
                ) : (
                  <p className="empty-inline">As alterações aparecerão aqui.</p>
                )}
              </section>
            </>
          )}
          {['planning', 'calendar', 'daily', 'simulate', 'reconcile'].includes(page) && (
            <Intelligence
              key={page + scope + house + month}
              page={page}
              data={data}
              uid={user.id}
              house={house}
              scope={scope}
              month={month}
              demo={demo}
              setData={setData}
              write={write}
              rpc={rpc}
              refresh={refresh}
              onEdit={(t) => open('transaction', t)}
            />
          )}
        </main>
      </div>
      {modal && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setModal('');
          }}
        >
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <div className="modal-head">
              <div>
                <span className="eyebrow">CUME / UM PASSO DE CADA VEZ</span>
                <h2 id="modal-title">
                  {
                    (
                      {
                        transaction: editing ? 'Editar lançamento' : 'O que aconteceu?',
                        account: editing ? 'Editar conta' : 'Adicionar conta',
                        'delete-account': 'Apagar conta?',
                        category: editing ? 'Editar nome da categoria' : 'Nova categoria',
                        house: 'Uma casa para compartilhar',
                        invite: 'Convidar para a casa',
                        remove: 'Remover membro?',
                        'delete-transaction': 'Apagar lançamento?',
                        'delete-category': 'Apagar categoria?',
                      } as Row
                    )[modal]
                  }
                </h2>
              </div>
              <button className="icon-button" aria-label="Fechar" disabled={busy} onClick={() => setModal('')}>
                <X />
              </button>
            </div>
            {deleting ? (
              <div className="delete-confirmation">
                <p>
                  Você está prestes a apagar{' '}
                  <strong>{deleteTable !== 'transactions' ? editing?.name : editing?.description}</strong>
                  {deleteTable === 'transactions' && editing ? ` (${money(Number(editing.amount_cents))})` : ''}.
                </p>
                {deleteProblem ? (
                  <div className="info-banner" role="status">
                    {deleteProblem}
                  </div>
                ) : (
                  <p>
                    {deleteTable === 'transactions' ? 'Os saldos e relatórios serão atualizados. ' : ''}Esta ação
                    não pode ser desfeita.
                  </p>
                )}
                {error && (
                  <div className="error" role="alert">
                    {error}
                  </div>
                )}
                <div className="modal-actions">
                  <button
                    type="button"
                    className="secondary"
                    autoFocus
                    disabled={busy}
                    onClick={() => setModal('')}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="danger-button"
                    disabled={busy || !!deleteProblem}
                    onClick={confirmDeletion}
                  >
                    <Trash2 size={16} />
                    {busy ? 'Apagando…' : 'Apagar'}
                  </button>
                </div>
              </div>
            ) : modal === 'remove' ? (
              <>
                <p>
                  O membro perderá o acesso à casa. As permissões entre vocês nessa casa serão revogadas e os
                  registros financeiros serão preservados.
                </p>
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() =>
                    act(async () => {
                      if (demo)
                        setData((d) => ({
                          ...d,
                          household_members: d.household_members.filter(
                            (m) => !(m.household_id === house && m.user_id === editing!.user_id),
                          ),
                          data_permissions: d.data_permissions.filter(
                            (p) =>
                              !(
                                p.household_id === house &&
                                (p.owner_user_id === editing!.user_id || p.grantee_user_id === editing!.user_id)
                              ),
                          ),
                        }));
                      else {
                        await rpc('remove_member', { house_id: house, member_id: editing!.user_id });
                        await refresh();
                      }
                      setModal('');
                      notify('Membro removido.');
                    })
                  }
                >
                  Confirmar remoção
                </button>
              </>
            ) : (
              <form onSubmit={save}>
                {modal === 'transaction' && (
                  <>
                    {scopeProblem && <div className="info-banner">{scopeProblem}</div>}
                    <div className="segmented full">
                      <button
                        type="button"
                        className={kind === 'expense' ? 'selected' : ''}
                        onClick={() => setKind('expense')}
                      >
                        <ArrowUpRight size={16} />
                        Despesa
                      </button>
                      <button
                        type="button"
                        className={kind === 'income' ? 'selected' : ''}
                        onClick={() => setKind('income')}
                      >
                        <ArrowDownLeft size={16} />
                        Receita
                      </button>
                    </div>
                    <Field
                      label="Valor"
                      name="amount"
                      inputMode="decimal"
                      autoFocus
                      placeholder="0,00"
                      className="amount-input"
                      defaultValue={editing ? (editing.amount_cents / 100).toFixed(2).replace('.', ',') : ''}
                    />
                    <Field
                      label="Descrição"
                      name="description"
                      maxLength={200}
                      defaultValue={editing?.description || ''}
                      placeholder="Ex.: compras da semana"
                    />
                    <div className="form-grid">
                      <label>
                        Âmbito
                        <select
                          value={formScope}
                          name="scope"
                          disabled={!!scopeProblem || !myHouse}
                          onChange={(e) => {
                            const next = e.target.value;
                            setFormScope(next);
                            setError('');
                            const account = data.accounts.find((a) => a.id === transactionAccount);
                            if (!account || !canUseAccount(account, user.id, next, house)) {
                              const original = data.accounts.find((a) => a.id === editingTx?.account_id);
                              setTransactionAccount(
                                original && canUseAccount(original, user.id, next, house) ? original.id : '',
                              );
                            }
                          }}
                        >
                          <option value="personal">Pessoal</option>
                          {house && <option value="household">Casa · {myHouse?.name}</option>}
                        </select>
                      </label>
                      <label>
                        Categoria
                        <select
                          key={kind + formScope + house}
                          name="category"
                          required
                          defaultValue={categoryDefault}
                        >
                          <option value="" disabled>
                            Selecione
                          </option>
                          {offerCopy && (
                            <option value={originalCategory.id}>Usar “{originalCategory.name}” na casa</option>
                          )}
                          {categoryOptions.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                              {formScope === 'personal' && c.household_id ? ' · usar no Pessoal' : ''}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    {changingScope && (
                      <p className="info-banner" role="status">
                        {formScope === 'household'
                          ? 'Se mantiver a conta pessoal, o lançamento continuará no seu extrato e também aparecerá na casa.'
                          : 'O lançamento sairá da casa. Selecione a conta pessoal correspondente.'}
                      </p>
                    )}
                    {editingTx && !myHouse && !scopeProblem && (
                      <p className="form-note">Para compartilhar, crie uma casa ou entre em uma.</p>
                    )}
                    <label>
                      Conta
                      <select
                        name="account"
                        required
                        value={transactionAccount}
                        onChange={(e) => setTransactionAccount(e.target.value)}
                      >
                        <option value="" disabled>
                          Selecione a conta
                        </option>
                        {data.accounts
                          .filter((a) => !a.is_hidden || a.id === editing?.account_id)
                          .filter((a) => canUseAccount(a, user.id, formScope, house))
                          .map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name} · {a.household_id ? 'Casa' : 'Pessoal'}
                            </option>
                          ))}
                      </select>
                    </label>
                    <div className="form-grid">
                      <Field
                        label="Data"
                        name="date"
                        type="date"
                        value={transactionDate}
                        onChange={(e) => setTransactionDate(e.target.value)}
                      />
                      <label>
                        Status
                        <select name="status" defaultValue={editing?.status || 'confirmed'}>
                          <option value="confirmed">Confirmado</option>
                          <option value="planned">Previsto</option>
                          {editing && <option value="cancelled">Cancelado</option>}
                        </select>
                      </label>
                    </div>
                    {transactionDate &&
                      transactionAccount &&
                      transactionDate <
                        (data.accounts.find((a) => a.id === transactionAccount)?.opening_on || '') && (
                        <p className="info-banner" role="status">
                          Esse lançamento é anterior ao saldo inicial da conta. Ele aparecerá nos relatórios da
                          data escolhida e não será somado nem descontado novamente do saldo atual.
                        </p>
                      )}
                    {formScope === 'personal' && categoryOptions.some((c) => c.household_id) && (
                      <p className="form-note">
                        Ao usar uma categoria da casa, o CUME cria ou reutiliza uma categoria pessoal com o mesmo
                        nome. Seu lançamento continua privado.
                      </p>
                    )}
                    <p className="form-note">
                      <LockKeyhole size={14} />
                      {formScope === 'personal'
                        ? 'Respeita suas permissões pessoais.'
                        : 'Os membros da casa poderão ver este lançamento.'}
                    </p>
                  </>
                )}
                {modal === 'account' && (
                  <>
                    <Field
                      label="Nome da conta"
                      name="name"
                      autoFocus
                      maxLength={80}
                      defaultValue={editing?.name || ''}
                    />
                    <div className="form-grid">
                      <label>
                        Tipo
                        <select name="type" defaultValue={editing?.type || 'bank'}>
                          <option value="bank">Conta bancária</option>
                          <option value="cash">Dinheiro</option>
                          <option value="wallet">Carteira digital</option>
                        </select>
                      </label>
                      {editing ? (
                        <label>
                          Âmbito
                          <input disabled value={editing.household_id ? 'Casa' : 'Pessoal'} />
                        </label>
                      ) : (
                        scopeSelect()
                      )}
                    </div>
                    <Field
                      label="Saldo inicial (R$)"
                      name="amount"
                      inputMode="decimal"
                      disabled={!!editing && !!deletionBlock('accounts', editing, data)}
                      defaultValue={
                        editing
                          ? (Number(editing.opening_balance_cents) / 100).toFixed(2).replace('.', ',')
                          : '0,00'
                      }
                    />
                    <Field
                      label="Data do saldo inicial"
                      name="date"
                      type="date"
                      disabled={!!editing && !!deletionBlock('accounts', editing, data)}
                      defaultValue={editing?.opening_on || today()}
                      max={today()}
                    />
                    <p className="form-note">
                      {editing && deletionBlock('accounts', editing, data)
                        ? 'O saldo inicial e sua data ficam protegidos após movimentações ou conferências.'
                        : 'Informe o saldo antes dos lançamentos dessa data. Ele não será contado como receita.'}
                    </p>
                  </>
                )}
                {modal === 'category' && (
                  <>
                    <Field
                      label="Nome"
                      name="name"
                      autoFocus
                      maxLength={60}
                      defaultValue={editing?.name || ''}
                      placeholder="Ex.: Educação"
                    />
                    {!editing && (
                      <div className="form-grid">
                        <label>
                          Tipo
                          <select name="kind">
                            <option value="expense">Despesa</option>
                            <option value="income">Receita</option>
                          </select>
                        </label>
                        {scopeSelect()}
                      </div>
                    )}
                    {editing && (
                      <p className="form-note">
                        O novo nome será exibido nos lançamentos e gráficos que usam esta categoria.
                      </p>
                    )}
                  </>
                )}
                {modal === 'house' && (
                  <>
                    <Field
                      label="Nome da casa"
                      name="name"
                      maxLength={80}
                      autoFocus
                      placeholder="Ex.: Nossa casa"
                    />
                    <p className="form-note">
                      Você será administrador. Cada pessoa terá sua própria conta e privacidade.
                    </p>
                  </>
                )}
                {modal === 'invite' && (
                  <>
                    <Field label="E-mail do convidado" name="email" type="email" autoFocus />
                    <p className="form-note">
                      Válido por 7 dias, com uso único e e-mail confirmado. Nenhuma mensagem será enviada. O
                      convidado também precisa de acesso a esta versão privada do site.
                    </p>
                    {inviteResult && (
                      <div className="invite-result">
                        <p>{inviteResult}</p>
                        {!demo && (
                          <button
                            className="secondary"
                            type="button"
                            onClick={() =>
                              navigator.clipboard
                                .writeText(inviteResult)
                                .then(() => notify('Link copiado.'))
                                .catch(() => setError('Selecione o link e copie manualmente.'))
                            }
                          >
                            <Copy size={14} />
                            Copiar link
                          </button>
                        )}
                      </div>
                    )}
                  </>
                )}
                {error && (
                  <div className="error" role="alert">
                    {error}
                  </div>
                )}
                <div className="modal-actions">
                  {modal === 'transaction' &&
                    editing &&
                    canDeleteRecord('transactions', editing, user.id, data) && (
                      <button
                        type="button"
                        className="text-button danger delete-from-editor"
                        disabled={busy}
                        onClick={() => open('delete-transaction', editing)}
                      >
                        <Trash2 size={16} />
                        Apagar
                      </button>
                    )}
                  <button type="button" className="secondary" disabled={busy} onClick={() => setModal('')}>
                    Fechar
                  </button>
                  <button className="primary" disabled={busy}>
                    {busy
                      ? 'Salvando…'
                      : modal === 'invite'
                        ? 'Gerar convite'
                        : editing
                          ? 'Salvar alterações'
                          : 'Salvar'}
                    <Check size={16} />
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}
      {!modal && !mobile && (
        <nav className="mobile-bottom-nav" aria-label="Atalhos">
          <button
            aria-current={page === 'overview' ? 'page' : undefined}
            onClick={() => {
              go('overview');
            }}
          >
            <LayoutDashboard size={20} />
            <span>Início</span>
          </button>
          <button
            aria-current={parent === 'transactions' ? 'page' : undefined}
            onClick={() => {
              go('transactions');
            }}
          >
            <ArrowLeftRight size={20} />
            <span>Extrato</span>
          </button>
          <button className="mobile-add" onClick={() => open('transaction')}>
            <Plus size={22} />
            <span>Registrar</span>
          </button>
          <button
            aria-current={page === 'mountain' ? 'page' : undefined}
            onClick={() => {
              go('mountain');
            }}
          >
            <Mountain size={20} />
            <span>Metas</span>
          </button>
          <button aria-controls="cume-sidebar" aria-expanded={mobile} onClick={() => setMobile(true)}>
            <Menu size={20} />
            <span>Menu</span>
          </button>
        </nav>
      )}
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={17} />
          {toast}
        </div>
      )}
    </div>
  );
}
function Field({ label, ...props }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label>
      {label}
      <input required {...props} />
    </label>
  );
}
function Logo() {
  return (
    <div className="logo">
      <Mountain size={35} strokeWidth={2.1} />
      <span>
        cume<span>.</span>
      </span>
    </div>
  );
}
function Metric({
  title,
  value,
  detail,
  icon,
  tone,
}: {
  title: string;
  value: string;
  detail: string;
  icon: React.ReactNode;
  tone: string;
}) {
  return (
    <div className="metric">
      <div className="metric-label">
        {title}
        <span className={'metric-icon ' + tone}>{icon}</span>
      </div>
      <strong>{value}</strong>
      <small>{detail}</small>
    </div>
  );
}
function Empty({
  title,
  text,
  label,
  onClick,
}: {
  title: string;
  text: string;
  label: string;
  onClick: () => void;
}) {
  return (
    <div className="empty">
      <Mountain size={30} />
      <h3>{title}</h3>
      <p>{text}</p>
      <button className="secondary" onClick={onClick}>
        <Plus size={15} />
        {label}
      </button>
    </div>
  );
}
function MountainArt() {
  return (
    <svg className="mountain-art" viewBox="0 0 260 190" fill="none" aria-hidden="true">
      <circle cx="185" cy="43" r="26" fill="#ecdbac" />
      <path d="M0 180 76 57 119 112 156 37 260 180Z" fill="#c4d5b5" />
      <path d="m48 180 90-108 58 108Z" fill="#8eae91" />
      <path d="m83 180 73-143 32 55 72 88Z" fill="#668f79" />
      <path d="m156 37-26 51 21-7 15 9 10-18Z" fill="#e7eddc" />
      <path d="M150 184c-60-46 71-35 14-83" stroke="#ecdfb7" strokeWidth="5" strokeLinecap="round" />
      <path d="m164 100 1-16m0 0 17 4-17 5" stroke="#244c3c" strokeWidth="2.5" />
    </svg>
  );
}
