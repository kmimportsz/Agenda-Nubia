import { chromium, webkit, devices, expect } from "@playwright/test";
import { monthMove, today } from "../src/domain.js";
import { join } from "node:path";
import assert from "node:assert/strict";

// Runs after the existing export/offline tests, using the one fictional appointment.
export async function testPrices(token) {
  const base = "http://localhost:8787/";
  const profile = join(process.env.NUBIA_LOCAL_STATE, "profile");
  let ctx, other, page;
  const errors = [];
  const button = (name) => page.getByRole("button", { name, exact: true });
  const field = () => page.getByLabel("Valor do atendimento (R$)");
  const saved = () => page.getByText("Tudo salvo ✓", { exact: true }).waitFor();
  const money = (p, s) =>
    expect(p.locator(".goal-hero > strong")).toHaveText(
      new RegExp("^R\\$\\s*" + s + "\\s*de"),
      { timeout: 18000 },
    );
  async function open() {
    ctx = await chromium.launchPersistentContext(profile, {
      channel: "chromium",
      headless: true,
    });
    page = ctx.pages()[0];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(10000);
    await page.goto(base);
  }
  async function login() {
    await page.locator("input[type=password]").fill(token);
    await button("Entrar na agenda").click();
  }
  const agenda = async () => {
    await button("Agenda").click();
    await saved();
  };
  const details = () =>
    page.getByLabel("Opções do atendimento").first().click();
  const goals = async (s) => {
    await saved();
    await button("Metas").click();
    await money(page, s);
  };
  const close = () => button("Fechar").click();
  try {
    await open();
    await login();
    await money(page, "137,89");
    await agenda();
    await details();
    await expect(field()).toHaveValue("137.89");
    // A conflict on a different appointment must not disable this price.
    const conflictKey = await page.evaluate(() => {
      const id = crypto.randomUUID(),
        key = Object.keys(localStorage)
          .find((k) => k.endsWith(":cache"))
          .replace(/cache$/, "op:" + id);
      const row = crypto.randomUUID();
      localStorage.setItem(
        key,
        JSON.stringify({
          id,
          entries: [
            { id: row, base: {}, patch: { name: "Outro atendimento" } },
          ],
          created: Date.now(),
          conflict: { [row]: "Conflito de teste" },
        }),
      );
      window.dispatchEvent(new StorageEvent("storage", { key }));
      return key;
    });
    await expect(button("Salvar valor")).toBeEnabled();
    await field().fill("137,88");
    await button("Salvar valor").click();
    await page.getByText("Valor salvo e atualizado na meta.").waitFor();
    await expect
      .poll(() => page.evaluate((k) => !!localStorage.getItem(k), conflictKey))
      .toBe(true);
    await page.evaluate((key) => {
      const op = JSON.parse(localStorage.getItem(key));
      const snapshot = JSON.parse(
        localStorage.getItem(
          Object.keys(localStorage).find((k) => k.endsWith(":cache")),
        ),
      );
      const current = snapshot.rows[0].id;
      op.entries[0].id = current;
      op.conflict = { [current]: "Conflito neste atendimento" };
      localStorage.setItem(key, JSON.stringify(op));
      window.dispatchEvent(new StorageEvent("storage", { key }));
    }, conflictKey);
    await field().fill("789,00");
    await button("Salvar valor").click();
    await expect(page.locator("dialog [role=alert]")).toContainText(
      "Revisar alterações",
    );
    await expect(field()).toHaveValue("789,00");
    await page.evaluate((key) => {
      localStorage.removeItem(key);
      window.dispatchEvent(new StorageEvent("storage", { key }));
    }, conflictKey);
    await close();
    await goals("137,88");
    await agenda();
    // Hold the current appointment write until after the user presses Save.
    await page.evaluate(() => {
      const orig = window.fetch.bind(window);
      const gate = new Promise((resolve) => {
        window.releaseWrite = resolve;
      });
      window.operations = [];
      window.fetch = async (url, opts) => {
        const op = opts?.body && JSON.parse(opts.body).operation;
        if (op === "write" || op === "business.finance")
          window.operations.push(op);
        if (op === "write") await gate;
        return orig(url, opts);
      };
    });
    await page
      .getByLabel("Nome do atendimento")
      .first()
      .fill("Fictícia sincronizando");
    await details();
    await field().fill("137,89");
    await button("Salvar valor").click({ timeout: 2500 });
    await page.waitForFunction(() => window.operations.includes("write"));
    assert.deepEqual(await page.evaluate(() => window.operations), ["write"]);
    await page.evaluate(() => window.releaseWrite());
    await page.getByText("Valor salvo e atualizado na meta.").waitFor();
    assert.deepEqual(await page.evaluate(() => window.operations), [
      "write",
      "business.finance",
    ]);
    console.log(
      "Conflito alheio preservado e preço salvo uma vez após edição pendente",
    );
    for (const input of ["-10", "1,234", "1e3", "10000,01", "abc"]) {
      await field().fill(input);
      await button("Salvar valor").click();
      await expect(page.locator("dialog [role=alert]")).toContainText(
        "valor válido",
      );
    }
    await ctx.setOffline(true);
    await field().fill("215,75");
    await button("Salvar valor").click();
    await expect(page.locator("dialog [role=alert]")).toContainText(
      "Conecte-se",
    );
    await ctx.setOffline(false);
    await close();
    await goals("137,89");
    console.log(
      "Valores inválidos e perda de conexão não alteraram os R$ 137,89",
    );
    other = await webkit.launch();
    const phone = await other.newPage({
      ...devices["iPhone 13"],
      ignoreHTTPSErrors: true,
    });
    phone.on("pageerror", (e) => errors.push(e.message));
    await phone.goto("https://localhost:8790/#acesso=" + token);
    await money(phone, "137,89");
    await agenda();
    await details();
    await field().fill("215,75");
    await button("Salvar valor").click();
    await page.getByText("Valor salvo e atualizado na meta.").waitFor();
    await close();
    await goals("215,75");
    await money(phone, "215,75");
    await phone.getByRole("button", { name: "Agenda", exact: true }).click();
    await phone.getByLabel("Opções do atendimento").first().click();
    await expect(phone.getByLabel("Valor do atendimento (R$)")).toHaveValue(
      "215.75",
    );
    assert(
      await phone.evaluate(
        () =>
          document.querySelector("dialog").scrollWidth <=
          document.querySelector("dialog").clientWidth,
      ),
    );
    await other.close();
    console.log(
      "Edição para R$ 215,75 sem duplicar, sincronizada no WebKit móvel",
    );
    await page.reload();
    await money(page, "215,75");
    await ctx.close();
    await open();
    await money(page, "215,75");
    await agenda();
    await button("Mais ações").click();
    await button("Sair").click();
    await login();
    await money(page, "215,75");
    console.log(
      "Persistência após recarga, encerramento completo do Chrome e nova autenticação",
    );
    await agenda();
    await details();
    await button("Cancelar atendimento").click();
    await goals("0,00");
    await agenda();
    await details();
    await button("Reativar").click();
    await goals("215,75");
    await agenda();
    await details();
    page.once("dialog", (d) => d.accept());
    await button("Mover para lixeira").click();
    await goals("0,00");
    await agenda();
    await button("Mais ações").click();
    await button("Lixeira").click();
    await button("Recuperar").click();
    await close();
    await goals("215,75");
    console.log("Cancelamento, reativação, exclusão e recuperação OK");
    const next = monthMove(today(), 1);
    await agenda();
    await details();
    await page.getByLabel("Remarcar para").fill(next);
    await close();
    await goals("0,00");
    await page.getByLabel("Mês da meta").fill(next.slice(0, 7));
    await money(page, "215,75");
    await button("Editar meta").click();
    await page.getByLabel("Meta mensal (R$)").fill("1000");
    await button("Salvar meta").click();
    await expect(page.locator(".goal-hero small")).toContainText("1.000,00");
    await money(page, "215,75");
    await expect(page.locator(".goal-progress")).toHaveAttribute(
      "aria-valuenow",
      "22",
    );
    console.log(
      "Remarcação para o mês seguinte e edição da meta sem ticket OK",
    );
    assert.deepEqual(errors, []);
  } finally {
    await ctx?.close();
    await other?.close();
  }
}
