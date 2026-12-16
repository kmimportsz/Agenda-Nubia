import { authorized } from "./backup.js";
import { apply, check } from "./domain.js";
const cookie = "__Host-nubia";
const age = 30 * 86400;
const hex = (bytes) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
async function hash(value) {
  check(
    typeof value === "string" && /^[0-9a-f]{64}$/.test(value),
    "Acesso restrito.",
    401,
  );
  return hex(
    new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        Uint8Array.from(value.match(/../g), (x) => parseInt(x, 16)),
      ),
    ),
  );
}
function reply(data, status = 200, session) {
  const headers = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
  };
  if (session !== undefined)
    headers["Set-Cookie"] =
      cookie +
      "=" +
      session +
      "; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=" +
      (session ? age : 0);
  return Response.json(data, { status, headers });
}
async function execute(db, operation, payload, role) {
  if (operation === "history") {
    check(typeof payload.appointment_id === "string");
    return (
      await db
        .prepare(
          "SELECT doc FROM nubia_data WHERE kind='history' AND json_extract(doc,'$.appointment_id')=? ORDER BY rowid DESC LIMIT 100",
        )
        .bind(payload.appointment_id)
        .all()
    ).results.map((r) => JSON.parse(r.doc));
  }
  const snapshot =
    operation === "snapshot" || operation === "business.snapshot";
  if (snapshot && Number.isInteger(payload.rev)) {
    const { rev } = await db
      .prepare("SELECT rev FROM nubia_revision WHERE id=1")
      .first();
    if (payload.rev === rev) return { unchanged: true };
  }
  const writing = operation === "write";
  const key = writing ? payload.request_id : "";
  check(typeof key === "string");
  for (let attempt = 0; attempt < 3; attempt++) {
    const [version, docs] = await db.batch([
      db.prepare("SELECT rev FROM nubia_revision"),
      db
        .prepare(
          "SELECT kind,doc FROM nubia_data WHERE kind IN ('rows','rules','goals','waitlist','finance') OR (kind='receipt' AND id=?)",
        )
        .bind(key),
    ]);
    const data = {
      history: new Map(),
      rows: new Map(),
      rules: new Map(),
      finance: new Map(),
      waitlist: new Map(),
      goals: new Map(),
    };
    for (const { kind, doc } of docs.results) {
      const value = JSON.parse(doc);
      if (kind === "receipt") return value.result;
      data[kind].set(value.id, value);
    }
    const { result, changes } = apply(data, operation, payload, role);
    if (writing) changes.push({ kind: "receipt", value: { id: key, result } });
    if (snapshot) return { ...result, rev: version.results[0].rev };
    if (!changes.length) return result;
    // CHECK(rev>=0) aborts the entire D1 batch if another writer committed first.
    const statements = [
      db
        .prepare(
          "UPDATE nubia_revision SET rev=CASE WHEN rev=? THEN rev+1 ELSE -1 END WHERE id=1",
        )
        .bind(version.results[0].rev),
    ];
    if (changes[0].remove)
      statements.push(
        db
          .prepare("DELETE FROM nubia_data WHERE kind='rules' AND id=?")
          .bind(changes[0].remove),
      );
    else
      for (let i = 0; i < changes.length; i += 100) {
        statements.push(
          db
            .prepare(
              "INSERT INTO nubia_data(kind,id,doc) SELECT value->>'kind',value->'value'->>'id',value->'value' FROM json_each(?) WHERE true ON CONFLICT(kind,id) DO UPDATE SET doc=excluded.doc",
            )
            .bind(JSON.stringify(changes.slice(i, i + 100))),
        );
      }
    try {
      await db.batch(statements);
      return result;
    } catch (e) {
      if (!String(e).includes("rev>=0")) throw e;
    }
  }
  check(false, "Tente novamente.", 409);
}
async function api(request, db) {
  const origin = new URL(request.url).origin;
  check(
    request.method === "POST" &&
      request.headers.get("Origin") === origin &&
      request.headers.get("Content-Type") === "application/json",
    "Requisição recusada.",
    403,
  );
  check(
    Number(request.headers.get("Content-Length")) <= 1500000,
    "Pedido muito grande.",
    413,
  );
  const reader = request.body?.getReader();
  check(reader);
  const decoder = new TextDecoder();
  let text = "",
    bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    check(bytes <= 1500000, "Pedido muito grande.", 413);
    text += decoder.decode(value, { stream: true });
  }
  text += decoder.decode();
  check(text.length <= 1500000);
  const { operation, payload } = JSON.parse(text);
  check(
    typeof operation === "string" &&
      payload &&
      typeof payload === "object" &&
      !Array.isArray(payload),
  );
  if (operation === "login") {
    const link = await hash(payload.token);
    const session = hex(crypto.getRandomValues(new Uint8Array(32)));
    const saved = await db
      .prepare(
        "INSERT INTO nubia_sessions SELECT ?,hash,unixepoch()+? FROM nubia_links WHERE hash=?",
      )
      .bind(await hash(session), age, link)
      .run();
    check(saved.meta.changes === 1, "Acesso restrito.", 401);
    return reply(true, 200, session);
  }
  const sid = await hash(
    request.headers
      .get("Cookie")
      ?.match(/(?:^|; *)__Host-nubia=([0-9a-f]{64})(?:;|$)/)?.[1],
  );
  if (operation === "logout") {
    await db.prepare("DELETE FROM nubia_sessions WHERE hash=?").bind(sid).run();
    return reply(true, 200, "");
  }
  const link = await db
    .prepare(
      "SELECT role FROM nubia_sessions s JOIN nubia_links l ON l.hash=s.link WHERE s.hash=? AND expires>unixepoch()",
    )
    .bind(sid)
    .first();
  check(link, "Acesso restrito.", 401);
  return reply(await execute(db, operation, payload, link.role));
}
const nubiaWorker = {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== "/api")
      return env.ASSETS.fetch(request);
    try {
      if (request.headers.has("Authorization")) {
        if (!(await authorized(request)))
          return reply({ message: "Acesso restrito." }, 401);
        await nubiaWorker.scheduled({}, env);
        return reply({ backup: true });
      }
      return await api(request, env.DB);
    } catch (e) {
      const status =
        e.status ||
        (e instanceof SyntaxError || e instanceof TypeError ? 400 : 500);
      return reply(
        {
          message: e.status
            ? e.message
            : "Não foi possível processar a solicitação.",
        },
        status,
      );
    }
  },
  async scheduled(event, { DB }) {
    await DB.batch([
      DB.prepare(
        "INSERT INTO nubia_backup SELECT date('now'),kind,id,doc FROM nubia_data WHERE NOT EXISTS (SELECT 1 FROM nubia_backup WHERE day=date('now'))",
      ),
      DB.prepare("DELETE FROM nubia_backup WHERE day<date('now','-29 days')"),
      DB.prepare("DELETE FROM nubia_sessions WHERE expires<=unixepoch()"),
    ]);
  },
};
export default nubiaWorker;
