/**
 * SGAS Orchestrator - Aspect Registry
 * 
 * Registro y descubrimiento de aspectos (MBE/MFE).
 * El Orchestrator solo registra metadata, NO conoce la lógica interna.
 */

import { RedisClient } from './redis-client.js';
import { logger } from '../utils/logger.js';
import { v4 as uuidv4 } from 'uuid';

export interface AspectInfo {
    id: string;
    name: string;
    version: string;
    type: 'backend' | 'frontend' | 'full';
    status: 'active' | 'inactive' | 'degraded';
    endpoints: {
        health?: string;
        api?: string;
        events?: string[];
        ui?: string;
    };
    metadata: {
        description?: string;
        owner?: string;
        tags?: string[];
        dependencies?: string[];
        createdAt: string;
        updatedAt: string;
        lastHealthCheck?: string;
    };
    config?: Record<string, unknown>;
}

export interface AspectRegistration {
    name: string;
    version: string;
    type: 'backend' | 'frontend' | 'full';
    endpoints: AspectInfo['endpoints'];
    metadata?: Partial<AspectInfo['metadata']>;
    config?: Record<string, unknown>;
}

const REGISTRY_KEY = 'sgas:aspects:registry';
const ASPECT_KEY_PREFIX = 'sgas:aspects:';
const HEALTH_CHECK_INTERVAL = 30000; // 30 seconds

export class AspectRegistry {
    private redis: RedisClient;
    private healthCheckTimer?: NodeJS.Timeout;

    constructor(redis: RedisClient) {
        this.redis = redis;
    }

    async initialize(): Promise<void> {
        // Iniciar health checks periódicos
        this.healthCheckTimer = setInterval(() => {
            this.performHealthChecks().catch((err) => {
                logger.error('Error en health checks:', err);
            });
        }, HEALTH_CHECK_INTERVAL);

        logger.info('AspectRegistry inicializado');
    }

    /**
     * Registrar un nuevo aspecto
     */
    async register(registration: AspectRegistration): Promise<AspectInfo> {
        const id = uuidv4();
        const now = new Date().toISOString();

        const aspect: AspectInfo = {
            id,
            name: registration.name,
            version: registration.version,
            type: registration.type,
            status: 'active',
            endpoints: registration.endpoints,
            metadata: {
                description: registration.metadata?.description,
                owner: registration.metadata?.owner,
                tags: registration.metadata?.tags || [],
                dependencies: registration.metadata?.dependencies || [],
                createdAt: now,
                updatedAt: now,
            },
            config: registration.config,
        };

        // Guardar en Redis
        const key = `${ASPECT_KEY_PREFIX}${aspect.name}:${aspect.version}`;
        await this.redis.set(key, JSON.stringify(aspect));
        await this.redis.sadd(REGISTRY_KEY, key);

        logger.info(`Aspecto registrado: ${aspect.name}@${aspect.version}`);
        return aspect;
    }

    /**
     * Actualizar un aspecto existente
     */
    async update(name: string, version: string, updates: Partial<AspectRegistration>): Promise<AspectInfo | null> {
        const aspect = await this.get(name, version);
        if (!aspect) {
            return null;
        }

        const updated: AspectInfo = {
            ...aspect,
            ...updates,
            metadata: {
                ...aspect.metadata,
                ...updates.metadata,
                updatedAt: new Date().toISOString(),
            },
        };

        const key = `${ASPECT_KEY_PREFIX}${name}:${version}`;
        await this.redis.set(key, JSON.stringify(updated));

        logger.info(`Aspecto actualizado: ${name}@${version}`);
        return updated;
    }

    /**
     * Obtener un aspecto por nombre y versión
     */
    async get(name: string, version: string): Promise<AspectInfo | null> {
        const key = `${ASPECT_KEY_PREFIX}${name}:${version}`;
        const data = await this.redis.get(key);

        if (!data) {
            return null;
        }

        return JSON.parse(data) as AspectInfo;
    }

    /**
     * Obtener todas las versiones de un aspecto
     */
    async getVersions(name: string): Promise<AspectInfo[]> {
        const pattern = `${ASPECT_KEY_PREFIX}${name}:*`;
        const keys = await this.redis.keys(pattern);

        const aspects: AspectInfo[] = [];
        for (const key of keys) {
            const data = await this.redis.get(key);
            if (data) {
                aspects.push(JSON.parse(data));
            }
        }

        return aspects.sort((a, b) =>
            b.metadata.createdAt.localeCompare(a.metadata.createdAt)
        );
    }

    /**
     * Listar todos los aspectos registrados
     */
    async list(filters?: {
        type?: AspectInfo['type'];
        status?: AspectInfo['status'];
        tags?: string[];
    }): Promise<AspectInfo[]> {
        const keys = await this.redis.smembers(REGISTRY_KEY);
        const aspects: AspectInfo[] = [];

        for (const key of keys) {
            const data = await this.redis.get(key);
            if (data) {
                const aspect = JSON.parse(data) as AspectInfo;

                // Aplicar filtros
                if (filters) {
                    if (filters.type && aspect.type !== filters.type) continue;
                    if (filters.status && aspect.status !== filters.status) continue;
                    if (filters.tags?.length) {
                        const hasTag = filters.tags.some(tag =>
                            aspect.metadata.tags?.includes(tag)
                        );
                        if (!hasTag) continue;
                    }
                }

                aspects.push(aspect);
            }
        }

        return aspects;
    }

    /**
     * Eliminar un aspecto
     */
    async unregister(name: string, version: string): Promise<boolean> {
        const key = `${ASPECT_KEY_PREFIX}${name}:${version}`;
        const removed = await this.redis.del(key);
        await this.redis.srem(REGISTRY_KEY, key);

        if (removed > 0) {
            logger.info(`Aspecto eliminado: ${name}@${version}`);
            return true;
        }

        return false;
    }

    /**
     * Buscar aspectos
     */
    async search(query: string): Promise<AspectInfo[]> {
        const all = await this.list();
        const queryLower = query.toLowerCase();

        return all.filter(aspect =>
            aspect.name.toLowerCase().includes(queryLower) ||
            aspect.metadata.description?.toLowerCase().includes(queryLower) ||
            aspect.metadata.tags?.some(tag => tag.toLowerCase().includes(queryLower))
        );
    }

    /**
     * Realizar health checks en todos los aspectos
     */
    private async performHealthChecks(): Promise<void> {
        const aspects = await this.list();

        for (const aspect of aspects) {
            if (!aspect.endpoints.health) continue;

            try {
                const response = await fetch(aspect.endpoints.health, {
                    method: 'GET',
                    signal: AbortSignal.timeout(5000),
                });

                const newStatus = response.ok ? 'active' : 'degraded';

                if (aspect.status !== newStatus) {
                    await this.update(aspect.name, aspect.version, {
                        metadata: { lastHealthCheck: new Date().toISOString() },
                    });

                    // Actualizar status directamente
                    const key = `${ASPECT_KEY_PREFIX}${aspect.name}:${aspect.version}`;
                    const data = await this.redis.get(key);
                    if (data) {
                        const updated = JSON.parse(data);
                        updated.status = newStatus;
                        updated.metadata.lastHealthCheck = new Date().toISOString();
                        await this.redis.set(key, JSON.stringify(updated));
                    }
                }
            } catch {
                // Marcar como inactivo si no responde
                const key = `${ASPECT_KEY_PREFIX}${aspect.name}:${aspect.version}`;
                const data = await this.redis.get(key);
                if (data) {
                    const updated = JSON.parse(data);
                    updated.status = 'inactive';
                    updated.metadata.lastHealthCheck = new Date().toISOString();
                    await this.redis.set(key, JSON.stringify(updated));
                }
            }
        }
    }

    /**
     * Detener el registro
     */
    async shutdown(): Promise<void> {
        if (this.healthCheckTimer) {
            clearInterval(this.healthCheckTimer);
        }
    }
}
