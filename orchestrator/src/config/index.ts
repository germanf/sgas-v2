/**
 * SGAS Orchestrator - Configuration
 */

import { z } from 'zod';
import 'dotenv/config';

const envSchema = z.object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.string().transform(Number).default('3000'),

    // RabbitMQ
    RABBITMQ_URL: z.string().default('amqp://sgas:sgas_secret@localhost:5672/sgas'),

    // Redis
    REDIS_URL: z.string().default('redis://:sgas_secret@localhost:6379'),

    // PostgreSQL
    POSTGRES_URL: z.string().default('postgresql://sgas:sgas_secret@localhost:5432/sgas_main'),

    // Keycloak
    KEYCLOAK_URL: z.string().default('http://localhost:8080'),
    KEYCLOAK_REALM: z.string().default('sgas'),
    KEYCLOAK_CLIENT_ID: z.string().default('sgas-orchestrator'),
    KEYCLOAK_CLIENT_SECRET: z.string().default('orchestrator-secret-key'),

    // CORS
    CORS_ORIGINS: z.string().default('http://localhost:3030,http://localhost:3011,http://localhost:3020,http://localhost:3021'),

    // Rate Limit
    RATE_LIMIT_WINDOW_MS: z.string().transform(Number).default('60000'),
    RATE_LIMIT_MAX: z.string().transform(Number).default('100'),

    // Marketplace
    MARKETPLACE_URL: z.string().default('http://localhost:5010'),
});

const env = envSchema.parse(process.env);

export const config = {
    env: env.NODE_ENV,
    port: env.PORT,

    rabbitmq: {
        url: env.RABBITMQ_URL,
    },

    redis: {
        url: env.REDIS_URL,
    },

    postgres: {
        url: env.POSTGRES_URL,
    },

    keycloak: {
        url: env.KEYCLOAK_URL,
        realm: env.KEYCLOAK_REALM,
        clientId: env.KEYCLOAK_CLIENT_ID,
        clientSecret: env.KEYCLOAK_CLIENT_SECRET,
        issuer: `${env.KEYCLOAK_URL}/realms/${env.KEYCLOAK_REALM}`,
        jwksUri: `${env.KEYCLOAK_URL}/realms/${env.KEYCLOAK_REALM}/protocol/openid-connect/certs`,
    },

    cors: {
        origins: env.CORS_ORIGINS.split(','),
    },

    rateLimit: {
        windowMs: env.RATE_LIMIT_WINDOW_MS,
        max: env.RATE_LIMIT_MAX,
    },

    marketplace: {
        url: env.MARKETPLACE_URL,
    },

    // Cache configuration for TOON contracts
    cache: {
        contractTTL: 3600, // seconds
        maxContracts: 10000,
    },
};
