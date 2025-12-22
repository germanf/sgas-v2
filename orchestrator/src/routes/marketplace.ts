/**
 * SGAS Orchestrator - Marketplace Routes
 * 
 * Proxy y utilidades para integración con el Marketplace.
 */

import { Router, Request, Response, NextFunction } from 'express';
import axios from 'axios';
import { config } from '../config/index.js';
import { AppErrors } from '../middleware/error-handler.js';

const router = Router();

/**
 * GET /api/marketplace/aspects
 * Listar aspectos del Marketplace
 */
router.get('/aspects', async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { q, tags, page, limit } = req.query;

        const response = await axios.get(`${config.marketplace.url}/api/aspects`, {
            params: { q, tags, page, limit },
            timeout: 10000,
        });

        res.json(response.data);
    } catch (error) {
        if (axios.isAxiosError(error) && error.code === 'ECONNREFUSED') {
            return next(AppErrors.badRequest('Marketplace no disponible'));
        }
        next(error);
    }
});

/**
 * GET /api/marketplace/aspects/:name
 * Obtener detalle de un aspecto del Marketplace
 */
router.get('/aspects/:name', async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { name } = req.params;

        const response = await axios.get(`${config.marketplace.url}/api/aspects/${name}`, {
            timeout: 10000,
        });

        res.json(response.data);
    } catch (error) {
        if (axios.isAxiosError(error)) {
            if (error.response?.status === 404) {
                return next(AppErrors.notFound(`Aspecto "${name}" en Marketplace`));
            }
        }
        next(error);
    }
});

/**
 * GET /api/marketplace/aspects/:name/:version
 * Obtener versión específica
 */
router.get('/aspects/:name/:version', async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { name, version } = req.params;

        const response = await axios.get(
            `${config.marketplace.url}/api/aspects/${name}/${version}`,
            { timeout: 10000 }
        );

        res.json(response.data);
    } catch (error) {
        if (axios.isAxiosError(error)) {
            if (error.response?.status === 404) {
                return next(AppErrors.notFound(`Aspecto "${name}@${version}" en Marketplace`));
            }
        }
        next(error);
    }
});

/**
 * POST /api/marketplace/install
 * Iniciar instalación de un aspecto
 */
router.post('/install', async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { aspectName, version, mode = 'container' } = req.body;

        if (!aspectName) {
            throw AppErrors.badRequest('Se requiere aspectName');
        }

        // Verificar que el aspecto existe en el Marketplace
        const aspectResponse = await axios.get(
            `${config.marketplace.url}/api/aspects/${aspectName}/${version || 'latest'}`,
            { timeout: 10000 }
        );

        const aspect = aspectResponse.data;

        // Publicar evento de instalación
        await req.eventBus.publish('marketplace.install.requested', {
            aspectName,
            version: aspect.version,
            mode,
            userId: req.user?.id,
            artifactUrl: aspect.artifactUrl,
        });

        res.status(202).json({
            success: true,
            message: 'Instalación iniciada',
            aspect: {
                name: aspect.name,
                version: aspect.version,
            },
            instructions: mode === 'container'
                ? {
                    helm: `helm install ${aspectName} ${aspect.helmChart}`,
                    docker: `docker pull ${aspect.artifactUrl}`,
                }
                : {
                    cli: `sgas install ${aspect.owner}/${aspectName}@${aspect.version}`,
                },
        });
    } catch (error) {
        if (axios.isAxiosError(error)) {
            if (error.response?.status === 404) {
                return next(AppErrors.notFound('Aspecto en Marketplace'));
            }
        }
        next(error);
    }
});

/**
 * GET /api/marketplace/featured
 * Aspectos destacados
 */
router.get('/featured', async (req: Request, res: Response, next: NextFunction) => {
    try {
        const response = await axios.get(`${config.marketplace.url}/api/featured`, {
            timeout: 10000,
        });

        res.json(response.data);
    } catch (error) {
        // Si Marketplace no está disponible, devolver lista vacía
        if (axios.isAxiosError(error) && error.code === 'ECONNREFUSED') {
            return res.json({ success: true, items: [] });
        }
        next(error);
    }
});

/**
 * GET /api/marketplace/categories
 * Categorías disponibles
 */
router.get('/categories', async (req: Request, res: Response, next: NextFunction) => {
    try {
        const response = await axios.get(`${config.marketplace.url}/api/categories`, {
            timeout: 10000,
        });

        res.json(response.data);
    } catch (error) {
        if (axios.isAxiosError(error) && error.code === 'ECONNREFUSED') {
            return res.json({
                success: true,
                categories: [
                    { id: 'auth', name: 'Autenticación', count: 0 },
                    { id: 'ui', name: 'Interfaz de Usuario', count: 0 },
                    { id: 'data', name: 'Datos y Almacenamiento', count: 0 },
                    { id: 'communication', name: 'Comunicación', count: 0 },
                    { id: 'observability', name: 'Observabilidad', count: 0 },
                ],
            });
        }
        next(error);
    }
});

export { router as marketplaceRouter };
