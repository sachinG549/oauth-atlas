import { readdirSync, readFileSync } from "node:fs";
import { Guide, lintGuide } from "../src/lib/guide-schema.ts";
const dir = process.argv[2] ?? "data/guides";
let bad = 0;
for (const f of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
  const raw = JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
  const r = Guide.safeParse(raw);
  if (!r.success) {
    bad++;
    console.log(`✗ ${f}`);
    for (const i of r.error.issues.slice(0, 20)) console.log(`   ${i.path.join(".")}: ${i.message}`);
    continue;
  }
  const lint = lintGuide(r.data);
  if (lint.length) { bad++; console.log(`✗ ${f}`); lint.forEach((p) => console.log("   " + p)); }
  else console.log(`✓ ${f}`);
}
process.exit(bad ? 1 : 0);
