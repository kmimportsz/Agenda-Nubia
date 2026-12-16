import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
const config = JSON.parse(readFileSync("wrangler.jsonc"));
assert.equal(config.name, "agenda-nubia");
assert.deepEqual(config.d1_databases, [
  {
    binding: "DB",
    database_name: "agenda-nubia",
    database_id: "79c390da-9fd8-4e91-999a-89ae94874797",
  },
]);
assert.deepEqual(
  Object.keys(config).sort(),
  [
    "name",
    "main",
    "compatibility_date",
    "workers_dev",
    "preview_urls",
    "observability",
    "assets",
    "triggers",
    "d1_databases",
  ].sort(),
);
assert.equal(config.main, "worker/index.js");
assert.equal(config.assets.directory, "./dist");
for (const dir of ["dist", "worker", "pages"]) {
  for (const file of readdirSync(dir, { recursive: true }).filter((f) =>
    /\.(html|js|css|webmanifest)$/.test(f),
  )) {
    const content = readFileSync(dir + "/" + file, "utf8");
    assert.doesNotMatch(
      content,
      /supabase|agenda[-_ ]?gaby|#acesso=[a-f0-9]{64}/i,
      file,
    );
  }
}
