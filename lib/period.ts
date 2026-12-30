export function todayInIndia() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts();
  return ["year", "month", "day"]
    .map((name) => parts.find(({ type }) => type === name)?.value)
    .join("-");
}

export function validMonth(value: string | undefined) {
  return value && /^20\d{2}-(0[1-9]|1[0-2])$/.test(value)
    ? value
    : todayInIndia().slice(0, 7);
}

export function validDate(value: string) {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
    ? date
    : null;
}

export const periodKinds = {
  monthly: "Monthly",
  quarterly: "Quarterly",
  halfYearly: "Half-yearly",
  yearly: "Yearly",
};
export type PeriodKind = keyof typeof periodKinds;
export const fiscalQuarters = ["Apr–Jun", "Jul–Sep", "Oct–Dec", "Jan–Mar"];
export const fiscalHalves = ["Apr–Sep", "Oct–Mar"];

export function fiscalYearOf(month: string) {
  const [year, number] = month.split("-").map(Number);
  return number >= 4 ? year : year - 1;
}

export function fiscalYearLabel(year: number) {
  return `FY ${year}–${String(year + 1).slice(-2)}`;
}

export function fiscalMonth(year: number, offset: number) {
  return new Date(Date.UTC(year, 3 + offset, 1)).toISOString().slice(0, 7);
}

export function reportingPeriod(
  anchor: string | undefined,
  value: string | undefined,
) {
  const kind =
    typeof value === "string" && Object.hasOwn(periodKinds, value)
      ? (value as PeriodKind)
      : "monthly";
  const month =
    typeof anchor === "string" &&
    kind !== "monthly" &&
    /^(?:1999-(?:0[4-9]|1[0-2])|2100-0[1-3])$/.test(anchor)
      ? anchor
      : validMonth(anchor);
  const fiscalYear = fiscalYearOf(month);
  const offset = (Number(month.slice(5)) + 8) % 12;
  const size = { monthly: 1, quarterly: 3, halfYearly: 6, yearly: 12 }[kind];
  const segment = Math.floor(offset / size);
  const startMonth = fiscalMonth(fiscalYear, segment * size);
  const start = new Date(startMonth + "-01T00:00:00Z");
  const end = new Date(
    fiscalMonth(fiscalYear, (segment + 1) * size) + "-01T00:00:00Z",
  );
  const yearLabel = fiscalYearLabel(fiscalYear);
  const label =
    kind === "monthly"
      ? new Intl.DateTimeFormat("en-IN", {
          month: "long",
          year: "numeric",
          timeZone: "UTC",
        }).format(start)
      : kind === "yearly"
        ? yearLabel
        : kind === "quarterly"
          ? `Q${segment + 1} (${fiscalQuarters[segment]}) · ${yearLabel}`
          : `H${segment + 1} (${fiscalHalves[segment]}) · ${yearLabel}`;
  return { kind, fiscalYear, segment, startMonth, start, end, label };
}
