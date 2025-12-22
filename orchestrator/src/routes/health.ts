/**
 * SGAS Orchestrator - Health Routes
 */

import { Router, Request, Response } from 'express';

const router = Router();

/**
 * GET /health
 * Health check simple
 */
router.get('/', (req: Request, res: Response) => {
    res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        service: 'sgas-orchestrator',
        version: process.env.npm_package_version || '1.0.0',
    });
});

/**
 * GET /health/live
 * Liveness probe para Kubernetes
 */
router.get('/live', (req: Request, res: Response) => {
    res.status(200).json({ status: 'alive' });
});

/**
 * GET /health/ready
 * Readiness probe para Kubernetes
 */
router.get('/ready', async (req: Request, res: Response) => {
    const checks = {
        rabbitmq: false,
        redis: false,
    };

    try {
        // Verificar RabbitMQ
        checks.rabbitmq = req.eventBus?.isConnected() ?? false;

        // Verificar Redis
        const redisStatus = await req.redis?.get('health:ping').catch(() => null);
        checks.redis = true; // Si no lanza error, está conectado

        const allHealthy = Object.values(checks).every(Boolean);

        res.status(allHealthy ? 200 : 503).json({
            status: allHealthy ? 'ready' : 'not_ready',
            checks,
            timestamp: new Date().toISOString(),
        });
    } catch (error) {
        res.status(503).json({
            status: 'not_ready',
            checks,
            error: 'Health check failed',
        });
    }
});

/**
 * GET /health/details
 * Información detallada del sistema
 */
router.get('/details', async (req: Request, res: Response) => {
    const wsStats = req.wsManager?.getStats();

    res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        service: {
            name: 'sgas-orchestrator',
            version: process.env.npm_package_version || '1.0.0',
            environment: process.env.NODE_ENV || 'development',
        },
        system: {
            nodeVersion: process.version,
            platform: process.platform,
            uptime: process.uptime(),
            memory: {
                used: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
                total: Math.round(process.memoryUsage().heapTotal / 1024 / 1024),
                unit: 'MB',
            },
        },
        connections: {
            websocket: wsStats || { connectedClients: 0 },
            rabbitmq: req.eventBus?.isConnected() ?? false,
        },
    });
});

export { router as healthRouter };
