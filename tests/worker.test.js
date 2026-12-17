import { restore } from "../scripts/restore.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { readFileSync } from "node:fs";
import { randomBytes, createHash, randomUUID as uid } from "node:crypto";
import worker from "../worker/index.js";
import { parseAgenda, move } from "../src/domain.js";
const host = "https://nubia.invalid";
test("Worker e SQLite D1 isolado", async (t) => {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      workers: [
        {
          name: "nubia",
          script: "export default {}",
          modules: true,
          d1Databases: ["DB"],
        },
      ],
    }),
  );
  t.after(() => mf.dispose());
  const DB = await mf.getD1Database("DB");
  const schema = readFileSync("migrations/0001_nubia.sql", "utf8");
  await DB.batch(
    schema
      .split(";")
      .filter((s) => s.trim())
      .map((s) => DB.prepare(s)),
  );
  const token = randomBytes(32);
  await DB.prepare("INSERT INTO nubia_links VALUES(?,'admin')")
    .bind(createHash("sha256").update(token).digest("hex"))
    .run();
  function call(operation, payload = {}, cookie = "", origin = host) {
    return worker.fetch(
      new Request(host + "/api", {
        method: "POST",
        headers: {
          Origin: origin,
          Cookie: cookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ operation, payload }),
      }),
      { DB },
    );
  }
  async function login() {
    const r = await call("login", { token: token.toString("hex") });
    assert.match(r.headers.get("set-cookie"), /HttpOnly/);
    return r.headers.get("set-cookie").split(";")[0];
  }
  const a = await login(),
    b = await login();
  async function rpc(op, p = {}, c = a) {
    const r = await call(op, p, c);
    const body = await r.json();
    assert.equal(r.status, 200, JSON.stringify(body).slice(0, 160));
    return body;
  }
  await t.test("autenticação, origem, autorização e logout", async () => {
    for (const op of [
      "snapshot",
      "write",
      "business.snapshot",
      "history",
      "rule",
      "availability",
    ])
      assert.equal((await call(op)).status, 401);
    assert.equal(
      (await call("snapshot", {}, a, "https://example.org")).status,
      403,
    );
    assert.equal(
      (await call("login", { token: randomBytes(32).toString("hex") })).status,
      401,
    );
    const tmp = await login();
    await rpc("logout", {}, tmp);
    assert.equal((await call("snapshot", {}, tmp)).status, 401);
  });
  const day = "2035-12-22",
    id = uid(),
    patch = { name: "Fictícia", time: "11:00", day };
  const row = async () =>
    (await rpc("snapshot", {}, b)).rows.find((r) => r.id === id);
  const write = (patch, base = {}, c = a, key = uid()) =>
    rpc("write", { request_id: key, entries: [{ id, patch, base }] }, c);
  await t.test(
    "cadastro, idempotência, edição simultânea, lixeira e recuperação",
    async () => {
      const key = uid();
      await write(patch, {}, a, key);
      await write(patch, {}, a, key);
      const base = await row();
      assert.equal(base.version, 1);
      const pair = await Promise.all([
        write({ name: "Teste A" }, base, a),
        write({ name: "Teste B" }, base, b),
      ]);
      assert.deepEqual(
        pair
          .flat()
          .map((r) => r.state)
          .sort(),
        ["conflict", "saved"],
      );
      await write({ deleted_at: new Date().toISOString() }, await row());
      assert.ok((await row()).deleted_at);
      await write({ deleted_at: null }, await row());
      assert.equal((await row()).deleted_at, null);
      assert.equal((await rpc("history", { appointment_id: id })).length, 4);
    },
  );
  await t.test(
    "duplicidade, conflito, bloqueio e disponibilidade",
    async () => {
      const { name } = await row();
      const entries = [name, "Outra"].map((name) => ({
        id: uid(),
        patch: { ...patch, name },
        base: {},
      }));
      const res = await rpc("write", {
        entries,
        request_id: uid(),
        import_mode: true,
      });
      assert.deepEqual(
        res.map((r) => r.state),
        ["duplicate", "conflict"],
      );
      const rule = {
        id: uid(),
        kind: "blocked",
        first_day: day,
        last_day: day,
        start_time: "15:00",
        end_time: "16:00",
      };
      await rpc("rule", { rule });
      const slots = ["11:00", "14:45", "17:00"].map((time) => ({ day, time }));
      assert.deepEqual(
        (await rpc("availability", { slots, duration: 30, gap: 0 })).map(
          (r) => r.reason,
        ),
        ["Horário ocupado", "Horário bloqueado", null],
      );
      await rpc("rule", { rule, remove: true });
    },
  );
  await t.test("metas, recebimento, sinal e confirmação atômica", async () => {
    const goal = {
      month: "2035-12-01",
      target: 15000,
      other_revenue: 0,
      version: 0,
    };
    const initial = await rpc("business.goal", goal);
    assert.equal(initial.goals[0].ticket, undefined);
    assert.equal((await call("business.goal", goal, b)).status, 409);
    const f = { id, price: 200.01, received: 200.02, version: 0 };
    assert.equal((await call("business.finance", f, a)).status, 400);
    await rpc("business.finance", { ...f, received: 157.91 });
    const fresh = await login();
    const persisted = (await rpc("business.snapshot", {}, fresh)).finance.find(
      (x) => x.id === id,
    );
    assert.equal(persisted.price, 200.01);
    assert.equal(persisted.received, 157.91);
    await rpc(
      "business.finance",
      {
        id,
        price: "237.89",
        received: persisted.received,
        version: persisted.version,
      },
      fresh,
    );
    const updated = (await rpc("business.snapshot", {}, b)).finance.find(
      (x) => x.id === id,
    );
    assert.equal(updated.price, 237.89);
    assert.equal(updated.received, 157.91);
    assert.equal(
      (
        await call(
          "business.finance",
          { id, price: 300, received: 157.91, version: persisted.version },
          a,
        )
      ).status,
      409,
    );
    const w = {
      id: uid(),
      name: "Fictícia X",
      service: "extensao",
      preference: "",
      status: "signal",
      estimated: true,
      price: 160,
      version: 0,
    };
    await rpc("business.save_wait", w);
    const c = { ...w, day, received: 50, signal_confirmed: true, version: 1 };
    assert.ok((await rpc("business.confirm", c)).awaiting_time);
    const res = await rpc("business.confirm", {
      ...c,
      time: "14:00",
      duration: 90,
      version: 2,
    });
    const d = await rpc("business.snapshot");
    assert.equal(
      d.finance.find((x) => x.id === res.appointment_id).received,
      50,
    );
    assert.equal(d.waitlist[0].signal_received, 0);
    await rpc("business.delete_wait", { id: w.id, version: 3 });
    assert.ok(
      (await rpc("snapshot")).rows.find((x) => x.id === res.appointment_id)
        .deleted_at,
    );
  });
  await t.test(
    "valores inválidos e preço abaixo do recebido não substituem o valor real",
    async () => {
      const old = (await rpc("business.snapshot")).finance.find(
        (r) => r.id === id,
      );
      for (const price of [
        "",
        "-1",
        "20.001",
        "1e2",
        "10000.01",
        "100",
        null,
        false,
        {},
      ]) {
        assert.equal(
          (
            await call(
              "business.finance",
              { id, price, received: old.received, version: old.version },
              a,
            )
          ).status,
          400,
        );
      }
      assert.deepEqual(
        (await rpc("business.snapshot")).finance.find((r) => r.id === id),
        old,
      );
    },
  );
  await t.test("importação de mil linhas com ruído", async () => {
    const input =
      Array.from(
        { length: 1000 },
        (_, i) => "📅 " + move("2036-01-01", i) + " 09h — *Cliente " + i + "*",
      )
        .reverse()
        .join("\n") + "\n???";
    const { records, issues } = parseAgenda(input, day);
    assert.equal(issues.length, 1);
    const entries = records.map(({ id, name, day, time }) => ({
      id,
      base: {},
      patch: { name, day, time },
    }));
    const r = await rpc("write", {
      entries,
      request_id: uid(),
      import_mode: true,
    });
    assert.equal(r.filter((x) => x.state === "saved").length, 1000);
  });
  await t.test("backup diário e restauração local", async () => {
    const before = await rpc("snapshot");
    await worker.scheduled({}, { DB });
    await write({ name: "Alterado" }, await row());
    await worker.scheduled({}, { DB });
    await assert.rejects(restore(DB, "1900-01-01"));
    await restore(DB, new Date().toISOString().slice(0, 10));
    const restored = await rpc("snapshot");
    assert.deepEqual(restored.rows, before.rows);
    assert.ok(restored.rev > before.rev);
    assert.deepEqual(await rpc("snapshot", { rev: restored.rev }), {
      unchanged: true,
    });
  });
});
