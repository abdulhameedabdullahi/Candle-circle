export type CircleRow = {
  id: string;
  name: string;
  /** 1-based round shown to the user. */
  round: number;
  total: number;
};

export type CircleListProps = {
  rows: readonly CircleRow[];
  onStart: () => void;
  onOpen: (id: string) => void;
};

export const EMPTY_LIST_TEXT = 'No circles yet. Light your first candle.';

export function CircleList({ rows, onStart, onOpen }: CircleListProps) {
  return (
    <div>
      {rows.length === 0 ? (
        <p>{EMPTY_LIST_TEXT}</p>
      ) : (
        <ul className="member-list">
          {rows.map((row) => (
            <li key={row.id} className="member-row">
              <span>{row.name}</span>
              <span className="muted">{`Round ${row.round} of ${row.total}`}</span>
              <button type="button" className="secondary" onClick={() => onOpen(row.id)}>
                Open
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={onStart}>
        Start a circle
      </button>
    </div>
  );
}
