// Run on the owner's trusted device only. No credential in argv or stdout.
import { randomBytes, createHash } from "node:crypto";
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve, sep } from "node:path";
import { execFileSync } from "node:child_process";
import "./check.mjs";
const dir = process.argv[2] && resolve(process.argv[2]);
if (!dir || dir === process.cwd() || dir.startsWith(process.cwd() + sep))
  throw Error("Escolha uma nova pasta privada fora do projeto.");
mkdirSync(dir, { mode: 0o700 });
const secret = randomBytes(32);
const hash = createHash("sha256").update(secret).digest("hex");
writeFileSync(
  dir + "/acesso.txt",
  "https://agenda-nubia.km-prospect-ai-app.workers.dev/#acesso=" +
    secret.toString("hex"),
  { mode: 0o600, flag: "wx" },
);
const sql = dir + "/ativar.sql";
writeFileSync(
  sql,
  "INSERT INTO nubia_links(hash,role) VALUES ('" + hash + "','admin');",
  { mode: 0o600, flag: "wx" },
);
writeFileSync(
  dir + "/revogar.sql",
  "DELETE FROM nubia_links WHERE hash='" + hash + "';",
  { mode: 0o600, flag: "wx" },
);
execFileSync(
  "npx",
  ["wrangler", "d1", "execute", "agenda-nubia", "--remote", "--file", sql],
  { stdio: "inherit" },
);
