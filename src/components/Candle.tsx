import type { MemberRoundStatus } from '../domain/circle';

export interface CandleProps {
  x: number;
  y: number;
  /** Scale of the candle, from the layout size and member count. */
  scale: number;
  status: MemberRoundStatus;
}

/** One candle. Shape differs by state, so it is clear without colour or motion. */
export function Candle({ x, y, scale, status }: CandleProps) {
  const bodyHeight = status === 'paid' ? 40 : status === 'part' ? 28 : 34;
  const bodyTop = -bodyHeight / 2;
  const bodyBottom = bodyHeight / 2;
  return (
    <g className={`candle candle--${status}`} transform={`translate(${x} ${y}) scale(${scale})`}>
      <rect className="candle__wax" x={-7} y={bodyTop} width={14} height={bodyHeight} rx={2} />
      <line className="candle__wick" x1={0} y1={bodyTop} x2={0} y2={bodyTop - 5} />
      {status === 'unpaid' ? null : (
        <ellipse
          className="candle__flame"
          cx={0}
          cy={bodyTop - 5 - (status === 'paid' ? 7 : 4)}
          rx={status === 'paid' ? 5 : 3.5}
          ry={status === 'paid' ? 8 : 5.5}
        />
      )}
      <rect x={-9} y={bodyBottom} width={18} height={3} rx={1} className="candle__wax" />
    </g>
  );
}
