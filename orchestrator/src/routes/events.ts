/**
 * SGAS Orchestrator - Events Routes
 * 
 * API para publicar y suscribirse a eventos.
 * El Orchestrator actúa como intermediario, NO procesa lógica.
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { AppErrors } from '../middleware/error-handler.js';

const router = Router();

// Schema de validación para publicar eventos
const publishEventSchema = z.object({
    type: z.string().min(1).max(200),
    payload: z.unknown(),
    correlationId: z.string().uuid().optional(),
    metadata: z.record(z.unknown()).optional(),
});

/**
 * POST /api/events/publish
 * Publicar un evento al bus
 */
router.post('/publish', async (req: Request, res: Response, next: NextFunction) => {
    try {
        const data = publishEventSchema.parse(req.body);

        const event = await req.eventBus.publish(data.type, data.payload, {
            correlationId: data.correlationId,
            source: `api:${req.user?.username || 'anonymous'}`,
            metadata: {
                ...data.metadata,
                userId: req.user?.id,
            },
        });

        res.status(202).json({
            success: true,
            message: 'Evento publicado',
            eventId: event.id,
            correlationId: event.correlationId,
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/events/publish/batch
 * Publicar múltiples eventos
 */
router.post('/publish/batch', async (req: Request, res: Response, next: NextFunction) => {
    try {
        const events = z.array(publishEventSchema).parse(req.body);

        if (events.length > 100) {
            throw AppErrors.badRequest('Máximo 100 eventos por batch');
        }

        const correlationId = req.headers['x-correlation-id'] as string || undefined;
        const published = [];

        for (const eventData of events) {
            const event = await req.eventBus.publish(eventData.type, eventData.payload, {
                correlationId,
                source: `api:${req.user?.username || 'anonymous'}`,
                metadata: {
                    ...eventData.metadata,
                    userId: req.user?.id,
                    batchIndex: published.length,
                },
            });
            published.push({ eventId: event.id, type: event.type });
        }

        res.status(202).json({
            success: true,
            message: `${published.length} eventos publicados`,
            correlationId,
            events: published,
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/events/types
 * Listar tipos de eventos conocidos
 */
router.get('/types', async (req: Request, res: Response, next: NextFunction) => {
    try {
        // Obtener tipos de eventos de los aspectos registrados
        const aspects = await req.aspectRegistry.list();
        const eventTypes = new Set<string>();

        for (const aspect of aspects) {
            if (aspect.endpoints.events) {
                for (const event of aspect.endpoints.events) {
                    eventTypes.add(event);
                }
            }
        }

        // Agregar tipos de eventos del sistema
        const systemEvents = [
            'aspect.registered',
            'aspect.updated',
            'aspect.unregistered',
            'login.request',
            'login.response',
            'profile.created',
            'profile.updated',
            'profile.deleted',
            'notification.send',
            'notification.delivered',
            'email.send',
            'email.sent',
            'log.created',
        ];

        for (const event of systemEvents) {
            eventTypes.add(event);
        }

        res.json({
            success: true,
            count: eventTypes.size,
            types: Array.from(eventTypes).sort(),
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/events/subscribe/:pattern
 * Obtener instrucciones de suscripción WebSocket
 */
router.get('/subscribe/:pattern', async (req: Request, res: Response) => {
    const { pattern } = req.params;

    res.json({
        success: true,
        message: 'Utilice WebSocket para suscribirse a eventos',
        instructions: {
            wsUrl: `ws://${req.headers.host}`,
            steps: [
                'Conectar a WebSocket',
                'Emitir evento "authenticate" con { token: "<access_token>" }',
                `Emitir evento "subscribe" con { eventType: "${pattern}" }`,
                'Escuchar evento "event" para recibir eventos',
            ],
            example: {
                authenticate: { token: '<your-jwt-token>' },
                subscribe: { eventType: pattern },
            },
        },
    });
});

/**
 * POST /api/events/webhook
 * Recibir eventos via webhook (para integraciones externas)
 */
router.post('/webhook', async (req: Request, res: Response, next: NextFunction) => {
    try {
        // Verificar firma del webhook si está presente
        const signature = req.headers['x-webhook-signature'];
        // TODO: Implementar verificación de firma

        const data = publishEventSchema.parse(req.body);

        const event = await req.eventBus.publish(data.type, data.payload, {
            correlationId: data.correlationId,
            source: 'webhook:external',
            metadata: {
                ...data.metadata,
                webhookSource: req.headers['x-webhook-source'],
            },
        });

        res.status(202).json({
            success: true,
            eventId: event.id,
        });
    } catch (error) {
        next(error);
    }
});

export { router as eventsRouter };
