/**
 * SGAS Orchestrator - Entry Point
 * 
 * Principio: El Orchestrator es un gateway técnico, NO contiene lógica de negocio.
 * Solo se encarga de:
 * - Routing
 * - Event dispatch/subscription
 * - WebSocket/SSE
 * - Seguridad (auth, tokens, rate-limit)
 * - Registro y descubrimiento de aspectos
 */

import express from 'express';
import { createServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import { rateLimit } from 'express-rate-limit';

import { config } from './config/index.js';
import { logger } from './utils/logger.js';
import { EventBus } from './services/event-bus.js';
import { AspectRegistry } from './services/aspect-registry.js';
import { WebSocketManager } from './services/websocket-manager.js';
import { RedisClient } from './services/redis-client.js';
import { TOONParser } from './services/toon-parser.js';
import { CachedTOONParser } from './services/contract-cache.js';
import { AuthMiddleware } from './middleware/auth.js';
import { errorHandler } from './middleware/error-handler.js';
import { mcpValidationMiddleware, mcpErrorHandler } from './middleware/mcp-validation.js';
import { metricsMiddleware, metricsEndpoint } from './middleware/metrics.js';
import { mcpMetricsMiddleware } from './middleware/mcp-metrics.js';
import path from 'path';
import { fileURLToPath } from 'url';
import * as fs from 'fs/promises';

// Routes
import { aspectsRouter } from './routes/aspects.js';
import { eventsRouter } from './routes/events.js';
import { healthRouter } from './routes/health.js';
import { proxyRouter } from './routes/proxy.js';
import { marketplaceRouter } from './routes/marketplace.js';

async function bootstrap(): Promise<void> {
    logger.info('🚀 Iniciando SGAS Orchestrator...');

    // Base directory for resolving paths without import.meta
    const baseDir = path.resolve(process.cwd());

    // Initialize services
    const redis = new RedisClient(config.redis.url);
    await redis.connect();
    logger.info('✅ Redis conectado');

    const eventBus = new EventBus(config.rabbitmq.url);
    await eventBus.connect();
    logger.info('✅ RabbitMQ conectado');

    const aspectRegistry = new AspectRegistry(redis);
    await aspectRegistry.initialize();
    logger.info('✅ Registro de aspectos inicializado');

    // Initialize TOON Parser with caching for performance
    const toonParser = new CachedTOONParser({
        ttlSeconds: config.cache?.contractTTL ?? 3600,
        maxSize: config.cache?.maxContracts ?? 10000
    });
    try {
        const authContractPath = path.resolve(baseDir, '../docs/contracts/core/auth.toon');
        const systemContractPath = path.resolve(baseDir, '../docs/contracts/core/system.toon');

        const authContent = await fs.readFile(authContractPath, 'utf-8');
        const systemContent = await fs.readFile(systemContractPath, 'utf-8');

        const authContracts = toonParser.parseContractFile(authContent);
        const systemContracts = toonParser.parseContractFile(systemContent);

        toonParser.registerContracts(authContracts);
        toonParser.registerContracts(systemContracts);

        const contractKeys = toonParser.listContracts();
        logger.info(`✅ Contratos MCP cargados: ${contractKeys.length} eventos (con cache)`);
        contractKeys.forEach(key => {
            logger.debug(`   📋 ${key}`);
        });

        // Log cache configuration
        const cacheStats = toonParser.getCacheStats();
        logger.info(`📊 Cache configurado: TTL=${cacheStats.ttlSeconds}s, Max=${cacheStats.maxSize} contracts`);
    } catch (err) {
        logger.error('❌ Error al cargar contratos TOON:', err);
        process.exit(1);
    }

    // Create Express app
    const app = express();
    const httpServer = createServer(app);

    // Socket.IO for real-time events
    const io = new SocketIOServer(httpServer, {
        cors: {
            origin: config.cors.origins,
            methods: ['GET', 'POST'],
            credentials: true,
        },
        transports: ['websocket', 'polling'],
    });

    const wsManager = new WebSocketManager(io, eventBus);
    wsManager.initialize();
    logger.info('✅ WebSocket inicializado');

    // Middleware
    app.use(helmet({
        contentSecurityPolicy: false, // Disable for development
    }));
    app.use(compression());
    app.use(cors({
        origin: config.cors.origins,
        credentials: true,
    }));
    app.use(express.json({ limit: '10mb' }));
    app.use(express.urlencoded({ extended: true }));
    app.use(cookieParser());
    app.use(morgan('combined', { stream: { write: (msg) => logger.http(msg.trim()) } }));
    app.use(metricsMiddleware);
    app.use(mcpMetricsMiddleware);

    // MCP Validation middleware
    app.use(mcpValidationMiddleware(toonParser));

    // Rate limiting
    const limiter = rateLimit({
        windowMs: config.rateLimit.windowMs,
        max: config.rateLimit.max,
        message: { error: 'Demasiadas solicitudes, intente de nuevo más tarde' },
        standardHeaders: true,
        legacyHeaders: false,
    });
    app.use(limiter);

    // Auth middleware initialization
    const authMiddleware = new AuthMiddleware(config.keycloak);
    await authMiddleware.initialize();
    logger.info('✅ Auth middleware inicializado');

    // Inject services into request
    app.use((req, res, next) => {
        req.eventBus = eventBus;
        req.aspectRegistry = aspectRegistry;
        req.redis = redis;
        req.wsManager = wsManager;
        (req as any).toonParser = toonParser;
        next();
    });

    // Routes
    app.use('/health', healthRouter);
    app.get('/metrics', metricsEndpoint);
    app.use('/api/aspects', authMiddleware.optional(), aspectsRouter);
    app.use('/api/events', authMiddleware.required(), eventsRouter);
    app.use('/api/proxy', authMiddleware.required(), proxyRouter);
    app.use('/api/marketplace', authMiddleware.optional(), marketplaceRouter);

    // MCP Error handler
    app.use(mcpErrorHandler);

    // Error handler
    app.use(errorHandler);

    // Periodic cache metrics reporting
    setInterval(() => {
        const cacheStats = toonParser.getCacheStats();
        logger.debug(`📊 Cache Stats: Hits=${cacheStats.hits}, Misses=${cacheStats.misses}, HitRate=${cacheStats.hitRate}, Size=${cacheStats.size}/${cacheStats.maxSize}`);
    }, 60000); // Every minute

    // Start server
    httpServer.listen(config.port, () => {
        logger.info(`
╔════════════════════════════════════════════════════════════╗
║                    SGAS ORCHESTRATOR                       ║
║                                                            ║
║  🌐 HTTP Server:    http://localhost:${config.port}                ║
║  🔌 WebSocket:      ws://localhost:${config.port}                  ║
║  📊 Metrics:        http://localhost:${config.port}/metrics        ║
║  ❤️  Health:        http://localhost:${config.port}/health         ║
║                                                            ║
║  Principio: La plataforma orquesta, los aspectos ejecutan  ║
╚════════════════════════════════════════════════════════════╝
    `);
    });

    // Graceful shutdown
    const shutdown = async (signal: string) => {
        logger.info(`📴 ${signal} recibido. Cerrando gracefully...`);

        httpServer.close(() => {
            logger.info('HTTP server cerrado');
        });

        await eventBus.disconnect();
        await redis.disconnect();

        logger.info('✅ Shutdown completado');
        process.exit(0);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
}

// Type extensions for Express
declare global {
    namespace Express {
        interface Request {
            eventBus: EventBus;
            aspectRegistry: AspectRegistry;
            redis: RedisClient;
            wsManager: WebSocketManager;
            toonParser?: CachedTOONParser;
            user?: {
                id: string;
                username: string;
                email: string;
                roles: string[];
            };
        }
    }
}

bootstrap().catch((error) => {
    logger.error('Error fatal al iniciar el orchestrator:', error);
    process.exit(1);
});
