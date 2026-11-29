export const FOOTER_TEXT = 'Candle Circle keeps the record. It does not hold or move money.';

/** Shown on every screen. The only place this line appears. */
export function Footer() {
  return (
    <footer>
      <p>{FOOTER_TEXT}</p>
    </footer>
  );
}
