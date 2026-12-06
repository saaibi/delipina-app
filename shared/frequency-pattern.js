export function cartSignature(items) {
  const quantities = new Map();
  for (const item of items || []) {
    const id = String(item.productId ?? item.product_id ?? "");
    const quantity = Number(item.quantity);
    if (!id || !Number.isFinite(quantity) || quantity <= 0) return "";
    quantities.set(id, (quantities.get(id) || 0) + Math.round(quantity * 1000));
  }
  return JSON.stringify([...quantities].sort(([a], [b]) => a.localeCompare(b)));
}
export function colombianDay(value) {
  if (value === null || value === undefined || value === "") return "";
  const date = new Date(value);
  return Number.isFinite(+date)
    ? date.toLocaleDateString("en-CA", { timeZone: "America/Bogota" })
    : "";
}
export function proposedNextDay(day, rule, today = colombianDay(new Date())) {
  if (
    rule.frequency === "days" &&
    (!Number.isInteger(Number(rule.intervalDays)) ||
      Number(rule.intervalDays) < 1 ||
      Number(rule.intervalDays) > 365)
  )
    return "";
  if (
    rule.frequency === "weekly" &&
    (!Array.isArray(rule.weekdays) ||
      rule.weekdays.some((d) => !Number.isInteger(d) || d < 1 || d > 7))
  )
    return "";
  const next = (base) => {
    const d = new Date(base + "T12:00:00Z");
    if (rule.frequency === "days")
      d.setUTCDate(d.getUTCDate() + Number(rule.intervalDays));
    else {
      if (!rule.weekdays?.length) return "";
      do {
        d.setUTCDate(d.getUTCDate() + 1);
      } while (!rule.weekdays.includes(d.getUTCDay() || 7));
    }
    return Number.isFinite(+d) ? d.toISOString().slice(0, 10) : "";
  };
  let result = next(day);
  for (let n = 0; result && result < today && n < 5000; n++)
    result = next(result);
  return result;
}
/** Conservative suggestion: four or more identical accepted orders, exact day gaps. */
export function detectFrequency(days, candidateDay) {
  const unique = [...new Set(days.filter((d) => d < candidateDay))].sort();
  if (unique.length < 4) return null;
  const recent = unique.slice(-4),
    ordinal = (d) => +new Date(d + "T12:00:00Z") / 86400000;
  const interval = ordinal(recent[3]) - ordinal(recent[2]);
  if (
    !Number.isInteger(interval) ||
    interval < 1 ||
    interval > 365 ||
    ordinal(candidateDay) - ordinal(recent[3]) !== interval
  )
    return null;
  if (
    recent.slice(1).some((d, i) => ordinal(d) - ordinal(recent[i]) !== interval)
  )
    return null;
  let evidence = 4;
  for (
    let i = unique.length - 5;
    i >= 0 && ordinal(unique[i + 1]) - ordinal(unique[i]) === interval;
    i--
  )
    evidence++;
  const weekday = new Date(candidateDay + "T12:00:00Z").getUTCDay() || 7;
  return {
    frequency: interval === 7 ? "weekly" : "days",
    intervalDays: interval,
    weekdays: interval === 7 ? [weekday] : [],
    evidenceCount: evidence,
    intervalDaysObserved: interval,
    firstDay: unique[unique.length - evidence],
    lastDay: recent[3],
  };
}
