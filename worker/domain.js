import { isDate, isTime, minutes, duplicateKey, move } from "../src/domain.js";
export function check(ok, message = "Dados inválidos.", status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
const date = (d) =>
  typeof d === "string" && isDate(d) && d >= "1900-01-01" && d < "9999";
const time = (t) => typeof t === "string" && isTime(t);
const string = (v, n) =>
  typeof v === "string" && v.length <= n && !v.includes("\0");
const norm = (s) =>
  s.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
function uuid(v) {
  check(
    typeof v === "string" &&
      /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v),
  );
}
function money(v, max = 10000) {
  check(
    ["string", "number"].includes(typeof v) &&
      /^\d+(\.\d{1,2})?$/.test(String(v)) &&
      Number(v) <= max,
  );
  return Number(v);
}
function period(d, g = 0) {
  check(
    Number.isInteger(d) &&
      d >= 0 &&
      d <= 720 &&
      Number.isInteger(g) &&
      g >= 0 &&
      g <= 180,
  );
}
const active = (r) =>
  r && !r.deleted_at && r.status !== "cancelled" && r.name.trim();
const stamp = (r) => Date.parse(r.day + "T" + r.time + "Z") / 60000;
const now = () => new Date().toISOString();
export function apply(data, op, p, role) {
  const changes = [];
  const save = (kind, value) => {
    data[kind].set(value.id, value);
    changes.push({ kind, value });
  };
  const all = (k) => [...data[k].values()];
  const business = () => ({
    finance: all("finance"),
    goals: all("goals"),
    waitlist: all("waitlist"),
  });
  const occupied = new Map();
  const keys = new Set();
  if (p.import_mode === true)
    for (const row of data.rows.values())
      if (!row.deleted_at) keys.add(duplicateKey(row));
  for (const r of all("rows"))
    if (active(r)) {
      if (!occupied.has(r.day)) occupied.set(r.day, new Map());
      occupied.get(r.day).set(r.id, r);
    }
  function reason(s, d = 0, g = 0, future = true) {
    check(date(s.day) && time(s.time));
    const start = stamp(s),
      end = start + Math.max(d, 1) + g;
    if (future && start <= Date.now() / 60000 - 180) return "Horário passado";
    for (const day of [move(s.day, -1), s.day, move(s.day, 1)]) {
      const midnight = stamp({ day, time: "00:00" });
      if (end > midnight && start < midnight + 1440)
        for (const r of data.rules.values()) {
          if (day < r.first_day || day > r.last_day) continue;
          if (r.kind === "closed") return "Agenda fechada";
          if (
            start <= midnight + minutes(r.end_time) &&
            end > midnight + minutes(r.start_time)
          )
            return "Horário bloqueado";
        }
      for (const a of occupied.get(day)?.values() || []) {
        if (
          a.id !== s.id &&
          start < stamp(a) + Math.max(a.duration || d, 1) + g &&
          end > stamp(a)
        )
          return "Horário ocupado";
      }
    }
    return null;
  }
  function write({ id, patch, base }, bulk = false, duration = 0) {
    uuid(id);
    check(
      patch &&
        base &&
        Object.keys(patch).length &&
        Object.keys(patch).every((k) =>
          ["day", "time", "name", "status", "deleted_at"].includes(k),
        ),
    );
    const old = data.rows.get(id);
    const conflict = (message) => ({ id, state: "conflict", message });
    if (bulk)
      check(
        !old &&
          Object.keys(base).length === 0 &&
          patch.name?.trim() &&
          !patch.status &&
          !patch.deleted_at,
      );
    if (old) {
      if (
        base.id !== id ||
        old.deleted_at !== base.deleted_at ||
        (old.deleted_at && !("deleted_at" in patch)) ||
        ("deleted_at" in patch && old.version !== base.version) ||
        Object.keys(patch).some(
          (k) =>
            k !== "deleted_at" && old[k] !== base[k] && old[k] !== patch[k],
        )
      )
        return conflict("Registro alterado em outro dispositivo.");
      if (
        old.deleted_at &&
        Date.parse(old.deleted_at) < Date.now() - 30 * 86400000
      )
        return conflict("Prazo da lixeira encerrado.");
    } else if (base.id) return conflict("Registro removido.");
    const r = {
      id,
      status: "pending",
      name: "",
      deleted_at: null,
      duration,
      ...old,
      ...patch,
      version: (old?.version || 0) + 1,
    };
    check(
      date(r.day) &&
        time(r.time) &&
        string(r.name, 500) &&
        ["pending", "done", "cancelled"].includes(r.status),
    );
    if (r.deleted_at !== null) {
      check(typeof r.deleted_at === "string");
      r.deleted_at = now();
    }
    r.completed_at = r.status === "done" ? old?.completed_at || now() : null;
    if (bulk && keys.has(duplicateKey(r))) return { id, state: "duplicate" };
    if (
      !r.deleted_at &&
      r.status !== "cancelled" &&
      (!active(old) || old.day !== r.day || old.time !== r.time)
    ) {
      const err = reason(r, r.duration, 0, false);
      if (err) return conflict(err);
    }
    if (old) occupied.get(old.day)?.delete(id);
    if (active(r)) {
      if (!occupied.has(r.day)) occupied.set(r.day, new Map());
      occupied.get(r.day).set(id, r);
    }
    if (bulk) keys.add(duplicateKey(r));
    save("rows", r);
    save("history", {
      id: crypto.randomUUID(),
      appointment_id: id,
      previous: old || null,
      changed_at: now(),
    });
    return { id, state: "saved" };
  }
  function run() {
    if (op === "snapshot")
      return {
        role,
        rows: all("rows").filter(
          (r) =>
            !r.deleted_at ||
            Date.parse(r.deleted_at) >= Date.now() - 30 * 86400000,
        ),
        rules: all("rules"),
      };
    if (op === "business.snapshot") return business();
    if (op === "availability") {
      period(p.duration, p.gap);
      check(Array.isArray(p.slots) && p.slots.length <= 2000);
      return p.slots.map(({ day, time }) => ({
        day,
        time,
        reason: reason({ day, time }, p.duration, p.gap),
      }));
    }
    if (op === "rule") {
      check(role === "admin", "Sem permissão.", 403);
      const { id, kind, first_day, last_day, start_time, end_time } = p.rule;
      uuid(id);
      if (p.remove === true) {
        changes.push({ remove: id });
        return true;
      }
      check(
        date(first_day) &&
          date(last_day) &&
          first_day <= last_day &&
          !data.rules.has(id),
      );
      check(
        kind === "closed"
          ? start_time === null && end_time === null
          : kind === "blocked" &&
              time(start_time) &&
              time(end_time) &&
              start_time <= end_time,
      );
      save("rules", { id, kind, first_day, last_day, start_time, end_time });
      return true;
    }
    if (op === "write") {
      uuid(p.request_id);
      check(
        Array.isArray(p.entries) &&
          p.entries.length > 0 &&
          p.entries.length <= (p.import_mode === true ? 2000 : 1) &&
          new Set(p.entries.map((e) => e.id)).size === p.entries.length,
      );
      return p.entries.map((e) => write(e, p.import_mode === true));
    }
    function version(x) {
      check(
        (x?.version || 0) === p.version,
        "Registro alterado. Atualize.",
        409,
      );
      return p.version + 1;
    }
    if (op === "business.goal") {
      const id = p.month;
      check(date(id) && id.endsWith("-01"));
      const target = money(p.target, 1e7);
      check(target > 0);
      save("goals", {
        id,
        month: id,
        target,
        // Retain legacy metadata without requiring or applying it to revenue.
        ...(data.goals.get(id)?.ticket != null
          ? { ticket: data.goals.get(id).ticket }
          : {}),
        other_revenue: money(p.other_revenue, 1e7),
        version: version(data.goals.get(id)),
      });
      return business();
    }
    const id = p.id;
    uuid(id);
    if (op === "business.finance") {
      const price = money(p.price),
        received = money(p.received);
      check(
        active(data.rows.get(id)) && received <= price,
        "Confira o valor recebido.",
      );
      save("finance", {
        id,
        appointment_id: id,
        price,
        received,
        estimated: false,
        version: version(data.finance.get(id)),
      });
      return business();
    }
    const w = data.waitlist.get(id);
    check(!w?.deleted_at);
    if (op === "business.confirm" && w?.status === "confirmed")
      return { appointment_id: w.appointment_id, already_confirmed: true };
    const v = version(w);
    if (op === "business.save_wait") {
      const {
        name,
        service,
        preferred_day,
        preferred_time,
        preference,
        status,
        estimated,
      } = p;
      check(
        w?.status !== "confirmed" &&
          string(name, 200) &&
          name.trim() &&
          ["extensao", "manutencao", "indefinido"].includes(service) &&
          ["signal", "availability", "withdrawn"].includes(status) &&
          typeof estimated === "boolean" &&
          string(preference, 500),
      );
      check(
        (!preferred_day || date(preferred_day)) &&
          (!preferred_time || time(preferred_time)),
      );
      check(
        status === "withdrawn" ||
          !all("waitlist").some(
            (a) =>
              a.id !== id &&
              !a.deleted_at &&
              ["signal", "availability"].includes(a.status) &&
              a.service === service &&
              a.preferred_day === (preferred_day || "") &&
              norm(name) === norm(a.name),
          ),
        "Solicitação duplicada.",
      );
      const price = money(p.price);
      check(price >= (w?.signal_received || 0));
      save("waitlist", {
        id,
        name,
        service,
        preferred_day: preferred_day || "",
        preferred_time: preferred_time || "",
        preference,
        status,
        price,
        estimated,
        created_at: w?.created_at || now(),
        signal_received: w?.signal_received || 0,
        version: v,
      });
      return business();
    }
    check(w);
    if (op === "business.delete_wait") {
      const base = data.rows.get(w.appointment_id);
      if (base && !base.deleted_at)
        check(
          write({ id: base.id, patch: { deleted_at: now() }, base }).state ===
            "saved",
        );
      save("waitlist", { ...w, deleted_at: now(), version: v });
      return business();
    }
    check(
      op === "business.confirm" &&
        w.status !== "withdrawn" &&
        date(p.day) &&
        p.signal_confirmed === true,
    );
    const price = money(p.price),
      received = money(p.received),
      duration = Number(p.duration ?? 0);
    period(duration);
    check(
      received >= 50 && received <= price && typeof p.estimated === "boolean",
    );
    const next = {
      ...w,
      price,
      estimated: p.estimated,
      preferred_day: p.day,
      preferred_time: p.time || "",
      version: v,
    };
    if (!p.time) {
      save("waitlist", {
        ...next,
        status: "availability",
        signal_received: received,
      });
      return { awaiting_time: true };
    }
    const patch = { day: p.day, time: p.time, name: w.name };
    const err = reason(patch, duration);
    check(!err, err);
    check(
      !all("rows").some(
        (a) => active(a) && a.day === p.day && norm(a.name) === norm(w.name),
      ),
      "Cliente já agendada.",
    );
    const appointment_id = crypto.randomUUID();
    check(
      write({ id: appointment_id, base: {}, patch }, false, duration).state ===
        "saved",
    );
    save("finance", {
      id: appointment_id,
      appointment_id,
      price,
      received,
      estimated: p.estimated,
      version: 1,
    });
    save("waitlist", {
      ...next,
      status: "confirmed",
      signal_received: 0,
      appointment_id,
    });
    return { appointment_id };
  }
  return { result: run(), changes };
}
