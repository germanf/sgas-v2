/**
 * SGAS Orchestrator - Redis Client
 */

import Redis from 'ioredis';
import { logger } from '../utils/logger.js';

export class RedisClient {
    private client: Redis;
    private readonly url: string;

    constructor(url: string) {
        this.url = url;
        this.client = new Redis(url, {
            retryStrategy: (times) => {
                const delay = Math.min(times * 100, 3000);
                return delay;
            },
            maxRetriesPerRequest: 3,
        });
    }

    async connect(): Promise<void> {
        return new Promise((resolve, reject) => {
            this.client.on('connect', () => {
                logger.info('Redis conectado');
                resolve();
            });

            this.client.on('error', (err) => {
                logger.error('Redis error:', err);
            });

            this.client.on('ready', () => {
                logger.debug('Redis listo');
            });

            // Si ya está conectado
            if (this.client.status === 'ready') {
                resolve();
            }

            // Timeout de conexión
            setTimeout(() => {
                if (this.client.status !== 'ready') {
                    reject(new Error('Redis connection timeout'));
                }
            }, 10000);
        });
    }

    async disconnect(): Promise<void> {
        await this.client.quit();
        logger.info('Redis desconectado');
    }

    // Operaciones básicas
    async get(key: string): Promise<string | null> {
        return this.client.get(key);
    }

    async set(key: string, value: string, ttl?: number): Promise<void> {
        if (ttl) {
            await this.client.setex(key, ttl, value);
        } else {
            await this.client.set(key, value);
        }
    }

    async del(key: string): Promise<number> {
        return this.client.del(key);
    }

    async exists(key: string): Promise<boolean> {
        const result = await this.client.exists(key);
        return result === 1;
    }

    async keys(pattern: string): Promise<string[]> {
        return this.client.keys(pattern);
    }

    async ttl(key: string): Promise<number> {
        return this.client.ttl(key);
    }

    async expire(key: string, seconds: number): Promise<void> {
        await this.client.expire(key, seconds);
    }

    // Sets
    async sadd(key: string, ...members: string[]): Promise<number> {
        return this.client.sadd(key, ...members);
    }

    async srem(key: string, ...members: string[]): Promise<number> {
        return this.client.srem(key, ...members);
    }

    async smembers(key: string): Promise<string[]> {
        return this.client.smembers(key);
    }

    async sismember(key: string, member: string): Promise<boolean> {
        const result = await this.client.sismember(key, member);
        return result === 1;
    }

    // Hashes
    async hset(key: string, field: string, value: string): Promise<void> {
        await this.client.hset(key, field, value);
    }

    async hget(key: string, field: string): Promise<string | null> {
        return this.client.hget(key, field);
    }

    async hgetall(key: string): Promise<Record<string, string>> {
        return this.client.hgetall(key);
    }

    async hdel(key: string, ...fields: string[]): Promise<number> {
        return this.client.hdel(key, ...fields);
    }

    // Pub/Sub
    async publish(channel: string, message: string): Promise<number> {
        return this.client.publish(channel, message);
    }

    subscribe(channel: string, callback: (message: string) => void): void {
        const subscriber = this.client.duplicate();
        subscriber.subscribe(channel);
        subscriber.on('message', (ch, message) => {
            if (ch === channel) {
                callback(message);
            }
        });
    }

    // Incrementos
    async incr(key: string): Promise<number> {
        return this.client.incr(key);
    }

    async incrby(key: string, increment: number): Promise<number> {
        return this.client.incrby(key, increment);
    }

    // Cache helper
    async getOrSet<T>(
        key: string,
        fetcher: () => Promise<T>,
        ttl: number = 3600
    ): Promise<T> {
        const cached = await this.get(key);
        if (cached) {
            return JSON.parse(cached) as T;
        }

        const value = await fetcher();
        await this.set(key, JSON.stringify(value), ttl);
        return value;
    }
}
