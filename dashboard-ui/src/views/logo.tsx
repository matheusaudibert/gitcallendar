/** Four contribution-graph squares, the gitcalendar mark. */
export function Logo() {
  return (
    <span aria-hidden className="grid grid-cols-4 gap-[3px]">
      {["#0e4429", "#006d32", "#26a641", "#39d353"].map((c) => (
        <i key={c} className="block size-2 rounded-[2px]" style={{ background: c }} />
      ))}
    </span>
  );
}
