/**
 * SGAS Orchestrator - Proxy Routes
 * 
 * Proxy hacia los micro-backends (MBE).
 * El Orchestrator actúa como API Gateway, NO procesa lógica de negocio.
 */

import { Router, Request, Response, NextFunction } from 'express';
import axios, { AxiosError } from 'axios';
import { AppErrors } from '../middleware/error-handler.js';
import { logger } from '../utils/logger.js';

const router = Router();

/**
 * POST /api/proxy/:aspectName/*
 * Proxy genérico a cualquier aspecto registrado
 */
router.all('/:aspectName/*', async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { aspectName } = req.params;
        const path = req.params[0] || '';
        const version = req.query.__version as string || 'latest';

        // Buscar el aspecto en el registro
        let aspect;
        if (version === 'latest') {
            const versions = await req.aspectRegistry.getVersions(aspectName);
            aspect = versions.find(a => a.status === 'active') || versions[0];
        } else {
            aspect = await req.aspectRegistry.get(aspectName, version);
        }

        if (!aspect) {
            throw AppErrors.notFound(`Aspecto "${aspectName}"`);
        }

        if (aspect.status === 'inactive') {
            throw AppErrors.badRequest(`Aspecto "${aspectName}" está inactivo`);
        }

        if (!aspect.endpoints.api) {
            throw AppErrors.badRequest(`Aspecto "${aspectName}" no tiene endpoint API`);
        }

        // Construir URL destino
        const targetUrl = `${aspect.endpoints.api}/${path}`;

        // Copiar headers relevantes
        const headers: Record<string, string> = {
            'content-type': req.headers['content-type'] || 'application/json',
            'x-correlation-id': req.headers['x-correlation-id'] as string || '',
            'x-forwarded-for': req.ip || '',
            'x-forwarded-host': req.hostname,
        };

        // Pasar token de autorización
        if (req.headers.authorization) {
            headers.authorization = req.headers.authorization;
        }

        // Agregar información del usuario si está autenticado
        if (req.user) {
            headers['x-user-id'] = req.user.id;
            headers['x-user-name'] = req.user.username;
            headers['x-user-roles'] = req.user.roles.join(',');
        }

        logger.debug(`Proxy request: ${req.method} ${targetUrl}`);

        // Realizar request al MBE
        const response = await axios({
            method: req.method,
            url: targetUrl,
            headers,
            data: req.body,
            params: { ...req.query, __version: undefined },
            timeout: 30000,
            validateStatus: () => true, // Aceptar cualquier status
        });

        // Copiar headers de respuesta relevantes
        const responseHeaders = [
            'content-type',
            'x-request-id',
            'x-correlation-id',
            'x-ratelimit-remaining',
            'x-ratelimit-reset',
        ];

        for (const header of responseHeaders) {
            if (response.headers[header]) {
                res.set(header, response.headers[header]);
            }
        }

        res.status(response.status).send(response.data);
    } catch (error) {
        if (axios.isAxiosError(error)) {
            const axiosError = error as AxiosError;

            if (axiosError.code === 'ECONNREFUSED') {
                logger.error(`Aspecto no alcanzable: ${req.params.aspectName}`);
                return next(AppErrors.badRequest('Servicio no disponible temporalmente'));
            }

            if (axiosError.response) {
                res.status(axiosError.response.status).json(axiosError.response.data);
                return;
            }
        }

        next(error);
    }
});

/**
 * Rutas específicas para aspectos conocidos
 */

// Login
router.post('/login', async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { username, password } = req.body;

        // Publicar evento de login al bus
        const event = await req.eventBus.publish('login.request', {
            username,
            password: '***', // No loguear password real
            timestamp: new Date().toISOString(),
            ip: req.ip,
            userAgent: req.headers['user-agent'],
        }, {
            source: 'orchestrator:login',
        });

        // En un escenario real, esperaríamos la respuesta del MBE
        // Por ahora, respondemos con el eventId para tracking
        res.status(202).json({
            success: true,
            message: 'Solicitud de login enviada',
            correlationId: event.correlationId,
            eventId: event.id,
            instructions: 'Suscríbase a "login.response" vía WebSocket para recibir el resultado',
        });
    } catch (error) {
        next(error);
    }
});

// Profile
router.all('/profile/*', async (req: Request, res: Response, next: NextFunction) => {
    // Redirigir a proxy genérico
    req.params.aspectName = 'profile-service';
    req.params[0] = req.path.replace('/profile/', '');
    next('route');
});

export { router as proxyRouter };
