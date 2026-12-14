import { Redis } from 'ioredis';

/** Minimal key/value contract (Redis in prod, memory in unit tests). */
export interface KvStore {
  /** SET key value NX EX ttl — true if the key was set (i.e. did not exist). */
  setNx(key: string, value: string, ttlSeconds: number): Promise<boolean>;
  get(key: string): Promise<string | null>;
  /** Atomically read and delete (single-use tokens). */
  getDel(key: string): Promise<string | null>;
  del(key: string): Promise<void>;
  /** INCR with a TTL set on first increment (fixed-window counter). Returns the new count. */
  incrWindow(key: string, ttlSeconds: number): Promise<number>;
  ping(): Promise<boolean>;
  close(): Promise<void>;
}

export class RedisKvStore implements KvStore {
  private readonly redis: Redis;
  constructor(url: string, private readonly prefix = 'np:') {
    this.redis = new Redis(url, { lazyConnect: false, maxRetriesPerRequest: 2 });
  }
  async setNx(key: string, value: string, ttl: number) {
    return (await this.redis.set(this.prefix + key, value, 'EX', ttl, 'NX')) === 'OK';
  }
  async get(key: string) {
    return this.redis.get(this.prefix + key);
  }
  async getDel(key: string) {
    return this.redis.getdel(this.prefix + key);
  }
  async del(key: string) {
    await this.redis.del(this.prefix + key);
  }
  async incrWindow(key: string, ttl: number) {
    const k = this.prefix + key;
    const res = await this.redis.multi().incr(k).expire(k, ttl, 'NX').exec();
    return Number(res?.[0]?.[1] ?? 0);
  }
  async ping() {
    try {
      return (await this.redis.ping()) === 'PONG';
    } catch {
      return false;
    }
  }
  async close() {
    await this.redis.quit();
  }
}

export class MemoryKvStore implements KvStore {
  private readonly m = new Map<string, { v: string; exp: number }>();
  private live(key: string) {
    const e = this.m.get(key);
    if (e && e.exp < Date.now()) {
      this.m.delete(key);
      return undefined;
    }
    return e;
  }
  async setNx(key: string, value: string, ttl: number) {
    if (this.live(key)) return false;
    this.m.set(key, { v: value, exp: Date.now() + ttl * 1000 });
    return true;
  }
  async get(key: string) {
    return this.live(key)?.v ?? null;
  }
  async getDel(key: string) {
    const e = this.live(key);
    this.m.delete(key);
    return e?.v ?? null;
  }
  async del(key: string) {
    this.m.delete(key);
  }
  async incrWindow(key: string, ttl: number) {
    const e = this.live(key);
    const n = Number(e?.v ?? 0) + 1;
    this.m.set(key, { v: String(n), exp: e?.exp ?? Date.now() + ttl * 1000 });
    return n;
  }
  async ping() {
    return true;
  }
  async close() {}
}

/** Short-lived distributed mutex. Returns null if already held. */
export async function withLock<T>(kv: KvStore, key: string, ttlSeconds: number, fn: () => Promise<T>): Promise<T | null> {
  const token = `${process.pid}-${Math.random()}`;
  if (!(await kv.setNx(`lock:${key}`, token, ttlSeconds))) return null;
  try {
    return await fn();
  } finally {
    await kv.del(`lock:${key}`);
  }
}
