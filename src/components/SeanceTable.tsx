import type { Circle, RoundSummary } from '../domain/circle';
import { formatKobo } from '../domain/money';
import { seanceLayout } from '../domain-ui/seanceLayout';
import { Candle } from './Candle';

const SIZE = 400;

export interface SeanceTableProps {
  circle: Circle;
  summary: RoundSummary;
}

/** Picture only. All facts and actions live in the member list. */
export function SeanceTable({ circle, summary }: SeanceTableProps) {
  const n = circle.members.length;
  const points = seanceLayout(n, SIZE);
  const scale = Math.max(0.3, Math.min(1.2, (SIZE / Math.max(n, 1)) / 40));
  const statusById = new Map(summary.members.map((m) => [m.memberId, m.status] as const));
  const recipientIndex = circle.members.findIndex((m) => m.id === summary.recipient.id);
  const halo = recipientIndex >= 0 ? points[recipientIndex] : undefined;

  const labelRadius = SIZE * 0.46;
  const fontSize = Math.max(9, Math.min(13, Math.round(130 / n)));
  const maxChars = Math.max(3, Math.min(9, Math.round(72 / n)));

  return (
    <svg
      className="seance-table"
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      overflow="visible"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id="table-gradient" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--flame)" stopOpacity="0.08" />
          <stop offset="100%" stopColor="var(--surface)" stopOpacity="1" />
        </radialGradient>
        <filter id="flame-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="4" result="blur" />
          <feComposite in="SourceGraphic" in2="blur" operator="over" />
        </filter>
      </defs>

      <circle
        className="table-disc"
        cx={SIZE / 2}
        cy={SIZE / 2}
        r={SIZE * 0.3}
        fill="url(#table-gradient)"
      />
      {halo ? (
        <>
          <circle className="table-halo--outer" cx={halo.x} cy={halo.y} r={36 * scale + 10} />
          <circle className="table-halo" cx={halo.x} cy={halo.y} r={32 * scale + 6} />
        </>
      ) : null}
      <text className="table-pot" x={SIZE / 2} y={SIZE / 2} fontSize={28} dominantBaseline="middle">
        {formatKobo(summary.collectedKobo)}
      </text>

      {circle.members.map((m, i) => {
        const p = points[i];
        if (!p) return null;
        return (
          <Candle
            key={m.id}
            x={p.x}
            y={p.y}
            scale={scale}
            status={statusById.get(m.id) ?? 'unpaid'}
          />
        );
      })}

      {circle.members.map((m, i) => {
        const angle = -Math.PI / 2 + (2 * Math.PI * i) / n;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const lx = SIZE / 2 + labelRadius * cos;
        const ly = SIZE / 2 + labelRadius * sin;
        const textAnchor = cos > 0.3 ? 'start' : cos < -0.3 ? 'end' : 'middle';
        const dominantBaseline = sin > 0.3 ? 'hanging' : sin < -0.3 ? 'auto' : 'middle';
        const isRecipient = m.id === summary.recipient.id;
        const display = m.name.length > maxChars ? m.name.slice(0, maxChars - 1) + '…' : m.name;
        return (
          <text
            key={`label-${m.id}`}
            className={`candle-label${isRecipient ? ' candle-label--recipient' : ''}`}
            x={lx}
            y={ly}
            textAnchor={textAnchor}
            dominantBaseline={dominantBaseline}
            fontSize={fontSize}
          >
            {display}
          </text>
        );
      })}
    </svg>
  );
}
