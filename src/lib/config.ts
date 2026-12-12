/** All runtime configuration, read from the environment in one place. */
export const config = {
  get anthropicConfigured() {
    const key = process.env.ANTHROPIC_API_KEY ?? "";
    return key.length > 0 && !key.startsWith("sk-ant-REPLACE");
  },
  get model() {
    return process.env.GUIDE_MODEL || "claude-opus-5-5";
  },
  get effort(): "low" | "medium" | "high" | "xhigh" | "max" {
    const e = process.env.GUIDE_EFFORT;
    return e === "low" || e === "medium" || e === "high" || e === "xhigh" || e === "max" ? e : "high";
  },
  /** Optional shared code for the live generator, so a public link can't run up the bill. */
  get accessCode() {
    return process.env.GENERATE_ACCESS_CODE || "";
  },
  get perIpPerHour() {
    return intEnv("GENERATE_LIMIT_PER_IP_PER_HOUR", 5);
  },
  get perDay() {
    return intEnv("GENERATE_LIMIT_PER_DAY", 100);
  },
  /** Reuse a generated guide for this many days before regenerating. */
  get cacheDays() {
    return intEnv("GENERATED_GUIDE_TTL_DAYS", 14);
  },
};

function intEnv(name: string, fallback: number) {
  const n = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}
