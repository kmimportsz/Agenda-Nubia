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
