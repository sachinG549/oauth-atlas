import { promises as fs } from "node:fs";
import path from "node:path";
import { Redis } from "@upstash/redis";
import { Guide } from "./guide-schema";

/**
 * Where generated guides live so each one has a stable, shareable URL.
 * Production uses Upstash Redis (Vercel's KV integration sets the env vars).
 * Local development falls back to JSON files under .data/.
 */
export interface GuideSummary {
  slug: string;
  appName: string;
  difficulty: number;
  generatedAt: string;
}

export interface GuideStore {
  readonly kind: "redis" | "file" | "memory";
  get(slug: string): Promise<Guide | null>;
  put(guide: Guide): Promise<void>;
  recent(limit: number): Promise<GuideSummary[]>;
  /** Increment a counter that expires after `ttlSeconds`; returns the new value. */
  incr(key: string, ttlSeconds: number): Promise<number>;
  /** Short-lived lock so two people asking for the same app don't both pay for a run. */
  tryLock(key: string, ttlSeconds: number): Promise<boolean>;
  unlock(key: string): Promise<void>;
}

const GUIDE_KEY = (slug: string) => `guide:${slug}`;
const RECENT_KEY = "guides:recent";

function summarize(g: Guide): GuideSummary {
  return { slug: g.slug, appName: g.appName, difficulty: g.difficulty.score, generatedAt: g.meta.generatedAt ?? g.meta.lastVerified };
}

/** Never trust what comes back from storage: re-validate before rendering. */
function revive(raw: unknown): Guide | null {
  if (raw == null) return null;
  const value = typeof raw === "string" ? JSON.parse(raw) : raw;
  const parsed = Guide.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export class RedisStore implements GuideStore {
  readonly kind = "redis" as const;
  constructor(private redis: Redis) {}
  async get(slug: string) {
    return revive(await this.redis.get(GUIDE_KEY(slug)));
  }
  async put(guide: Guide) {
    await this.redis.set(GUIDE_KEY(guide.slug), JSON.stringify(guide));
    await this.redis.zadd(RECENT_KEY, { score: Date.now(), member: guide.slug });
  }
  async recent(limit: number) {
    const slugs = await this.redis.zrange<string[]>(RECENT_KEY, 0, limit - 1, { rev: true });
    const guides = await Promise.all(slugs.map((s) => this.get(s)));
    return guides.filter((g): g is Guide => g !== null).map(summarize);
  }
  async incr(key: string, ttlSeconds: number) {
    const n = await this.redis.incr(key);
    if (n === 1) await this.redis.expire(key, ttlSeconds);
    return n;
  }
  async tryLock(key: string, ttlSeconds: number) {
    return (await this.redis.set(`lock:${key}`, "1", { nx: true, ex: ttlSeconds })) === "OK";
  }
  async unlock(key: string) {
    await this.redis.del(`lock:${key}`);
  }
}

export class MemoryStore implements GuideStore {
  readonly kind: "memory" | "file" = "memory";
  protected guides = new Map<string, Guide>();
  private counters = new Map<string, { n: number; expires: number }>();
  private locks = new Map<string, number>();
  async get(slug: string) {
    return this.guides.get(slug) ?? null;
  }
  async put(guide: Guide) {
    this.guides.set(guide.slug, guide);
  }
  async recent(limit: number) {
    return [...this.guides.values()]
      .map(summarize)
      .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt))
      .slice(0, limit);
  }
  async incr(key: string, ttlSeconds: number) {
    const now = Date.now();
    const c = this.counters.get(key);
    const next = c && c.expires > now ? { n: c.n + 1, expires: c.expires } : { n: 1, expires: now + ttlSeconds * 1000 };
    this.counters.set(key, next);
    return next.n;
  }
  async tryLock(key: string, ttlSeconds: number) {
    const now = Date.now();
    const held = this.locks.get(key);
    if (held && held > now) return false;
    this.locks.set(key, now + ttlSeconds * 1000);
    return true;
  }
  async unlock(key: string) {
    this.locks.delete(key);
  }
}

/** Dev-only persistence so generated guides survive a server restart. */
export class FileStore extends MemoryStore {
  override readonly kind = "file" as const;
  private loaded = false;
  constructor(private dir: string) {
    super();
  }
  private file(slug: string) {
    return path.join(this.dir, `${slug}.json`);
  }
  private async load() {
    if (this.loaded) return;
    this.loaded = true;
    await fs.mkdir(this.dir, { recursive: true });
    for (const f of await fs.readdir(this.dir)) {
      if (!f.endsWith(".json")) continue;
      const g = revive(await fs.readFile(path.join(this.dir, f), "utf8"));
      if (g) this.guides.set(g.slug, g);
    }
  }
  override async get(slug: string) {
    await this.load();
    return super.get(slug);
  }
  override async put(guide: Guide) {
    await this.load();
    await super.put(guide);
    await fs.writeFile(this.file(guide.slug), JSON.stringify(guide, null, 2));
  }
  override async recent(limit: number) {
    await this.load();
    return super.recent(limit);
  }
}

let singleton: GuideStore | null = null;

export function getStore(): GuideStore {
  if (singleton) return singleton;
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    singleton = new RedisStore(new Redis({ url, token }));
  } else if (process.env.VERCEL) {
    // Vercel's filesystem is read-only and per-instance. Without Redis, links
    // would break between requests, so say so loudly instead of pretending.
    console.warn("[oauth-atlas] No Redis configured on Vercel; generated guides are kept in memory only.");
    singleton = new MemoryStore();
  } else {
    singleton = new FileStore(path.join(process.cwd(), ".data", "guides"));
  }
  return singleton;
}

/** For tests. */
export function setStore(store: GuideStore | null) {
  singleton = store;
}
