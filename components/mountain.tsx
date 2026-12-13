'use client';
import { useState, useEffect } from 'react';
import { Pause, Play, Sparkles } from 'lucide-react';
function Hiker({ gold = false }: { gold?: boolean }) {
  return (
    <g className="hiker-idle">
      <ellipse cy="2" rx="27" ry="6" fill="#244435" opacity=".15" />
      <g className="hiker-body">
        <rect x="-31" y="-65" width="28" height="43" rx="12" fill="#758451" stroke="#42563c" strokeWidth="3" />
        <rect x="-36" y="-70" width="34" height="14" rx="7" fill="#98a777" />
        <path d="M-12-29 L-15-7 M10-29 L14-7" stroke="#364c37" strokeWidth="13" strokeLinecap="round" />
        <path d="M-16-6h-9 M14-6h9" stroke="#454637" strokeWidth="12" strokeLinecap="round" />
        <rect x="-21" y="-67" width="42" height="41" rx="14" fill={gold ? '#c79942' : '#3e6b50'} />
        <path d="M-13-64v31 M12-64v31" stroke="#b8bc84" strokeWidth="5" />
        <path d="M-12-40h24" stroke="#354d36" strokeWidth="4" />
        <g className="hiker-wave">
          <path
            d="M18-58Q35-54 36-78"
            fill="none"
            stroke={gold ? '#c79942' : '#3e6b50'}
            strokeWidth="12"
            strokeLinecap="round"
          />
          <circle cx="36" cy="-81" r="7" fill="#deb079" />
          <path d="M32-84l-3-7 M36-85v-9 M40-84l4-7" stroke="#deb079" strokeWidth="4" strokeLinecap="round" />
        </g>
        <path d="M-19-57l-8 24" stroke={gold ? '#c79942' : '#3e6b50'} strokeWidth="12" strokeLinecap="round" />
        <circle cx="-27" cy="-31" r="6" fill="#deb079" />
        <g className="hiker-head">
          <circle cx="-23" cy="-83" r="6" fill="#deb079" />
          <circle cx="23" cy="-83" r="6" fill="#deb079" />
          <rect x="-24" y="-112" width="48" height="48" rx="21" fill="#e7bb84" />
          <path d="M-24-88q-9-33 18-29q17-13 32 7q9 12-2 24l-5-16q-15 9-33-1z" fill="#484332" />
          <circle cx="-16" cy="-112" r="9" fill="#484332" />
          <circle cx="0" cy="-119" r="10" fill="#484332" />
          <g className="hiker-eyes">
            <circle cx="-9" cy="-87" r="2.8" fill="#293b30" />
            <circle cx="10" cy="-87" r="2.8" fill="#293b30" />
          </g>
          {gold && (
            <g fill="none" stroke="#344a37" strokeWidth="2.5">
              <rect x="-19" y="-94" width="17" height="13" rx="5" />
              <rect x="3" y="-94" width="17" height="13" rx="5" />
              <path d="M-2-89h5" />
            </g>
          )}
          <path d="M-10-76q10 14 21-1" fill="#fff8e7" stroke="#805d3e" strokeWidth="2" strokeLinecap="round" />
          <ellipse cx="2" cy="-81" rx="4" ry="3" fill="#d79e68" />
        </g>
      </g>
    </g>
  );
}
export default function MountainScene({
  progress = 0,
  projected = 0,
  labels = [],
}: {
  progress?: number;
  projected?: number;
  labels?: string[];
}) {
  const [paused, setPaused] = useState(false),
    [party, setParty] = useState(false);
  useEffect(() => {
    setPaused(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);
  useEffect(() => {
    if (!party) return;
    const t = setTimeout(() => setParty(false), 2200);
    return () => clearTimeout(t);
  }, [party]);
  const position = (v: number) => {
    const points = [
        [210, 437],
        [365, 378],
        [495, 313],
        [591, 238],
        [667, 160],
      ],
      n = Math.min(4, Math.max(0, v * 4)),
      i = Math.min(3, Math.floor(n)),
      f = n - i;
    return [
      points[i][0] + (points[i + 1][0] - points[i][0]) * f,
      points[i][1] + (points[i + 1][1] - points[i][1]) * f,
    ];
  };
  const pos = position(progress),
    ghost = position(projected);
  return (
    <section
      className={'mountain-feature ' + (paused ? 'mountain-paused ' : '') + (party ? 'mountain-party' : '')}
    >
      <div className="mountain-scene">
        <svg
          viewBox="0 0 850 530"
          role="img"
          aria-label="Trilha da meta. A posição dos montanhistas representa a reserva confirmada."
        >
          <defs>
            <linearGradient id="mountain-sky" x2="0" y2="1">
              <stop stopColor="#edf0df" />
              <stop offset="1" stopColor="#dbe5ce" />
            </linearGradient>
            <linearGradient id="mountain-front" x2=".3" y2="1">
              <stop stopColor="#93a570" />
              <stop offset="1" stopColor="#3c6550" />
            </linearGradient>
          </defs>
          <rect width="850" height="530" fill="url(#mountain-sky)" />
          <circle cx="710" cy="75" r="38" fill="#f9f0cc" />
          <g fill="#fffdf1" opacity=".8" className="mountain-cloud">
            <path d="M50 100q10-20 27-12q4-32 32-24q20 0 22 24q25-9 35 12z" />
            <path d="M350 67q10-19 25-12q13-28 34-11q13 0 19 23z" />
          </g>
          <g fill="#aebd96">
            <path d="M0 295L130 133l100 130L353 127l181 188 131-115 185 105v225H0z" />
          </g>
          <path d="M0 377L236 211l129 120L660 115l190 214v201H0z" fill="#91a783" />
          <path d="M140 530L366 309l126-28L667 148l183 222v160z" fill="url(#mountain-front)" />
          <path d="M667 148l-26 81 53-22 61 116 95 47z" fill="#6b855b" />
          <path d="M0 415q155-76 290 23q207-96 300-39q131-43 260 36v95H0z" fill="#52745a" />
          <path
            d="M140 530Q145 470 210 437T365 378T495 313T591 238T667 160"
            stroke="#ede6c9"
            strokeWidth="13"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M365 378Q445 357 495 313T591 238T667 160"
            stroke="#7a8861"
            strokeWidth="2"
            strokeDasharray="3 12"
            fill="none"
          />
          <g stroke="#62664a" strokeWidth="4">
            <path d="M667 148V98" />
          </g>
          <path className="mountain-flag" d="M669 98q15-11 35 0v24q-20-11-35 0z" fill="#c8a350" />
          <g fill="#355941">
            {[35, 75, 795, 825].map((x, i) => (
              <g key={x} transform={`translate(${x} ${415 + (i % 2) * 40})`}>
                <path d="M0-95l-24 44h13l-25 42h25v25h22V-9h25L11-51h13z" />
              </g>
            ))}
          </g>
          {projected > progress && (
            <g opacity=".38" transform={`translate(${ghost[0]} ${ghost[1]}) scale(.8)`}>
              <Hiker />
            </g>
          )}
          <g className="mountain-travel" style={{ transform: `translate(${pos[0]}px, ${pos[1]}px)` }}>
            {labels.slice(0, 5).map((label, i) => (
              <g
                key={label + i}
                transform={`translate(${(i - (Math.min(5, labels.length) - 1) / 2) * 50} ${(i % 2) * 5}) scale(${labels.length > 3 ? 0.6 : 0.8})`}
              >
                <Hiker gold={i % 2 === 1} />
              </g>
            ))}
            {party && (
              <g className="mountain-confetti">
                {Array.from({ length: 14 }, (_, i) => (
                  <rect
                    key={i}
                    x={Math.cos(i * 2.4) * 75}
                    y={-130 + Math.sin(i * 2.4) * 40}
                    width="5"
                    height="10"
                    rx="2"
                    transform={`rotate(${i * 25})`}
                    fill={i % 2 ? '#d5b14d' : '#f4edd2'}
                  />
                ))}
              </g>
            )}
          </g>
          <path d="M0 507q85-23 151 23H0 M710 530q70-38 140-23v23" fill="#2d5140" />
        </svg>
      </div>
      <div className="mountain-actions">
        <p aria-live="polite">
          {party
            ? 'Mais um passo juntos!'
            : progress >= 1
              ? 'Cume conquistado!'
              : projected > progress
                ? 'A silhueta mostra a projeção.'
                : 'Posição da reserva atual'}
        </p>
        <div className="mountain-buttons">
          <button
            aria-label={paused ? 'Animar' : 'Pausar'}
            title={paused ? 'Animar' : 'Pausar'}
            onClick={() => setPaused((v) => !v)}
          >
            {paused ? <Play size={17} /> : <Pause size={17} />}
          </button>
          <button aria-label="Comemorar" title="Comemorar" onClick={() => setParty(true)}>
            <Sparkles size={17} />
          </button>
        </div>
      </div>
    </section>
  );
}
