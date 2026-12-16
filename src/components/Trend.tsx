// Fixed percentage shown beside a headline figure. Set by hand, not calculated.
export default function Trend({ value }: { value?: number }) {
  if (value == null) return null;
  return <em className={`trend${value < 0 ? ' down' : ''}`}>{value < 0 ? '↓' : '↑'} {Math.abs(value)}%</em>;
}
