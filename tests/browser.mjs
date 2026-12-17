import { chromium, webkit, devices } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { unzipSync, strFromU8 } from "fflate";
assert(process.env.NUBIA_LOCAL_STATE, "Execute bash tests/run-browser.sh");
const token = randomBytes(32).toString("hex");
const hash = createHash("sha256")
  .update(Buffer.from(token, "hex"))
  .digest("hex");
const local = (sql) =>
  execFileSync(
    "npx",
    [
      "wrangler",
      "d1",
      "execute",
      "agenda-nubia",
      "--local",
      "--persist-to",
      process.env.NUBIA_LOCAL_STATE,
      "--command",
      sql,
    ],
    { stdio: "pipe" },
  );
local("INSERT INTO nubia_links VALUES ('" + hash + "','admin')");
fs.mkdirSync("test-results", { recursive: true });
try {
  const host = "https://localhost:8790/";
  for (const [type, device] of [
    [chromium, null],
    [chromium, "Pixel 7"],
    [webkit, "iPhone 13"],
  ]) {
    const browser = await type.launch(
      type === chromium ? { channel: "chromium" } : {},
    );
    try {
      const ctx = await browser.newContext({
        ignoreHTTPSErrors: true,
        ...devices[device],
      });
      const page = await ctx.newPage();
      page.setDefaultTimeout(8000);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (c) => {
        if (c.type() === "error")
          errors.push(c.text().split("?")[0].slice(0, 130));
      });
      page.on("response", (r) => {
        if (r.status() >= 400)
          errors.push([new URL(r.url()).pathname, r.status()]);
      });
      const button = (name) => page.getByRole("button", { name, exact: true });
      const name = page.getByLabel("Nome do atendimento").first();
      try {
        const base = type === webkit ? host : "http://localhost:8787/";
        await page.goto(base + "#acesso=" + token);
        await button("Agenda").waitFor();
        await page.getByText("Meta mensal", { exact: true }).waitFor();
        assert.equal(await page.evaluate(() => location.hash.length), 0);
        assert(
          !(await page.evaluate(
            (t) => JSON.stringify(localStorage).includes(t),
            token,
          )),
        );
        console.log(
          device || "Chrome",
          await page.evaluate(() => [
            performance.now(),
            document.body.scrollWidth,
            innerWidth,
            location.hash.length,
            !!navigator.serviceWorker.controller,
          ]),
        );
        const audit = async () =>
          assert.deepEqual(
            (await new AxeBuilder({ page }).analyze()).violations.map(
              (v) => v.id,
            ),
            [],
          );
        await audit();
        await button("Agenda").click();
        await audit();
        assert(
          await page.evaluate(() => document.body.scrollWidth <= innerWidth),
        );
        if (!device) {
          if (!(await name.count())) {
            await page.locator(".expand").click();
            await page.locator(".slot-add").first().click();
            await name.fill("Teste Fictícia");
          }
          await page.getByText("Tudo salvo ✓", { exact: true }).waitFor();
          const priceField = "Valor do atendimento (R$)";
          const total = page.locator(".goal-hero > strong");
          const normalize = (s) => s.replace(/\s/g, "");
          await button("Metas").click();
          assert.match(normalize(await total.innerText()), /^R\$0,00de/);
          await button("Agenda").click();
          await page.getByLabel("Opções do atendimento").first().click();
          await page.getByLabel(priceField).fill("137,89");
          await button("Salvar valor").click();
          await page
            .getByText("Valor salvo e atualizado na meta.", { exact: true })
            .waitFor();
          await page
            .getByRole("button", { name: "Fechar", exact: true })
            .click();
          await button("Metas").click();
          assert.match(normalize(await total.innerText()), /^R\$137,89de/);
          await page.reload();
          await button("Agenda").waitFor();
          await button("Agenda").click();
          await page.getByLabel("Opções do atendimento").first().click();
          await page.waitForFunction(
            () =>
              document.querySelector('input[placeholder="0,00"]')?.value ===
              "137.89",
          );
          await page
            .getByRole("button", { name: "Fechar", exact: true })
            .click();
          await button("Metas").click();
          assert.match(normalize(await total.innerText()), /^R\$137,89de/);
          await button("Agenda").click();
          console.log("Preço real, meta imediata e reload OK");
          await page.waitForFunction(
            async () =>
              !!(await navigator.serviceWorker.getRegistration())?.active,
          );
          await page.reload();
          await button("Agenda").click();
          await name.fill("Fictícia Inicial");
          await page.waitForTimeout(900);
          await ctx.setOffline(true);
          await name.fill("Fictícia Offline");
          await page.waitForTimeout(600);
          await page.close();
          const reopened = await ctx.newPage();
          reopened.on("pageerror", (e) => errors.push(e.message));
          reopened.on("response", (r) => {
            if (r.status() >= 400)
              errors.push([new URL(r.url()).pathname, r.status()]);
          });
          reopened.setDefaultTimeout(10000);
          await reopened.goto(base);
          await reopened.getByText("Meta mensal", { exact: true }).waitFor();
          assert.match(
            normalize(
              await reopened.locator(".goal-hero > strong").innerText(),
            ),
            /^R\$137,89de/,
          );
          await reopened
            .getByRole("button", { name: "Agenda", exact: true })
            .click();
          assert.equal(
            await reopened
              .getByLabel("Nome do atendimento")
              .first()
              .inputValue(),
            "Fictícia Offline",
          );
          await ctx.setOffline(false);
          await reopened.getByText("Tudo salvo ✓", { exact: true }).waitFor();
          console.log("offline OK");
          await reopened.getByLabel("Mais ações").click();
          await reopened
            .getByText("Fechamentos e exportações", { exact: true })
            .click();
          for (const title of ["Salvar em PDF", "Exportar Excel"]) {
            const dl = reopened.waitForEvent("download");
            await reopened.getByText(title, { exact: true }).click();
            const file = await dl;
            const path = "test-results/" + file.suggestedFilename();
            await file.saveAs(path);
            if (path.endsWith("xlsx"))
              assert.match(
                strFromU8(
                  unzipSync(fs.readFileSync(path))["xl/sharedStrings.xml"],
                ),
                /Fictícia Offline/,
              );
            else
              assert.match(
                execFileSync("pdftotext", [path, "-"], { encoding: "utf8" }),
                /Fictícia Offline/,
              );
            console.log(file.suggestedFilename());
          }
        } else {
          assert.equal(await name.inputValue(), "Fictícia Offline");
          console.log("sincronizado");
        }
      } catch (e) {
        console.log(
          "FAIL",
          e.message.slice(0, 220),
          page.isClosed()
            ? ""
            : (await page.locator("body").innerText()).slice(0, 210),
        );
        process.exitCode = 1;
      }
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  }
  const { testPrices } = await import("./prices.mjs");
  await testPrices(token);
} finally {
  local("DELETE FROM nubia_links WHERE hash='" + hash + "'");
}
