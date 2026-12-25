import { useState, useEffect, memo } from 'react';
import { ChevronUp, MapPin, Sun, Moon, Sunrise, Sunset, Check, X, Sparkles } from 'lucide-react';
import { fieldTrip, type Stop } from '../core/fieldTrip';
import type { SaveDataV2 } from '../core/saveStore';
import './townChart.css';

export interface MinimapProps {
  isExpanded: boolean;
  setIsExpanded: (v: boolean) => void;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  habitatName: string;
  isSneaking: boolean;
  wildPetPositions?: Array<{
    id: string;
    x: number;
    z: number;
    active: boolean;
    isFleeing: boolean;
    royal?: boolean;
  }>;
  companionPos?: { x: number; z: number } | null;
  bushPositions?: Array<{ id: string; x: number; z: number; harvested: boolean }>;
  timeOfDay?: 'day' | 'sunset' | 'night' | 'dawn';
  onToggleTimeOfDay?: () => void;
  save: SaveDataV2;
}

const sites: Stop[] = [
  { name: 'Café Luma', x: -2.5, z: -4.2 },
  { name: 'NestGym', x: 6, z: -4.8 },
  { name: 'Nests', x: 10.2, z: -0.1 },
  { name: 'Pond', x: 11.4, z: -9.9 },
  { name: 'Brick Lane', x: -9, z: 1.8 },
  { name: 'Meadow', x: 18.9, z: 14 },
];
const grove = [
  [-7.4, 6.7],
  [6.2, 3.5],
  [10.7, -1.3],
  [17.5, -15],
  [18, -2],
  [6.5, -14],
  [26, -4],
  [24, -15],
  [25, 12],
  [18, 24],
  [7.5, 24],
  [16.5, 4.2],
];
const labels: [string, number, number][] = [
  ['Brick Lane', -15, -0.3],
  ['Café Luma', -2.6, -17],
  ['NestGym', 6, -12.4],
  ['Pond', 15.6, -16.7],
  ['Nests', 10.3, 2.1],
  ['Meadow', 16, 21.8],
  ['Plaza', -0.2, 17.1],
];
const Terrain = memo(function Terrain({ full }: { full: boolean }) {
  return (
    <g strokeLinejoin="round">
      <rect x="-70" y="-70" width="140" height="140" fill="#507f64" />
      {Array.from({ length: 62 }, (_, i) => (
        <circle
          key={i}
          cx={33 * Math.sin(i * 2.4)}
          cy={33 * Math.cos(i * 2.4)}
          r="3.3"
          fill={i % 2 ? '#7aab74' : '#8ac287'}
        />
      ))}
      <rect x="-30" y="-30" width="60" height="60" fill="#deb78a" stroke="#f9deae" strokeWidth=".7" rx="3" />
      <path
        d="M-28 -20H29M-22 -24V26M-9 -24V26M0 26V-25M-29 4H24M-29 21H28"
        stroke="#f3d4a2"
        strokeWidth="2.8"
      />
      <path d="M-30 11.5H30" stroke="#a76954" strokeWidth="8.4" />
      <path d="M-30 11.5H30" stroke="#ebbc87" strokeWidth="7.5" />
      <path d="M2 -18H30V7H2ZM4 12.5H30V26.5H4Z" fill="#94bb65" stroke="#719c59" strokeWidth=".4" />
      <path
        d="M3 0Q9 5 14.4 1.65T20.2 7M20.4 12.5Q21 18 23 22"
        stroke="#e7d495"
        strokeWidth="1.9"
        fill="none"
      />
      <path
        d="M15 -11C16 -6 18 -4 17 0Q17 5 18.2 6"
        fill="none"
        stroke="#64b7be"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <circle cx="15.2" cy="-11" r="3.35" fill="#51a5b5" stroke="#bae8d4" strokeWidth=".56" />
      <rect x="14.5" y=".47" width="4.7" height="2.06" fill="#b0794a" stroke="#ffda99" strokeWidth=".34" />
      {grove.map(([x, z], i) => (
        <g key={i}>
          <circle cx={x} cy={z + 0.4} r="1.69" fill="#315e4d" opacity=".55" />
          <circle cx={x} cy={z} r="1.64" fill={i % 3 ? '#42845c' : '#ce786e'} />
          <circle cx={x - 0.29} cy={z - 0.4} r="1.2" fill={i % 3 ? '#76ab56' : '#f39989'} />
        </g>
      ))}
      <circle cx="0" cy="11.25" r="3.3" fill="#396879" stroke="#ffe5ac" strokeWidth=".46" />
      <path
        transform="translate(0 11.25)"
        d="M0 -3L.75 -.72 3 0 .75 .72 0 3 -.75 .72 -3 0 -.75 -.72Z"
        fill="#ffe9ad"
      />
      <path d="M2.1 -12V-4.6" stroke="#916043" strokeWidth="2.5" />
      <path d="M2.1 -12V-4.6" stroke="#f7d287" strokeWidth="1.98" strokeDasharray=".39 .24" />
      {[
        [-29, -15, 4.6, 18],
        [-19.2, -15, 7.4, 18],
        [-6.2, -15.2, 7.4, 9.4],
        [3.8, -10.8, 4.4, 4.6],
      ].map(([x, z, w, d], i) => (
        <g key={i} transform={`translate(${x},${z})`}>
          <rect y=".84" width={w} height={d} fill="#684333" />
          <rect
            width={w}
            height={d}
            fill={i === 3 ? '#256778' : '#a44f3b'}
            stroke="#764238"
            strokeWidth=".4"
          />
          <path
            d={`M0 0h${w}L${w / 2} ${w / 2}V${d - w / 2}L0 ${d}Z`}
            fill={i === 3 ? '#47a498' : '#de7e50'}
          />
          <path d={`M${w / 2} ${w / 2}V${d - w / 2}`} stroke="#f5af6b" strokeWidth=".45" />
        </g>
      ))}
      {[8.5, 12].map((x) => (
        <ellipse
          key={x}
          cx={x}
          cy="-1"
          rx=".94"
          ry="1.19"
          fill="#fff6cb"
          stroke="#884525"
          strokeWidth=".46"
        />
      ))}
      {full && (
        <g
          fill="#fff7db"
          stroke="#39332b"
          strokeWidth=".41"
          paintOrder="stroke"
          fontFamily="Nunito Variable"
          fontSize="1.53"
          fontWeight="950"
          textAnchor="middle"
        >
          {labels.map(([name, x, y]) => (
            <text key={name} x={x} y={y}>
              {name}
            </text>
          ))}
          <text x="25.7" y="-25.5" fontSize="2.3">
            N
          </text>
          <path d="M25.7 -25l1.4 4-1.4-.64-1.4.64Z" fill="#904133" stroke="#fff2c9" strokeWidth=".18" />
        </g>
      )}
    </g>
  );
});
function Chart({ data, full, pin }: { data: MinimapProps; full: boolean; pin: Stop | null }) {
  const { playerX: x, playerZ: z, playerYaw, companionPos: buddy, isSneaking } = data;
  const view = full ? '-31 -31 62 62' : `${x - 17} ${z - 16.5} 34 33`;
  return (
    <svg viewBox={view} preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="town-art">
      <Terrain full={full} />
      {data.bushPositions?.map(
        (b) =>
          !b.harvested && (
            <circle key={b.id} cx={b.x} cy={b.z} r=".61" fill="#2e8853" stroke="#edffb5" strokeWidth=".23" />
          ),
      )}
      {data.wildPetPositions?.map(
        (w) =>
          w.active && (
            <g key={w.id} transform={`translate(${w.x} ${w.z})`}>
              <circle
                r={full ? 0.84 : 1.06}
                fill={w.isFleeing ? '#f47256' : '#ffe465'}
                stroke="#674023"
                strokeWidth=".3"
              />
              {w.royal && (
                <path
                  d="M-1.3 -2.3l.8 .47.5-.98.5.98.8-.47-.45 1.18h-1.7Z"
                  fill="#ffe677"
                  stroke="#995522"
                  strokeWidth=".21"
                />
              )}
            </g>
          ),
      )}
      {buddy && (
        <circle cx={buddy.x} cy={buddy.z} r=".69" fill="#8bf2f4" stroke="#14556d" strokeWidth=".24" />
      )}
      {pin && (
        <g>
          <path
            d={`M${x} ${z}L${pin.x} ${pin.z}`}
            stroke="#224963"
            strokeWidth=".39"
            strokeDasharray=".9 .61"
          />
          <path
            transform={`translate(${pin.x} ${pin.z})`}
            d="M0 0C-2 -2 -2 -4 0 -4C2 -4 2 -2 0 0Z"
            fill="#db4755"
            stroke="#fff2c3"
            strokeWidth=".28"
          />
        </g>
      )}
      <g transform={`translate(${x} ${z}) rotate(${180 - (playerYaw * 180) / Math.PI})`}>
        <circle r="1.86" fill="#193448" opacity=".66" />
        <path
          d="M0 -2.2L1.54 1.57 0 .88 -1.54 1.57Z"
          fill={isSneaking ? '#70ffb0' : 'white'}
          stroke="#22333b"
          strokeWidth=".22"
        />
      </g>
    </svg>
  );
}

export function Minimap(data: MinimapProps) {
  const [pin, mark] = useState<Stop | null>(null);
  const { isExpanded, setIsExpanded, playerX: x, playerZ: z, habitatName, save, timeOfDay = 'sunset' } = data;
  const distance = pin ? Math.hypot(pin.x - x, pin.z - z) : 0;
  useEffect(() => {
    if (pin && distance < 1.65) mark(null);
  }, [pin, distance]);
  const Time = { sunset: Sunset, day: Sun, night: Moon, dawn: Sunrise }[timeOfDay];
  function take(stop: Stop) {
    mark(stop);
    setIsExpanded(false);
  }
  const pages = isExpanded ? fieldTrip(save) : [];
  const count = pages.filter((p) => p.earned).length;
  const next = pages.find((p) => !p.earned);
  return (
    <>
      <div className="radar pointer-events-auto">
        <button
          onClick={() => setIsExpanded(true)}
          aria-label="Expand world map"
          title="Map and field stamps (G)"
        >
          <div>
            <Chart data={data} full={false} pin={pin} />
            <b className="north">N</b>
          </div>
          <div>{habitatName.includes('City') ? 'Plaza' : habitatName}</div>
        </button>
        <button onClick={data.onToggleTimeOfDay} title="Change time of day">
          <Time size={16} />
          {timeOfDay}
        </button>
        {pin && (
          <button className="nav-pin" onClick={() => mark(null)} aria-label="Clear destination">
            <ChevronUp
              size={16}
              style={{ transform: 'rotate(' + Math.atan2(pin.x - x, z - pin.z) + 'rad)' }}
            />
            {pin.name} · {Math.round(distance)} m
          </button>
        )}
      </div>
      {isExpanded && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Expanded World Map"
          className="atlas-back"
          onClick={() => setIsExpanded(false)}
        >
          <div className="atlas-sheet" onClick={(e) => e.stopPropagation()}>
            <header>
              <h2>Town map</h2>
              <button autoFocus aria-label="Close map" onClick={() => setIsExpanded(false)}>
                <X />
              </button>
            </header>
            <div className="atlas-body">
              <div>
                <Chart data={data} full pin={pin} />
                <div className="chart-key">
                  <span>Wild</span>
                  <span>Berries</span>
                  <span>Companion</span>
                  <span>Nests</span>
                </div>
              </div>
              <aside>
                <h3>
                  Field stamps{' '}
                  <b>
                    {count} / {pages.length}
                  </b>
                </h3>
                <ul>
                  {pages.map((p, i) => (
                    <li key={p.label} className={p.earned ? 'earned' : ''}>
                      <i>{p.earned ? <Check size={14} /> : i + 1}</i>
                      {p.label}
                    </li>
                  ))}
                </ul>
                <section>
                  <h4>
                    <Sparkles size={16} />
                    {next?.label ?? 'Town collection complete'}
                  </h4>
                  <p>{next?.hint ?? 'All six stamps are yours. Look for a Royal crown when you explore.'}</p>
                  {next?.stop && (
                    <button onClick={() => take(next.stop!)}>
                      <MapPin size={16} />
                      Track {next.stop.name}
                    </button>
                  )}
                </section>
                <h4>Choose a destination</h4>
                <div className="landmarks">
                  {sites.map((p) => (
                    <button key={p.name} onClick={() => take(p)}>
                      {p.name}
                    </button>
                  ))}
                </div>
                <p>
                  Three species earn the Blossom charm. A Gym medal earns the Wing. Equip them in Dress up.
                </p>
              </aside>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
