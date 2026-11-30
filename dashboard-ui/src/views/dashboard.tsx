import { LogOut } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { BarChart, BarChartPlot, BarChartTooltip } from "@/components/charts/bar-chart";
import { DonutChart, DonutChartCenter, DonutChartLegend, DonutChartPlot } from "@/components/charts/donut-chart";
import { LineChart, LineChartLegend, LineChartPlot, LineChartTooltip } from "@/components/charts/line-chart";
import { Sparkline } from "@/components/charts/sparkline";
import { AnimatedBadge } from "@/components/motion/animated-badge";
import { Button } from "@/components/motion/button/base";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/motion/card";
import { Loader } from "@/components/motion/loader";
import { NumberTicker } from "@/components/motion/number-ticker";
import { Table, type TableColumn } from "@/components/motion/table";
import { GithubUser } from "@/views/github-user";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import {
  type FailureRow,
  getStats,
  logout,
  type RangeKey,
  type RecentRow,
  type Stats,
  type TopRow,
  Unauthorized,
} from "@/lib/api";
import { bucketLabel, COLORS, dayLabel, fmt, PALETTE, stateName, timeLabel, todayInBrasilia } from "@/lib/format";
import { type DateRange, DateRangePickerDropdown } from "@/components/motion/date-range-picker";
import { Logo } from "@/views/logo";
import { MonthlyRequests } from "@/views/monthly-requests";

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
  // Specific calendar days (Brasília, midnight to midnight) override the range.
  const [days, setDays] = useState<DateRange | null>(null);
  // Only fetch once the range is complete (an end day is picked).
  const picked = days?.to ? days : null;
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string>();
  const [updatedAt, setUpdatedAt] = useState<Date>();

  const load = useCallback(async () => {
    try {
      const data = await getStats(range, picked);
      setStats(data);
      setError(undefined);
      setUpdatedAt(new Date());
    } catch (e) {
      if (e instanceof Unauthorized) onLoggedOut();
      else setError(e instanceof Error ? e.message : String(e));
    }
  }, [range, picked?.from, picked?.to, onLoggedOut]);

  useEffect(() => {
    load();
    const id = window.setInterval(load, 60_000);
    return () => window.clearInterval(id);
  }, [load]);

  function changeRange(value: string) {
    if (!value) return;
    setDays(null);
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
      <header className="sticky top-0 z-20 border-border border-b bg-background">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <h1 className="flex items-center gap-2.5 font-semibold text-base">
            <Logo />
            gitcalendar
          </h1>
          <div className="flex flex-wrap items-center gap-3">
            <DaysPicker value={days} onChange={setDays} />
            <Tabs value={picked ? "" : range} onValueChange={changeRange} variant="segment">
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
            <span>
              {picked ? (
                <>
                  Mostrando{" "}
                  <strong className="font-medium text-foreground">
                    {picked.to && picked.to !== picked.from
                      ? `${dayLabel(picked.from)} a ${dayLabel(picked.to)}`
                      : dayLabel(picked.from)}
                  </strong>
                  , das 00:00 às 24:00 (horário de Brasília) ·{" "}
                </>
              ) : null}
              Atualizado às {updatedAt.toLocaleTimeString("pt-BR")} · atualiza a cada 60 s
            </span>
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
        <Kpi title="Requests" value={totals.requests} hint="Número total de requests" spark={timeline.requests} color={COLORS.green} />
        <Kpi
          title="Visitantes únicos"
          value={totals.visitors}
          hint="IPs distintos, anonimizados"
          spark={timeline.visitors}
          color={COLORS.blue}
        />
        <Kpi title="Perfis do GitHub" value={totals.usernames} hint="Usernames distintos" />
        <Kpi
          title="Erros"
          value={totals.errors}
          hint={totals.requests ? `${((totals.errors / totals.requests) * 100).toFixed(1)}% das requests` : undefined}
          spark={timeline.errors}
          color={COLORS.red}
          invert
        />
        <Kpi title="Tempo médio" value={totals.avg_ms} suffix=" ms" hint={`P95: ${fmt(totals.p95_ms)} ms`} />
      </section>

      <Panel title="Requests ao longo do tempo">
        {stats.series.length ? (
          <LineChart
            series={[
              { id: "requests", name: "Requests", color: COLORS.green, values: timeline.requests },
              { id: "visitors", name: "Visitantes", color: COLORS.blue, values: timeline.visitors },
              { id: "errors", name: "Erros", color: COLORS.red, values: timeline.errors },
            ].filter((s) => s.values.some((v) => v > 0))}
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

      <Panel title="Requests por dia" description="Passe o mouse sobre um dia para ver os detalhes">
        <MonthlyRequests daily={stats.daily} today={stats.today} retentionDays={stats.retention_days} />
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
          <Bars
            rows={stats.usernames}
            label={(k) => (k ? `@${k}` : "—")}
            renderLabel={(c) => (c.startsWith("@") ? <GithubUser login={c.slice(1)} /> : c)}
            labelWidth={190}
            color={COLORS.purple}
          />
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

      <Panel title="Motivos dos erros" description="Por que as requests com erro falharam, no período selecionado">
        <Bars rows={stats.error_reasons} labelWidth={220} color={COLORS.red} />
      </Panel>

      <Panel
        title="Requests com erro"
        description={`Todas as ${fmt(stats.failures.length)} do período selecionado, com o motivo${
          stats.failures.length >= 1000 ? " (mostrando as 1000 mais recentes)" : ""
        }`}
      >
        <FailureTable rows={stats.failures} offset={offset} />
      </Panel>

      <Panel title="Últimas 100 requests" description="Do período selecionado">
        <RecentTable rows={stats.recent} offset={offset} />
      </Panel>
    </>
  );
}

/* ------------------------------------------------------------------------ */

function buildTimeline(stats: Stats) {
  const { bucket, tz_offset: off, since, until } = stats;
  const byTs = new Map(stats.series.map((r) => [r[0], r]));
  const labels: string[] = [];
  const requests: number[] = [];
  const visitors: number[] = [];
  const errors: number[] = [];
  for (let t = Math.floor((since + off) / bucket) * bucket - off; t < until; t += bucket) {
    const row = byTs.get(t);
    labels.push(bucketLabel(t, off, bucket, stats.range === "custom" && stats.from === stats.to));
    requests.push(row?.[1] ?? 0);
    visitors.push(row?.[2] ?? 0);
    errors.push(row?.[3] ?? 0);
  }
  return { labels, requests, visitors, errors };
}

const PICKER_LABELS = {
  label: "Escolher dias",
  placeholder: "Escolher dias",
  triggerLabel: "{label}: {summary}",
  selectEnd: "Escolha o fim",
  startDate: "Início",
  endDate: "Fim",
  selectDate: "Escolha a data",
  chooseMonth: "Escolher mês",
  chooseYear: "Escolher ano",
  previousMonth: "Mês anterior",
  nextMonth: "Próximo mês",
  previousYear: "Ano anterior",
  nextYear: "Próximo ano",
  previousYears: "Anos anteriores",
  nextYears: "Próximos anos",
  monthChoices: "Escolha um mês de {year}",
  yearChoices: "Escolha um ano entre {start} e {end}",
  help: "Use as setas para navegar pelas datas. Enter ou espaço seleciona.",
  daySelected: "{count} dia selecionado",
  daysSelected: "{count} dias selecionados",
  chooseStartDate: "Escolha o dia inicial",
  chooseEndDate: "Escolha o dia final (ou clique no mesmo dia)",
  clear: "Limpar",
  clearLabel: "Limpar datas",
  startSelected: "Início {date}. Escolha o dia final.",
  rangeUnavailable: "Esse intervalo tem datas indisponíveis. Escolha outro fim.",
  rangeSelected: "{from} a {to} selecionado.",
  cleared: "Datas limpas.",
  presetSelected: "{name} selecionado.",
};

/** Pick one day (click it twice) or a span of days, in Brasília time. */
function DaysPicker({ value, onChange }: { value: DateRange | null; onChange: (v: DateRange | null) => void }) {
  const today = todayInBrasilia();
  return (
    <DateRangePickerDropdown
      value={value}
      onValueChange={onChange}
      max={today}
      locale="pt-BR"
      closeOnSelect
      placeholder="Escolher dias"
      labels={PICKER_LABELS}
      triggerClassName="h-9"
    />
  );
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
    <Card size="compact" className="flex h-full min-w-0 flex-col">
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
      {/* Grows to fill the card, so every hint sits on the card's bottom edge. */}
      <CardContent className="flex min-h-10 flex-1 flex-col justify-end gap-1">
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
  renderLabel,
}: {
  rows: TopRow[];
  label?: (key: TopRow[0]) => string;
  labelWidth?: number;
  color?: string;
  renderLabel?: (category: string) => ReactNode;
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
      <BarChartPlot labelWidth={labelWidth} renderLabel={renderLabel} />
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

/** "iPhone (iOS 27.2)" for iPhones with a known version; otherwise just the platform. */
function osLabel(platform: string | null, version: string | null) {
  if (platform === "iPhone" && version) return `iPhone (${version})`;
  return platform ?? "—";
}

type RecentItem = { id: string; row: RecentRow };

let measureCtx: CanvasRenderingContext2D | null = null;
/** Rendered width in px of `text` at the table's 14px body font. */
function textWidth(text: string) {
  if (!measureCtx) {
    measureCtx = document.createElement("canvas").getContext("2d");
    if (measureCtx) measureCtx.font = `14px ${getComputedStyle(document.body).fontFamily}`;
  }
  return measureCtx ? measureCtx.measureText(text).width : text.length * 8;
}

/** Column width that fits the header and the longest value without cutting it ("…"). */
function fitWidth(header: string, values: string[], extra = 0) {
  const longest = Math.max(textWidth(header) + 24, ...values.map((v) => textWidth(v) + extra));
  return `${Math.ceil(longest + 32 + 4)}px`; // px-4 on both sides + a little slack
}

function placeLabel(row: RecentRow) {
  const [, , , , , , , , , , country, region, city] = row;
  return place(country, region, city);
}

function place(country: string | null, region: string | null, city: string | null) {
  if (country !== "BR") return "Outro";
  return city ? `${city} (${region ?? "?"})` : region ? stateName(region) : "Brasil";
}

function RecentTable({ rows, offset }: { rows: RecentRow[]; offset: number }) {
  const data = useMemo<RecentItem[]>(() => rows.map((row, i) => ({ id: `${row[0]}-${i}`, row })), [rows]);
  const columns = useMemo<TableColumn<RecentItem>[]>(() => {
    const user = (r: RecentRow) => (r[3] ? `@${r[3]}` : "—");
    const size = (r: RecentRow) => `${r[4]}×${r[5]}`;
    const client = (r: RecentRow) => r[7] ?? "—";
    const os = (r: RecentRow) => osLabel(r[8], r[9]);
    const theme = (r: RecentRow) => `${r[14]}/${r[15]}/${r[16]}`;
    const reason = (r: RecentRow) => (r[17] ? (r[18] ? `${r[17]}: ${r[18]}` : r[17]) : "—");
    const fit = (header: string, get: (r: RecentRow) => string, extra = 0) => fitWidth(header, rows.map(get), extra);
    return [
      {
        key: "when",
        header: "Quando",
        width: fitWidth("Quando", rows.map((r) => timeLabel(r[0], offset))),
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
        width: fitWidth("ms", rows.map((r) => fmt(r[2]))),
        align: "right",
        sortable: true,
        sortValue: (r) => r.row[2],
        cell: (r) => <span className="tabular-nums">{fmt(r.row[2])}</span>,
      },
      {
        key: "user",
        header: "Usuário",
        width: fit("Usuário", user, 28), // avatar + gap
        cell: (r) => (r.row[3] ? <GithubUser login={r.row[3]} /> : "—"),
      },
      { key: "size", header: "Celular", width: fit("Celular", size), cell: (r) => size(r.row) },
      { key: "client", header: "Cliente", width: fit("Cliente", client), cell: (r) => client(r.row) },
      { key: "os", header: "Sistema", width: fit("Sistema", os), cell: (r) => os(r.row) },
      {
        key: "place",
        header: "Local",
        width: fit("Local", placeLabel),
        cell: (r) =>
          r.row[10] !== "BR" ? <span className="text-muted-foreground">Outro</span> : placeLabel(r.row),
      },
      { key: "theme", header: "Tema", width: fit("Tema", theme), cell: (r) => theme(r.row) },
      {
        key: "error",
        header: "Erro",
        width: fit("Erro", reason),
        cell: (r) => (r.row[17] ? <span className="text-destructive">{reason(r.row)}</span> : "—"),
      },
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
    ];
  }, [rows, offset]);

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

type FailureItem = { id: string; row: FailureRow };

function FailureTable({ rows, offset }: { rows: FailureRow[]; offset: number }) {
  const data = useMemo<FailureItem[]>(() => rows.map((row, i) => ({ id: `${row[0]}-${i}`, row })), [rows]);
  const columns = useMemo<TableColumn<FailureItem>[]>(() => {
    const reason = (r: FailureRow) => r[4] ?? `HTTP ${r[1]}`;
    const detail = (r: FailureRow) => r[5] ?? "—";
    const user = (r: FailureRow) => (r[3] ? `@${r[3]}` : "—");
    const client = (r: FailureRow) => r[6] ?? "—";
    const os = (r: FailureRow) => osLabel(r[7], r[8]);
    const where = (r: FailureRow) => place(r[9], r[10], r[11]);
    const fit = (header: string, get: (r: FailureRow) => string, extra = 0) => fitWidth(header, rows.map(get), extra);
    return [
      {
        key: "when",
        header: "Quando",
        width: fitWidth("Quando", rows.map((r) => timeLabel(r[0], offset))),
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
          <AnimatedBadge size="sm" status="danger">
            {r.row[1]}
          </AnimatedBadge>
        ),
      },
      {
        key: "reason",
        header: "Motivo",
        width: fit("Motivo", reason),
        sortable: true,
        sortValue: (r) => reason(r.row),
        cell: (r) => <span className="text-destructive">{reason(r.row)}</span>,
      },
      { key: "detail", header: "Detalhe", width: fit("Detalhe", detail), cell: (r) => detail(r.row) },
      {
        key: "user",
        header: "Usuário",
        width: fit("Usuário", user, 28),
        cell: (r) => (r.row[3] ? <GithubUser login={r.row[3]} /> : "—"),
      },
      { key: "client", header: "Cliente", width: fit("Cliente", client), cell: (r) => client(r.row) },
      { key: "os", header: "Sistema", width: fit("Sistema", os), cell: (r) => os(r.row) },
      { key: "place", header: "Local", width: fit("Local", where), cell: (r) => where(r.row) },
    ];
  }, [rows, offset]);

  if (!rows.length) return <Empty />;
  return (
    <Table
      data={data}
      columns={columns}
      getRowId={(r) => r.id}
      resizable
      height={Math.min(440, 52 + rows.length * 44)}
      rowHeight={44}
      className="rounded-xl"
    />
  );
}
