import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { COLORS, fmt } from "@/lib/format";

/** [local date YYYY-MM-DD, requests, successes, errors, unique visitors] */
export type DailyRow = [string, number, number, number, number];

const MONTHS = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

const two = (n: number) => String(n).padStart(2, "0");

/** "2026-11" shifted by whole months. */
function shiftMonth(month: string, by: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}`;
}

/**
 * Requests per day of one month: one bar per day (1 to 28–31), paged by month.
 * Hovering (or tapping) a day shows its date, requests, successes and errors.
 */
export function MonthlyRequests({
  daily,
  today,
  retentionDays,
}: {
  daily: DailyRow[];
  /** Today in Brasília, YYYY-MM-DD. */
  today: string;
  retentionDays: number;
}) {
  const current = today.slice(0, 7);
  const oldest = useMemo(() => {
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - retentionDays);
    return d.toISOString().slice(0, 7);
  }, [today, retentionDays]);
  const [month, setMonth] = useState(current);
  const [active, setActive] = useState<number | null>(null);

  const byDay = useMemo(() => new Map(daily.map((r) => [r[0], r])), [daily]);
  const [year, monthIndex] = month.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, monthIndex, 0)).getUTCDate();
  const days = Array.from({ length: daysInMonth }, (_, i) => {
    const date = `${month}-${two(i + 1)}`;
    const row = byDay.get(date);
    return {
      day: i + 1,
      date,
      requests: row?.[1] ?? 0,
      ok: row?.[2] ?? 0,
      errors: row?.[3] ?? 0,
      visitors: row?.[4] ?? 0,
      future: date > today,
    };
  });
  const max = Math.max(1, ...days.map((d) => d.requests));
  const total = days.reduce((sum, d) => sum + d.requests, 0);
  const shown = active !== null ? days[active - 1] : null;

  const go = (by: number) => {
    setActive(null);
    setMonth((m) => shiftMonth(m, by));
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center border border-border bg-card">
          <button
            type="button"
            aria-label="Mês anterior"
            onClick={() => go(-1)}
            disabled={month <= oldest}
            className="grid h-9 w-9 place-items-center text-muted-foreground hover:text-foreground disabled:opacity-30"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-36 text-center font-medium text-sm">
            {MONTHS[monthIndex - 1].replace(/^./, (c) => c.toUpperCase())} de {year}
          </span>
          <button
            type="button"
            aria-label="Próximo mês"
            onClick={() => go(1)}
            disabled={month >= current}
            className="grid h-9 w-9 place-items-center text-muted-foreground hover:text-foreground disabled:opacity-30"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <span className="text-muted-foreground text-sm">
          <strong className="font-semibold text-foreground tabular-nums">{fmt(total)}</strong> requests no mês
        </span>
      </div>

      <div className="relative" onPointerLeave={() => setActive(null)}>
        {shown ? (
          <div
            className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 whitespace-nowrap border border-border bg-card px-3 py-2 text-xs shadow-xl"
            style={{ left: `clamp(80px, ${((shown.day - 0.5) / daysInMonth) * 100}%, calc(100% - 80px))` }}
          >
            <div className="mb-1 font-medium text-foreground">
              {two(shown.day)}/{two(monthIndex)}/{year}
            </div>
            <Line color="var(--foreground)" label="Requests" value={shown.requests} />
            <Line color={COLORS.green} label="Sucessos" value={shown.ok} />
            <Line color={COLORS.red} label="Erros" value={shown.errors} />
            <Line color={COLORS.blue} label="Visitantes" value={shown.visitors} />
          </div>
        ) : null}

        <div className="flex h-44 items-end gap-[3px]">
          {days.map((d) => {
            const height = d.requests ? Math.max(3, (d.requests / max) * 100) : 0;
            const errorShare = d.requests ? (d.errors / d.requests) * 100 : 0;
            return (
              <button
                key={d.date}
                type="button"
                aria-label={`${d.day}: ${d.requests} requests, ${d.ok} sucessos, ${d.errors} erros, ${d.visitors} visitantes`}
                disabled={d.future}
                onPointerEnter={() => setActive(d.day)}
                onFocus={() => setActive(d.day)}
                onClick={() => setActive(d.day)}
                className="group flex h-full min-w-0 flex-1 flex-col justify-end bg-muted/40 outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:bg-transparent"
              >
                <span
                  className="flex w-full flex-col transition-opacity duration-150"
                  style={{
                    height: `${height}%`,
                    opacity: active !== null && active !== d.day ? 0.45 : 1,
                    background: COLORS.green,
                  }}
                >
                  {errorShare > 0 ? (
                    <span className="block w-full" style={{ height: `${errorShare}%`, background: COLORS.red }} />
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
        <div className="mt-1.5 flex gap-[3px]">
          {days.map((d) => (
            <span
              key={d.date}
              className={`min-w-0 flex-1 text-center text-[10px] tabular-nums ${
                active === d.day ? "text-foreground" : "text-muted-foreground"
              } ${d.day % 2 === 0 ? "max-sm:invisible" : ""}`}
            >
              {d.day}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function Line({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <div className="flex items-center gap-2 text-muted-foreground">
      <span className="size-2 shrink-0" style={{ background: color }} />
      <span className="flex-1">{label}</span>
      <span className="font-medium text-foreground tabular-nums">{fmt(value)}</span>
    </div>
  );
}
