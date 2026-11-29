export const nf = new Intl.NumberFormat("pt-BR");
export const fmt = (n: number) => nf.format(n);

const two = (n: number) => String(n).padStart(2, "0");

/** A UTC timestamp shifted into the dashboard's timezone, read with UTC getters. */
export function local(ts: number, offset: number) {
  return new Date((ts + offset) * 1000);
}

export function bucketLabel(ts: number, offset: number, bucket: number) {
  const d = local(ts, offset);
  const day = `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}`;
  return bucket === 3600 ? `${day} ${two(d.getUTCHours())}h` : day;
}

export function timeLabel(ts: number, offset: number) {
  const d = local(ts, offset);
  return `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}`;
}

export const UF: Record<string, string> = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal",
  ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul",
  MG: "Minas Gerais", PA: "Pará", PB: "Paraíba", PR: "Paraná", PE: "Pernambuco", PI: "Piauí",
  RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RS: "Rio Grande do Sul", RO: "Rondônia", RR: "Roraima",
  SC: "Santa Catarina", SP: "São Paulo", SE: "Sergipe", TO: "Tocantins",
};

export const stateName = (code: string) => (UF[code] ? `${UF[code]} (${code})` : code);

/** GitHub contribution greens plus status colors, used across charts. */
export const COLORS = {
  green: "#39d353",
  greenDim: "#26a641",
  blue: "#58a6ff",
  red: "#f85149",
  amber: "#d29922",
  purple: "#bc8cff",
  muted: "#6e7681",
};

export const PALETTE = ["#39d353", "#58a6ff", "#bc8cff", "#d29922", "#f778ba", "#79c0ff", "#56d364", "#ffa657"];
