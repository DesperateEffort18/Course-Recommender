/** Taken and planned courses out of the number a program needs. */
export function Progress({ taken, filled, need }: { taken: number; filled: number; need: number }) {
  const share = (n: number) => `${need ? (100 * n) / need : 0}%`;
  return (
    <div className="progress">
      <div className="bar" aria-hidden="true">
        <span className="taken" style={{ width: share(taken) }} />
        <span className="planned" style={{ width: share(filled - taken) }} />
      </div>
      <p>{taken} taken, {filled - taken} planned, {need - filled} to choose</p>
    </div>
  );
}
