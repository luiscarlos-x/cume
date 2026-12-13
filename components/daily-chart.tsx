'use client';
import { useRef, useEffect, useState, useId } from 'react';
import { ChevronLeft, ChevronRight, Check } from 'lucide-react';
import { money, today, dateLabel, type Row } from '../lib/finance';
import { chartScale } from '../lib/chart-scale';

const colors = {
  balance: 'var(--actual)',
  projected: 'var(--forecast)',
  income: 'var(--credit)',
  expense: 'var(--debit)',
};
const captions = { balance: 'Saldo realizado', projected: 'Projeção', income: 'Entradas', expense: 'Saídas' };
type Key = keyof typeof colors;
type Filter = 'both' | 'income' | 'expense';
const filters: [Filter, string][] = [
  ['both', 'Ambas'],
  ['income', 'Entradas'],
  ['expense', 'Saídas'],
];
function Legend({ field }: { field: Key }) {
  return (
    <span className={'trend-key ' + field}>
      <i style={{ color: colors[field] }} />
      {captions[field]}
    </span>
  );
}
function Plot({
  data,
  index,
  choose,
  fields,
  lines = false,
}: {
  data: Row[];
  index: number;
  choose: (i: number) => void;
  fields: Key[];
  lines?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null),
    id = useId();
  const [width, setWidth] = useState(800);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(200, Math.round(entry.contentRect.width))));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  const values = data.flatMap((r) => fields.map((k) => r[k])).filter(Number.isFinite);
  const scale = chartScale(values.length ? values : [0], !lines);
  const compact = width < 540,
    top = 13,
    h = lines ? 153 : 122;
  const formatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
  const short = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumSignificantDigits: 4 });
  const tick = (v: number) => (Math.abs(v) >= 10000000 ? short.format(v / 100) : formatter.format(v / 100));
  const left = compact ? 60 : 76;
  const slot = (width - left - 8) / data.length;
  const x = (i: number) => left + (i + 0.5) * slot,
    y = (v: number) => top + h * scale.position(v);
  const stride = slot >= 28 ? 1 : slot >= 14 ? 2 : slot >= 9 ? 4 : 7;
  const now = today(),
    current = data.findIndex((d) => d.date === now);
  const bw = Math.min(17, slot * (fields.length === 2 ? 0.37 : 0.68));
  const empty = !values.length || (!lines && values.every((v) => v === 0));
  const move = (clientX: number) => {
    const i = Math.floor((clientX - ref.current!.getBoundingClientRect().left - left) / slot);
    if (i >= 0 && i < data.length) choose(i);
  };
  return (
    <div className="trend-plot" ref={ref}>
      {empty ? (
        <p className="trend-none">
          {lines ? 'Sem saldo disponível para esta seleção.' : 'Nenhum movimento confirmado nesta seleção.'}
        </p>
      ) : (
        <svg
          role="slider"
          aria-label={lines ? 'Consultar o saldo por dia' : 'Consultar as movimentações por dia'}
          aria-valuemin={1}
          aria-valuemax={data.length}
          aria-valuenow={index + 1}
          aria-valuetext={
            dateLabel(data[index].date) +
            ', ' +
            fields
              .map((k) => captions[k] + ' ' + (data[index][k] == null ? 'indisponível' : money(data[index][k])))
              .join(', ')
          }
          tabIndex={0}
          viewBox={`0 0 ${width} ${h + 44}`}
          onPointerDown={(e) => move(e.clientX)}
          onPointerMove={(e) => {
            if (e.pointerType !== 'touch' || e.buttons) move(e.clientX);
          }}
          onKeyDown={(e) => {
            const targets: Record<string, number> = {
              ArrowLeft: index - 1,
              ArrowRight: index + 1,
              ArrowDown: index - 1,
              ArrowUp: index + 1,
              Home: 0,
              End: data.length - 1,
            };
            if (Object.hasOwn(targets, e.key)) {
              e.preventDefault();
              choose(Math.max(0, Math.min(data.length - 1, targets[e.key])));
            }
          }}
        >
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop stopColor={colors.balance} stopOpacity=".19" />
              <stop offset="1" stopColor={colors.balance} stopOpacity=".01" />
            </linearGradient>
          </defs>
          {scale.ticks.map((v) => (
            <g key={v}>
              <line
                x1={left}
                x2={width - 6}
                y1={y(v)}
                y2={y(v)}
                stroke="var(--daily-grid)"
                strokeDasharray={v ? '4 4' : undefined}
              />
              <text x={left - 9} y={y(v) + 4} textAnchor="end">
                {tick(v)}
              </text>
            </g>
          ))}
          <rect
            x={x(index) - slot * 0.47}
            y={top - 4}
            width={slot * 0.94}
            height={h + 7}
            rx={4}
            fill="currentColor"
            opacity=".06"
          />
          {current >= 0 && (
            <line
              x1={x(current)}
              x2={x(current)}
              y1={top - 4}
              y2={top + h + 2}
              stroke="var(--dim)"
              strokeDasharray="3 4"
            />
          )}
          {fields.map((key, j) => {
            const points = data.flatMap((r, i) => (r[key] == null ? [] : [{ i, px: x(i), py: y(r[key]) }]));
            if (!points.length) return null;
            if (lines) {
              const d = points.map(({ px, py }, n) => (n ? 'L' : 'M') + px + ' ' + py).join(' ');
              const start = points[0],
                end = points[points.length - 1];
              return (
                <g key={key}>
                  {key === 'balance' && (
                    <path fill={`url(#${id})`} d={d + ` L${end.px} ${top + h} H${start.px} Z`} />
                  )}
                  <path
                    d={d}
                    stroke={colors[key]}
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                    strokeDasharray={key === 'projected' ? '6 7' : undefined}
                  />
                  {points
                    .filter((p) => p.i === index || p === end)
                    .map((p) => (
                      <circle
                        key={p.i}
                        cx={p.px}
                        cy={p.py}
                        r={p.i === index ? 5 : 4}
                        fill={colors[key]}
                        stroke="var(--surface)"
                        strokeWidth={2}
                      />
                    ))}
                </g>
              );
            }
            return (
              <g key={key}>
                {points.map(({ i, px, py }) => {
                  if (!data[i][key]) return null;
                  const height = Math.max(2, top + h - py);
                  return (
                    <rect
                      key={i}
                      x={px - bw / 2 + (j - (fields.length - 1) / 2) * (bw + Math.min(2, slot * 0.12))}
                      y={top + h - height}
                      width={bw}
                      height={height}
                      fill={colors[key]}
                      rx={Math.min(3, bw / 3, height / 3)}
                    />
                  );
                })}
              </g>
            );
          })}
          {data.map((r, i) => {
            const active = i === index,
              tag = active || i === current;
            if (
              !tag &&
              (i % stride !== 0 ||
                Math.abs(i - index) * slot < 31 ||
                (current >= 0 && Math.abs(i - current) * slot < 34))
            )
              return null;
            if (!active && tag && Math.abs(i - index) * slot < 33) return null;
            const pos = Math.min(x(i), width - 18);
            return (
              <g key={r.date}>
                {active && <rect x={pos - 17} width="34" height="21" y={top + h + 7} rx="6" fill="var(--soft)" />}
                <text textAnchor="middle" className={tag ? 'trend-today' : ''} x={pos} y={top + h + 22}>
                  {current === i ? 'Hoje' : r.day}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}
export function DailyChart({
  series,
  projection,
  setProjection,
  scope,
}: {
  series: Row[];
  projection: boolean;
  setProjection: (show: boolean) => void;
  scope: string;
}) {
  const now = today(),
    last = series[series.length - 1];
  const todayIndex = series.findIndex((r) => r.date === now);
  const [index, setIndex] = useState(todayIndex < 0 ? (last.date < now ? series.length - 1 : 0) : todayIndex);
  const [filter, setFilter] = useState<Filter>('both');
  const day = series[index],
    hasProjection = last.date > now;
  const showProjection = hasProjection && projection;
  const lineKeys: Key[] = showProjection ? ['balance', 'projected'] : ['balance'];
  const barKeys: Key[] = filter === 'both' ? ['income', 'expense'] : [filter];
  const chosen: Key[] = [...lineKeys, ...barKeys];
  return (
    <section className="panel daily-card">
      <header>
        <div>
          <h2>Saldo e movimentações</h2>
          <p>
            Valores em reais ·{' '}
            {new Date(day.date + 'T12:00:00Z').toLocaleDateString('pt-BR', {
              month: 'long',
              year: 'numeric',
              timeZone: 'UTC',
            })}
          </p>
        </div>
        {hasProjection && (
          <button
            type="button"
            className="trend-toggle"
            aria-pressed={projection}
            onClick={() => setProjection(!projection)}
          >
            <span>{projection && <Check size={15} />}</span>Mostrar projeção
          </button>
        )}
      </header>
      <div className="trend-readout">
        <div className="trend-day">
          <button aria-label="Dia anterior" disabled={!index} onClick={() => setIndex(index - 1)}>
            <ChevronLeft size={17} />
          </button>
          <b>{dateLabel(day.date)}</b>
          <button
            aria-label="Próximo dia"
            disabled={index === series.length - 1}
            onClick={() => setIndex(index + 1)}
          >
            <ChevronRight size={17} />
          </button>
        </div>
        {chosen.map((k) => (
          <div className="trend-value" key={k}>
            <Legend field={k} />
            <strong>{day[k] == null ? '—' : money(day[k])}</strong>
          </div>
        ))}
      </div>
      <div className="trend-section">
        <div className="trend-heading">
          <h3>Saldo das contas</h3>
          <div className="trend-legend">
            {lineKeys.map((k) => (
              <Legend key={k} field={k} />
            ))}
          </div>
        </div>
        <Plot data={series} index={index} choose={setIndex} fields={lineKeys} lines />
      </div>
      <div className="trend-section">
        <div className="trend-heading">
          <h3>Movimentações confirmadas</h3>
          <div className="trend-options" role="group" aria-label="Barras visíveis">
            {filters.map(([key, label]) => (
              <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {key === 'both' ? label : <Legend field={key} />}
              </button>
            ))}
          </div>
        </div>
        <Plot data={series} index={index} choose={setIndex} fields={barKeys} />
      </div>
      <p className="trend-help">
        Toque em um dia ou use as setas para ver os valores exatos. As escalas dos dois gráficos são independentes.
      </p>
      <details className="trend-notes">
        <summary>Como o saldo é calculado?</summary>
        <p>
          {scope === 'household'
            ? 'O saldo considera só as contas da casa. Despesas da casa pagas em contas pessoais entram nas barras sem reduzir o saldo compartilhado.'
            : 'O saldo considera contas pessoais, reembolsos e ajustes de conferência. As barras mostram apenas receitas e despesas confirmadas.'}{' '}
          A linha tracejada considera previsões vencidas e futuras, sem aumentar a média segura.
        </p>
      </details>
    </section>
  );
}
