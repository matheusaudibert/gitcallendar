import { LogOut } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { BarChart, BarChartPlot, BarChartTooltip } from "@/components/charts/bar-chart";
import { DonutChart, DonutChartCenter, DonutChartLegend, DonutChartPlot } from "@/components/charts/donut-chart";
import {
  HeatCalendar,
  HeatCalendarGrid,
  HeatCalendarLegend,
  HeatCalendarTooltip,
} from "@/components/charts/heat-calendar";
import { LineChart, LineChartLegend, LineChartPlot, LineChartTooltip } from "@/components/charts/line-chart";
import { Sparkline } from "@/components/charts/sparkline";
import { AnimatedBadge } from "@/components/motion/animated-badge";
import { Button } from "@/components/motion/button/base";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/motion/card";
import { Loader } from "@/components/motion/loader";
import { NumberTicker } from "@/components/motion/number-ticker";
import { Table, type TableColumn } from "@/components/motion/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { getStats, logout, type RangeKey, type RecentRow, type Stats, type TopRow, Unauthorized } from "@/lib/api";
import { bucketLabel, COLORS, fmt, PALETTE, stateName, timeLabel } from "@/lib/format";
import { Logo } from "@/views/logo";

const RANGES: { value: RangeKey; label: string; seconds: number }[] = [
  { value: "24h", label: "24h", seconds: 86400 },
  { value: "7d", label: "7 dias", seconds: 7 * 86400 },
  { value: "30d", label: "30 dias", seconds: 30 * 86400 },
  { value: "90d", label: "90 dias", seconds: 90 * 86400 },
];

function readRange(): RangeKey {
  try {
    const v = localStorage.getItem("gc-range");
    if (RANGES.some((r) => r.value === v)) return v as RangeKey;
  } catch {}
  return "24h";
}

export function DashboardView({ onLoggedOut }: { onLoggedOut: () => void }) {
  const [range, setRange] = useState<RangeKey>(readRange);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string>();
  const [updatedAt, setUpdatedAt] = useState<Date>();

  const load = useCallback(async () => {
    try {
      const data = await getStats(range);
      setStats(data);
      setError(undefined);
      setUpdatedAt(new Date());
    } catch (e) {
      if (e instanceof Unauthorized) onLoggedOut();
      else setError(e instanceof Error ? e.message : String(e));
    }
  }, [range, onLoggedOut]);

  useEffect(() => {
    load();
    const id = window.setInterval(load, 60_000);
    return () => window.clearInterval(id);
  }, [load]);

  function changeRange(value: string) {
    setRange(value as RangeKey);
    try {
      localStorage.setItem("gc-range", value);
    } catch {}
  }

  async function signOut() {
    await logout();
    onLoggedOut();
  }

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-20 border-border border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <h1 className="flex items-center gap-2.5 font-semibold text-base">
            <Logo />
            gitcalendar · consumo
          </h1>
          <div className="flex flex-wrap items-center gap-3">
            <Tabs value={range} onValueChange={changeRange} variant="segment">
              <TabsList>
                {RANGES.map((r) => (
                  <TabsTrigger key={r.value} value={r.value}>
                    {r.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <Button variant="ghost" size="sm" onClick={signOut}>
              <LogOut className="h-4 w-4" />
              Sair
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 sm:px-6">
        <div className="flex min-h-5 items-center gap-2 text-muted-foreground text-xs">
          {error ? (
            <AnimatedBadge status="danger" size="sm">
              Falha ao carregar: {error}
            </AnimatedBadge>
          ) : updatedAt ? (
            <span>Atualizado às {updatedAt.toLocaleTimeString("pt-BR")} · atualiza a cada 60 s</span>
          ) : null}
        </div>

        {stats ? <Content stats={stats} /> : <Loading />}
      </main>
    </div>
  );
}

function Loading() {
  return (
    <div className="grid min-h-[60vh] place-items-center">
      <Loader variant="dot-matrix" size={40} label="Carregando dados" />
    </div>
  );
}

function Content({ stats }: { stats: Stats }) {
  const { totals, tz_offset: offset } = stats;
  const timeline = useMemo(() => buildTimeline(stats), [stats]);

  return (
    <>
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi title="Requests" value={totals.requests} spark={timeline.requests} color={COLORS.green} />
        <Kpi
          title="Visitantes únicos"
          value={totals.visitors}
          hint="IPs distintos, anonimizados"
          spark={timeline.visitors}
          color={COLORS.blue}
        />
        <Kpi title="Perfis do GitHub" value={totals.usernames} hint="usernames distintos" />
        <Kpi
          title="Erros"
          value={totals.errors}
          hint={totals.requests ? `${((totals.errors / totals.requests) * 100).toFixed(1)}% das requests` : undefined}
          spark={timeline.errors}
          color={COLORS.red}
          invert
        />
        <Kpi title="Tempo médio" value={totals.avg_ms} suffix=" ms" hint={`p95: ${fmt(totals.p95_ms)} ms`} />
      </section>

      <Panel title="Requests ao longo do tempo">
        {stats.series.length ? (
          <LineChart
            series={[
              { id: "requests", name: "Requests", color: COLORS.green, values: timeline.requests },
              { id: "visitors", name: "Visitantes", color: COLORS.blue, values: timeline.visitors },
              { id: "errors", name: "Erros", color: COLORS.red, values: timeline.errors },
            ]}
            categories={timeline.labels}
            variant="area"
            label="Requests ao longo do tempo"
            formatValue={fmt}
          >
            <LineChartPlot height={260} />
            <LineChartTooltip />
            <LineChartLegend />
          </LineChart>
        ) : (
          <Empty />
        )}
      </Panel>

      <Panel title="Atividade diária" description={`Requests por dia nas últimas ${stats.daily_weeks} semanas`}>
        <ActivityCalendar stats={stats} />
      </Panel>

      <section className="grid gap-4 lg:grid-cols-2">
        <Panel title="Brasil × Outro" description="Fora do Brasil ou sem localização conta como Outro">
          <Donut
            rows={stats.countries}
            name={(k) => (k === "BR" ? "Brasil" : "Outro")}
            color={(k) => (k === "BR" ? COLORS.green : COLORS.muted)}
            totalLabel="requests"
          />
        </Panel>
        <Panel title="Cliente" description="Quem chamou a API">
          <Donut rows={stats.clients} totalLabel="requests" />
        </Panel>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Panel title="Estados">
          <Bars rows={stats.states} label={(k) => stateName(String(k))} labelWidth={170} />
        </Panel>
        <Panel title="Cidades">
          <Bars rows={stats.cities} labelWidth={190} />
        </Panel>
        <Panel title="Celulares" description="Família estimada pela resolução pedida">
          <Bars rows={stats.devices} labelWidth={230} color={COLORS.blue} />
        </Panel>
        <Panel title="Sistema">
          <Bars rows={stats.os_versions} labelWidth={150} color={COLORS.blue} />
        </Panel>
        <Panel title="Usuários do GitHub mais pedidos">
          <Bars rows={stats.usernames} label={(k) => (k ? `@${k}` : "—")} labelWidth={150} color={COLORS.purple} />
        </Panel>
        <Panel title="Status HTTP">
          <Bars rows={stats.statuses} label={(k) => String(k)} labelWidth={60} color={COLORS.amber} />
        </Panel>
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Panel title="Fundo">
          <Donut rows={stats.backgrounds} totalLabel="requests" compact />
        </Panel>
        <Panel title="Cor">
          <Donut rows={stats.colors} totalLabel="requests" compact />
        </Panel>
        <Panel title="Formato">
          <Donut rows={stats.shapes} totalLabel="requests" compact />
        </Panel>
        <Panel title="Idioma">
          <Donut rows={stats.languages} totalLabel="requests" compact />
        </Panel>
      </section>

      <Panel title="Últimas 100 requests">
        <RecentTable rows={stats.recent} offset={offset} />
      </Panel>
    </>
  );
}

/* ------------------------------------------------------------------------ */

function buildTimeline(stats: Stats) {
  const span = RANGES.find((r) => r.value === stats.range)?.seconds ?? 86400;
  const { bucket, tz_offset: off, generated_at: now } = stats;
  const byTs = new Map(stats.series.map((r) => [r[0], r]));
  const labels: string[] = [];
  const requests: number[] = [];
  const visitors: number[] = [];
  const errors: number[] = [];
  for (let t = Math.floor((now - span + off) / bucket) * bucket - off; t <= now; t += bucket) {
    const row = byTs.get(t);
    labels.push(bucketLabel(t, off, bucket));
    requests.push(row?.[1] ?? 0);
    visitors.push(row?.[2] ?? 0);
    errors.push(row?.[3] ?? 0);
  }
  return { labels, requests, visitors, errors };
}

function Panel({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle as="h2">{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent className="min-w-0">{children}</CardContent>
    </Card>
  );
}

function Empty() {
  return <p className="py-6 text-center text-muted-foreground text-sm italic">Sem dados no período</p>;
}

function Kpi({
  title,
  value,
  hint,
  suffix,
  spark,
  color,
  invert,
}: {
  title: string;
  value: number;
  hint?: string;
  suffix?: string;
  spark?: number[];
  color?: string;
  invert?: boolean;
}) {
  return (
    <Card size="compact" className="min-w-0">
      <CardHeader>
        <CardDescription className="text-xs uppercase tracking-wider">{title}</CardDescription>
        <CardTitle as="div" className="font-semibold text-3xl tabular-nums">
          <NumberTicker value={value} suffix={suffix} format={fmt} startOnView={false} />
        </CardTitle>
        {spark ? (
          <CardAction>
            <span className="sr-only">tendência</span>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex min-h-10 flex-col justify-end gap-1">
        {spark && spark.some((v) => v > 0) ? (
          <Sparkline
            data={spark}
            label={`${title} no período`}
            variant="area"
            color={color}
            height={32}
            showDelta
            invertDelta={invert}
            formatValue={fmt}
          />
        ) : null}
        {hint ? <span className="text-muted-foreground text-xs">{hint}</span> : null}
      </CardContent>
    </Card>
  );
}

function Bars({
  rows,
  label = (k) => (k === null || k === undefined ? "Desconhecido" : String(k)),
  labelWidth = 140,
  color = COLORS.green,
}: {
  rows: TopRow[];
  label?: (key: TopRow[0]) => string;
  labelWidth?: number;
  color?: string;
}) {
  if (!rows.length) return <Empty />;
  // Category labels must be unique for the chart; suffix any repeats.
  const seen = new Map<string, number>();
  const categories = rows.map((r) => {
    const base = label(r[0]);
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n > 1 ? `${base} (${n})` : base;
  });
  return (
    <BarChart
      series={[
        { id: "requests", name: "Requests", color, values: rows.map((r) => r[1]) },
        { id: "visitors", name: "Visitantes", color: `color-mix(in srgb, ${color} 45%, transparent)`, values: rows.map((r) => r[2]) },
      ]}
      categories={categories}
      orientation="horizontal"
      label="Ranking"
      formatValue={fmt}
    >
      <BarChartPlot labelWidth={labelWidth} />
      <BarChartTooltip />
    </BarChart>
  );
}

function Donut({
  rows,
  name = (k) => (k === null || k === undefined ? "Desconhecido" : String(k)),
  color,
  totalLabel,
  compact,
}: {
  rows: TopRow[];
  name?: (key: TopRow[0]) => string;
  color?: (key: TopRow[0], index: number) => string;
  totalLabel: string;
  compact?: boolean;
}) {
  if (!rows.length) return <Empty />;
  const segments = rows.map((r, i) => ({
    id: `${i}-${String(r[0])}`,
    name: name(r[0]),
    color: color ? color(r[0], i) : PALETTE[i % PALETTE.length],
    value: r[1],
  }));
  return (
    <DonutChart segments={segments} label={totalLabel} formatValue={fmt}>
      <div className={compact ? "grid gap-4" : "grid items-center gap-6 sm:grid-cols-[minmax(0,14rem)_1fr]"}>
        <DonutChartPlot className={compact ? "mx-auto w-full max-w-44" : undefined}>
          <DonutChartCenter totalLabel={totalLabel} />
        </DonutChartPlot>
        <DonutChartLegend />
      </div>
    </DonutChart>
  );
}

function ActivityCalendar({ stats }: { stats: Stats }) {
  const { values, maxCount, endDate } = useMemo(() => {
    const [y, m, d] = stats.today.split("-").map(Number);
    const end = new Date(Date.UTC(y, m - 1, d));
    const weeks = stats.daily_weeks;
    const monday = new Date(end);
    monday.setUTCDate(end.getUTCDate() - ((end.getUTCDay() + 6) % 7));
    const start = new Date(monday);
    start.setUTCDate(monday.getUTCDate() - (weeks - 1) * 7);
    const counts = new Map(stats.daily);
    const max = Math.max(1, ...stats.daily.map((r) => r[1]));
    const grid = Array.from({ length: weeks }, (_, w) =>
      Array.from({ length: 7 }, (_, day) => {
        const date = new Date(start);
        date.setUTCDate(start.getUTCDate() + w * 7 + day);
        return (counts.get(date.toISOString().slice(0, 10)) ?? 0) / max;
      }),
    );
    return { values: grid, maxCount: max, endDate: end };
  }, [stats.daily, stats.today, stats.daily_weeks]);

  return (
    <div className="overflow-x-auto">
      <HeatCalendar
        unit="requests"
        weeks={stats.daily_weeks}
        maxCount={maxCount}
        values={values}
        endDate={endDate}
        color={COLORS.green}
        labels={{ less: "Menos", more: "Mais" }}
      >
        <HeatCalendarGrid>
          <HeatCalendarTooltip />
        </HeatCalendarGrid>
        <HeatCalendarLegend />
      </HeatCalendar>
    </div>
  );
}

type RecentItem = { id: string; row: RecentRow };

function RecentTable({ rows, offset }: { rows: RecentRow[]; offset: number }) {
  const data = useMemo<RecentItem[]>(() => rows.map((row, i) => ({ id: `${row[0]}-${i}`, row })), [rows]);
  const columns = useMemo<TableColumn<RecentItem>[]>(
    () => [
      {
        key: "when",
        header: "Quando",
        width: "140px",
        sortable: true,
        sortValue: (r) => r.row[0],
        cell: (r) => <span className="tabular-nums">{timeLabel(r.row[0], offset)}</span>,
      },
      {
        key: "status",
        header: "Status",
        width: "96px",
        sortable: true,
        sortValue: (r) => r.row[1],
        cell: (r) => (
          <AnimatedBadge size="sm" status={r.row[1] >= 400 ? "danger" : "success"}>
            {r.row[1]}
          </AnimatedBadge>
        ),
      },
      {
        key: "ms",
        header: "ms",
        width: "72px",
        align: "right",
        sortable: true,
        sortValue: (r) => r.row[2],
        cell: (r) => <span className="tabular-nums">{fmt(r.row[2])}</span>,
      },
      { key: "user", header: "Usuário", width: "150px", cell: (r) => r.row[3] ?? "—" },
      {
        key: "size",
        header: "Celular",
        width: "130px",
        cell: (r) => `${r.row[4]}×${r.row[5]}${r.row[6] ? "" : " (padrão)"}`,
      },
      { key: "client", header: "Cliente", width: "160px", cell: (r) => r.row[7] ?? "—" },
      {
        key: "os",
        header: "Sistema",
        width: "130px",
        cell: (r) => [r.row[8], r.row[9]].filter(Boolean).join(" · ") || "—",
      },
      {
        key: "place",
        header: "Local",
        width: "190px",
        cell: (r) => {
          const [, , , , , , , , , , country, region, city] = r.row;
          if (country !== "BR") return <span className="text-muted-foreground">Outro</span>;
          return city ? `${city} · ${region ?? "?"}` : region ? stateName(region) : "Brasil";
        },
      },
      { key: "theme", header: "Tema", width: "170px", cell: (r) => `${r.row[14]}/${r.row[15]}/${r.row[16]}` },
      {
        key: "via",
        header: "Via",
        width: "100px",
        cell: (r) => (
          <AnimatedBadge size="sm" status={r.row[13] === "vercel" ? "info" : "neutral"} showIcon={false}>
            {r.row[13]}
          </AnimatedBadge>
        ),
      },
    ],
    [offset],
  );

  if (!rows.length) return <Empty />;
  return (
    <Table
      data={data}
      columns={columns}
      getRowId={(r) => r.id}
      resizable
      height={440}
      rowHeight={44}
      className="rounded-xl"
    />
  );
}
