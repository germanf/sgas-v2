/**
 * SGAS Marketplace BFF (Backend for Frontend)
 * 
 * Node.js - Solo agregación y proxy. NO contiene lógica de negocio.
 * La lógica de negocio está en marketplace/backend-dotnet
 */

import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import axios, { AxiosError } from 'axios';
import { Redis } from 'ioredis';
import { createLogger, format, transports } from 'winston';

const app = express();
const PORT = Number(process.env.PORT) || 3010;
const BACKEND_URL =
    process.env.MARKETPLACE_BACKEND_URL ||
    process.env.BACKEND_URL ||
    'http://marketplace-backend:8080';
const REDIS_URL = process.env.REDIS_URL || 'redis://redis:6379';

// Logger
const logger = createLogger({
    level: process.env.LOG_LEVEL || 'info',
    format: format.combine(format.timestamp(), format.json()),
    transports: [new transports.Console()],
});

// Redis for caching
const redis = new Redis(REDIS_URL);

// Middleware
app.use(helmet());
app.use(cors());
app.use(compression());
app.use(express.json());
app.use(rateLimit({
    windowMs: 60 * 1000,
    max: 100,
}));

// Health check
app.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'marketplace-bff' });
});

// Cache middleware
const cacheMiddleware = (ttl: number) => async (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET') return next();

    const key = `cache:${req.originalUrl}`;
    try {
        const cached = await redis.get(key);
        if (cached) {
            res.setHeader('X-Cache', 'HIT');
            return res.json(JSON.parse(cached));
        }
    } catch (err) {
        logger.warn('Cache error', { error: err });
    }

    // Store original send
    const originalJson = res.json.bind(res);
    res.json = (data: any) => {
        redis.setex(key, ttl, JSON.stringify(data)).catch(() => { });
        res.setHeader('X-Cache', 'MISS');
        return originalJson(data);
    };

    next();
};

// ============================================
// Proxy to Backend (.NET)
// ============================================

// List aspects (cached for 1 minute)
app.get('/api/aspects', cacheMiddleware(60), async (req: Request, res: Response) => {
    try {
        const response = await axios.get(`${BACKEND_URL}/api/aspects`, {
            params: req.query,
            headers: { Authorization: req.headers.authorization || '' },
        });
        res.json(response.data);
    } catch (error) {
        handleError(error, res);
    }
});

// Search aspects (cached for 30 seconds)
app.get('/api/aspects/search', cacheMiddleware(30), async (req: Request, res: Response) => {
    try {
        const response = await axios.get(`${BACKEND_URL}/api/aspects/search`, {
            params: req.query,
            headers: { Authorization: req.headers.authorization || '' },
        });
        res.json(response.data);
    } catch (error) {
        handleError(error, res);
    }
});

// Get aspect detail (cached for 5 minutes)
app.get('/api/aspects/:name', cacheMiddleware(300), async (req: Request, res: Response) => {
    try {
        const response = await axios.get(`${BACKEND_URL}/api/aspects/${req.params.name}`, {
            headers: { Authorization: req.headers.authorization || '' },
        });
        res.json(response.data);
    } catch (error) {
        handleError(error, res);
    }
});

// Get aspect version
app.get('/api/aspects/:name/:version', cacheMiddleware(300), async (req: Request, res: Response) => {
    try {
        const response = await axios.get(
            `${BACKEND_URL}/api/aspects/${req.params.name}/${req.params.version}`,
            { headers: { Authorization: req.headers.authorization || '' } }
        );
        res.json(response.data);
    } catch (error) {
        handleError(error, res);
    }
});

// Publish aspect (no cache, proxy directly)
app.post('/api/aspects/publish', async (req: Request, res: Response) => {
    try {
        const response = await axios.post(`${BACKEND_URL}/api/aspects/publish`, req.body, {
            headers: {
                Authorization: req.headers.authorization || '',
                'Content-Type': req.headers['content-type'] || 'application/json',
            },
        });

        // Invalidate cache
        const keys = await redis.keys('cache:*/api/aspects*');
        if (keys.length) await redis.del(...keys);

        res.status(response.status).json(response.data);
    } catch (error) {
        handleError(error, res);
    }
});

// Download artifact (stream directly)
app.get('/api/aspects/:name/:version/download', async (req: Request, res: Response) => {
    try {
        const response = await axios.get(
            `${BACKEND_URL}/api/aspects/${req.params.name}/${req.params.version}/download`,
            {
                responseType: 'stream',
                headers: { Authorization: req.headers.authorization || '' },
            }
        );

        res.setHeader('Content-Type', response.headers['content-type']);
        res.setHeader('Content-Disposition', response.headers['content-disposition']);
        response.data.pipe(res);
    } catch (error) {
        handleError(error, res);
    }
});

// ============================================
// Aggregation endpoints
// ============================================

// Homepage data (aggregate multiple calls)
app.get('/api/home', cacheMiddleware(60), async (req: Request, res: Response) => {
    try {
        const [featured, recent, popular] = await Promise.all([
            axios.get(`${BACKEND_URL}/api/aspects?featured=true&limit=6`),
            axios.get(`${BACKEND_URL}/api/aspects?sort=createdAt&order=desc&limit=10`),
            axios.get(`${BACKEND_URL}/api/aspects?sort=downloads&order=desc&limit=10`),
        ]);

        res.json({
            featured: featured.data.data,
            recent: recent.data.data,
            popular: popular.data.data,
        });
    } catch (error) {
        handleError(error, res);
    }
});

// Error handler
function handleError(error: unknown, res: Response) {
    if (axios.isAxiosError(error)) {
        const axiosError = error as AxiosError;
        const status = axiosError.response?.status || 500;
        const data = axiosError.response?.data || { error: 'Backend error' };
        logger.error('Backend error', { status, data });
        return res.status(status).json(data);
    }

    logger.error('Unexpected error', { error });
    res.status(500).json({ error: 'Internal server error' });
}

// Start server
app.listen(PORT, () => {
    logger.info(`Marketplace BFF listening on port ${PORT}`);
});
