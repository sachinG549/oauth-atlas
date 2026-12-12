import { writeFileSync } from "node:fs";
import { z } from "zod";
import { Guide } from "../src/lib/guide-schema.ts";
writeFileSync("data/guide.schema.json", JSON.stringify(z.toJSONSchema(Guide), null, 2));
console.log("wrote data/guide.schema.json");
