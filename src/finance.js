import { activeRows } from "./domain.js";
export function finances(data, rows, month) {
  const waiting = data?.waitlist || [],
    ledger = new Map((data?.finance || []).map((f) => [f.appointment_id, f]));
  const goal = (data?.goals || []).find((g) => g.month === month + "-01") || {
    month: month + "-01",
    target: 15000,
    other_revenue: 0,
    version: 0,
  };
  const appointments = activeRows(rows)
    .filter((r) => r.day.startsWith(month))
    .sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time));
  const billable = appointments.filter(
    (r) => ledger.has(r.id) && !ledger.get(r.id).estimated,
  );
  const valueFor = (r) => {
    const f = ledger.get(r.id);
    return f && !f.estimated ? Number(f.price) : 0;
  };
  const excludedIds = new Set(
    waiting
      .filter((w) => w.deleted_at || w.status === "withdrawn")
      .map((w) => w.appointment_id)
      .filter(Boolean),
  );
  const sum = (items, value) =>
    items.reduce((total, item) => total + Math.round(value(item) * 100), 0) /
    100;
  const confirmed = sum(
    billable.filter((r) => !excludedIds.has(r.id)),
    valueFor,
  );
  const applied = sum(
    billable.filter((r) => !excludedIds.has(r.id)),
    (r) => Number(ledger.get(r.id).received || 0),
  );
  const balance =
    Math.max(0, Math.round(confirmed * 100) - Math.round(applied * 100)) / 100;
  const recorded = sum(appointments, (r) =>
    Number(ledger.get(r.id)?.received || 0),
  );
  const received = sum(
    [
      recorded,
      Number(goal.other_revenue),
      sum(
        waiting.filter(
          (w) =>
            !w.deleted_at &&
            w.status !== "withdrawn" &&
            w.status !== "confirmed" &&
            w.preferred_day?.startsWith(month),
        ),
        (w) => Number(w.signal_received || 0),
      ),
    ],
    (n) => n,
  );
  const completed = billable.filter(
    (r) => r.status === "done" && !excludedIds.has(r.id),
  );
  const completedPriced = completed.filter(
    (r) => ledger.has(r.id) && !ledger.get(r.id).estimated,
  );
  const unpriced = appointments.filter(
    (r) => !ledger.has(r.id) || ledger.get(r.id).estimated,
  );
  const activeWait = waiting.filter(
    (w) => !w.deleted_at && ["signal", "availability"].includes(w.status),
  );
  const monthlyWait = activeWait.filter((w) =>
    w.preferred_day
      ? w.preferred_day.startsWith(month)
      : w.created_at.slice(0, 7) === month,
  );
  const waitValue = (w) =>
    w.estimated ? Number(w.signal_received || 0) : Number(w.price);
  const potential = sum(monthlyWait, waitValue);
  const projected = sum([confirmed, Number(goal.other_revenue)], (n) => n);
  const percent = Math.min(
    100,
    Math.round((projected / Number(goal.target)) * 100),
  );
  return {
    waiting,
    ledger,
    goal,
    appointments,
    unpriced,
    valueFor,
    billable,
    confirmed,
    balance,
    recorded,
    received,
    completed,
    completedPriced,
    activeWait,
    monthlyWait,
    waitValue,
    potential,
    projected,
    percent,
  };
}
