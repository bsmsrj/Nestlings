import type { evaluateRingTiming } from '../core/rules';

export function Resonance({
  name,
  radius,
  timing,
  hit,
  total,
  waiting,
  touch,
  cancel,
}: {
  name: string;
  radius: number;
  timing: ReturnType<typeof evaluateRingTiming>;
  hit: number;
  total: number;
  waiting: boolean;
  touch: boolean;
  cancel: () => void;
}) {
  const moving = 64 + radius * 97;
  const target = 64 + timing.targetRadius * 97;
  const ready = !waiting && timing.quality !== 'Fail';
  const perfect = ready && timing.quality === 'Perfect';
  return (
    <div
      className={'resonance' + (ready ? ' release' : '')}
      data-grade={waiting ? 'Waiting' : timing.quality}
    >
      <button aria-label="Cancel catch" onClick={cancel}>
        ×
      </button>
      <div className="resonance-dial">
        <div className="resonance-heading">
          <span>{name}</span>
          <small>
            Ring {hit} / {total}
          </small>
        </div>
        <svg viewBox="-174 -174 348 348" fill="none" aria-hidden="true">
          <circle r="165" stroke="#fff8cd88" strokeWidth="1" strokeDasharray="1 9.8" />
          <circle r={target} stroke="#10253990" strokeWidth={194 * timing.effectiveGoodHalfWidth + 4} />
          <circle
            r={target}
            stroke="#70edb4"
            strokeOpacity=".72"
            strokeWidth={194 * timing.effectiveGoodHalfWidth}
          />
          <circle r={target} stroke="#c6ffdc" strokeWidth={194 * timing.effectivePerfectHalfWidth} />
          {Array.from({ length: 4 }, (_, i) => (
            <path
              key={i}
              transform={'rotate(' + i * 90 + ') translate(0 ' + (-target - 13) + ')'}
              d="M-5 -6 0 1 5 -6 0 -4Z"
              fill="#fff8d8"
            />
          ))}
          <circle r={moving} stroke="#40202677" strokeWidth="5.3" />
          <circle r={moving} stroke={ready ? 'white' : '#ffe096'} strokeWidth={perfect ? 4 : 2.6} />
          <path
            transform={'translate(0 ' + -moving + ')'}
            d="M0 -10 3 -3 9 0 3 3 0 10 -3 3 -9 0 -3 -3Z"
            fill="#fff7dc"
            stroke="#d9903e"
          />
        </svg>
        <div className="resonance-instruction">
          <b>{waiting ? 'Hold again' : ready ? 'Release!' : 'Hold'}</b>
          <small>
            {waiting
              ? touch
                ? 'Touch Catch for the next ring'
                : 'Press Space for the next ring'
              : perfect
                ? 'Perfect timing'
                : ready
                  ? 'The rings are aligned'
                  : 'Release when gold meets green'}
          </small>
        </div>
      </div>
    </div>
  );
}
