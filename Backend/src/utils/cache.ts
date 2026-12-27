import { redis } from "../lib/redis.js";
import { logger } from "../lib/logger.js";

export async function getCache(key: string) {
  try {
    const value = await redis.get(key);
    return value ? JSON.parse(value) : null;
  } catch (error) {
    logger.warn({ err: error, key }, "Cache read failed");
    return null;
  }
}

export async function setCache(key: string, value: unknown, ttl = 30) {
  try {
    await redis.set(key, JSON.stringify(value), "EX", ttl);
  } catch (error) {
    logger.warn({ err: error, key }, "Cache write failed");
  }
}

export async function deleteCache(key: string) {
  try {
    await redis.del(key);
  } catch (error) {
    logger.warn({ err: error, key }, "Cache invalidation failed");
  }
}
