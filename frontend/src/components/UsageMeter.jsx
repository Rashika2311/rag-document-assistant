// Shows how much of today's free allowance is left.
export default function UsageMeter({ used, limit, noun }) {
  if (used == null || !limit) return null;
  const left = Math.max(limit - used, 0);
  const low = left <= Math.ceil(limit * 0.2);
  return (
    <div className={"meter" + (low ? " low" : "")} title="Limits reset every day">
      <span className="meter-text"><strong>{left}</strong> of {limit} {noun} left today</span>
      <span className="meter-bar"><span style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} /></span>
    </div>
  );
}
