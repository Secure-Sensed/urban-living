// All user-facing dates are DD/MM/YYYY; ISO (YYYY-MM-DD) is used only for
// wire format (Postgres date columns, JSON payloads).

export function formatDateDDMMYYYY(isoDate: string | Date): string {
  const d = typeof isoDate === "string" ? new Date(isoDate) : isoDate;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function parseDDMMYYYY(display: string): string {
  const [dd, mm, yyyy] = display.split("/");
  if (!dd || !mm || !yyyy) throw new Error(`invalid DD/MM/YYYY date: ${display}`);
  return `${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
}

export function daysBetween(fromIso: string, toIso: string): number {
  const ms = new Date(toIso).getTime() - new Date(fromIso).getTime();
  return Math.round(ms / (24 * 60 * 60 * 1000));
}
