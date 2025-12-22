/**
 * SGAS Orchestrator - Aspects Routes
 * 
 * API para registro y gestión de aspectos.
 * El Orchestrator NO conoce la lógica interna de los aspectos.
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { AppErrors } from '../middleware/error-handler.js';

const router = Router();

// Schema de validación para registro de aspectos
const registerAspectSchema = z.object({
    name: z.string().min(1).max(100).regex(/^[a-z0-9-]+$/),
    version: z.string().regex(/^\d+\.\d+\.\d+/),
    type: z.enum(['backend', 'frontend', 'full']),
    endpoints: z.object({
        health: z.string().url().optional(),
        api: z.string().url().optional(),
        events: z.array(z.string()).optional(),
        ui: z.string().url().optional(),
    }),
    metadata: z.object({
        description: z.string().optional(),
        owner: z.string().optional(),
        tags: z.array(z.string()).optional(),
        dependencies: z.array(z.string()).optional(),
    }).optional(),
    config: z.record(z.unknown()).optional(),
});

/**
 * GET /api/aspects
 * Listar todos los aspectos registrados
 */
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { type, status, tags } = req.query;

        const filters: {
            type?: 'backend' | 'frontend' | 'full';
            status?: 'active' | 'inactive' | 'degraded';
            tags?: string[];
        } = {};

        if (type) filters.type = type as any;
        if (status) filters.status = status as any;
        if (tags) filters.tags = (tags as string).split(',');

        const aspects = await req.aspectRegistry.list(filters);

        res.json({
            success: true,
            count: aspects.length,
            data: aspects,
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/aspects/search
 * Buscar aspectos
 */
router.get('/search', async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { q } = req.query;

        if (!q || typeof q !== 'string') {
            throw AppErrors.badRequest('Se requiere parámetro de búsqueda "q"');
        }

        const aspects = await req.aspectRegistry.search(q);

        res.json({
            success: true,
            query: q,
            count: aspects.length,
            data: aspects,
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/aspects/:name
 * Obtener todas las versiones de un aspecto
 */
router.get('/:name', async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { name } = req.params;
        const versions = await req.aspectRegistry.getVersions(name);

        if (versions.length === 0) {
            throw AppErrors.notFound(`Aspecto "${name}"`);
        }

        res.json({
            success: true,
            name,
            versions: versions.map(v => ({
                version: v.version,
                status: v.status,
                createdAt: v.metadata.createdAt,
            })),
            latest: versions[0],
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/aspects/:name/:version
 * Obtener detalle de una versión específica
 */
router.get('/:name/:version', async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { name, version } = req.params;
        const aspect = await req.aspectRegistry.get(name, version);

        if (!aspect) {
            throw AppErrors.notFound(`Aspecto "${name}@${version}"`);
        }

        res.json({
            success: true,
            data: aspect,
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/aspects
 * Registrar un nuevo aspecto
 */
router.post('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
        const data = registerAspectSchema.parse(req.body);

        // Verificar si ya existe
        const existing = await req.aspectRegistry.get(data.name, data.version);
        if (existing) {
            throw AppErrors.conflict(`El aspecto "${data.name}@${data.version}" ya está registrado`);
        }

        const aspect = await req.aspectRegistry.register({
            ...data,
            metadata: {
                ...data.metadata,
                owner: req.user?.username || data.metadata?.owner,
            },
        });

        // Publicar evento de registro
        await req.eventBus.publish('aspect.registered', {
            aspectId: aspect.id,
            name: aspect.name,
            version: aspect.version,
            type: aspect.type,
        });

        res.status(201).json({
            success: true,
            message: 'Aspecto registrado exitosamente',
            data: aspect,
        });
    } catch (error) {
        next(error);
    }
});

/**
 * PUT /api/aspects/:name/:version
 * Actualizar un aspecto
 */
router.put('/:name/:version', async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { name, version } = req.params;
        const updates = registerAspectSchema.partial().parse(req.body);

        const aspect = await req.aspectRegistry.update(name, version, updates);

        if (!aspect) {
            throw AppErrors.notFound(`Aspecto "${name}@${version}"`);
        }

        // Publicar evento de actualización
        await req.eventBus.publish('aspect.updated', {
            aspectId: aspect.id,
            name: aspect.name,
            version: aspect.version,
            changes: Object.keys(updates),
        });

        res.json({
            success: true,
            message: 'Aspecto actualizado exitosamente',
            data: aspect,
        });
    } catch (error) {
        next(error);
    }
});

/**
 * DELETE /api/aspects/:name/:version
 * Eliminar un aspecto
 */
router.delete('/:name/:version', async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { name, version } = req.params;

        const removed = await req.aspectRegistry.unregister(name, version);

        if (!removed) {
            throw AppErrors.notFound(`Aspecto "${name}@${version}"`);
        }

        // Publicar evento de eliminación
        await req.eventBus.publish('aspect.unregistered', {
            name,
            version,
        });

        res.json({
            success: true,
            message: `Aspecto "${name}@${version}" eliminado`,
        });
    } catch (error) {
        next(error);
    }
});

export { router as aspectsRouter };
