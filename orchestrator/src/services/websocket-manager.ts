/**
 * SGAS Orchestrator - WebSocket Manager
 * 
 * Gestiona conexiones WebSocket para comunicación en tiempo real.
 * Distribuye eventos a clientes suscritos.
 */

import { Server as SocketIOServer, Socket } from 'socket.io';
import { EventBus, SGASEvent } from './event-bus.js';
import { logger } from '../utils/logger.js';

interface ClientSubscription {
    socketId: string;
    userId?: string;
    eventPatterns: string[];
    joinedAt: string;
}

export class WebSocketManager {
    private io: SocketIOServer;
    private eventBus: EventBus;
    private subscriptions: Map<string, ClientSubscription> = new Map();
    private eventToSockets: Map<string, Set<string>> = new Map();

    constructor(io: SocketIOServer, eventBus: EventBus) {
        this.io = io;
        this.eventBus = eventBus;
    }

    initialize(): void {
        this.io.on('connection', (socket: Socket) => {
            this.handleConnection(socket);
        });

        // Escuchar eventos del bus y distribuir a clientes
        this.eventBus.on('published', (event: SGASEvent) => {
            this.distributeEvent(event);
        });

        logger.info('WebSocketManager inicializado');
    }

    private handleConnection(socket: Socket): void {
        const clientId = socket.id;
        logger.info(`Cliente WebSocket conectado: ${clientId}`);

        // Registrar cliente
        this.subscriptions.set(clientId, {
            socketId: clientId,
            eventPatterns: [],
            joinedAt: new Date().toISOString(),
        });

        // Autenticación
        socket.on('authenticate', async (data: { token: string }) => {
            try {
                // TODO: Validar token con Keycloak
                const subscription = this.subscriptions.get(clientId);
                if (subscription) {
                    subscription.userId = 'authenticated-user'; // Extraer del token
                    socket.emit('authenticated', { success: true });
                    logger.debug(`Cliente autenticado: ${clientId}`);
                }
            } catch (error) {
                socket.emit('authenticated', { success: false, error: 'Token inválido' });
            }
        });

        // Suscripción a eventos
        socket.on('subscribe', (data: { eventType: string }) => {
            const { eventType } = data;
            const subscription = this.subscriptions.get(clientId);

            if (subscription && !subscription.eventPatterns.includes(eventType)) {
                subscription.eventPatterns.push(eventType);

                // Mantener mapeo inverso
                if (!this.eventToSockets.has(eventType)) {
                    this.eventToSockets.set(eventType, new Set());
                }
                this.eventToSockets.get(eventType)!.add(clientId);

                socket.join(`event:${eventType}`);
                socket.emit('subscribed', { eventType, success: true });
                logger.debug(`Cliente ${clientId} suscrito a: ${eventType}`);
            }
        });

        // Cancelar suscripción
        socket.on('unsubscribe', (data: { eventType: string }) => {
            const { eventType } = data;
            const subscription = this.subscriptions.get(clientId);

            if (subscription) {
                subscription.eventPatterns = subscription.eventPatterns.filter(
                    p => p !== eventType
                );

                this.eventToSockets.get(eventType)?.delete(clientId);
                socket.leave(`event:${eventType}`);
                socket.emit('unsubscribed', { eventType, success: true });
                logger.debug(`Cliente ${clientId} desuscrito de: ${eventType}`);
            }
        });

        // Publicar evento desde cliente
        socket.on('publish', async (data: { eventType: string; payload: unknown }) => {
            const subscription = this.subscriptions.get(clientId);

            if (!subscription?.userId) {
                socket.emit('error', { message: 'Debe autenticarse para publicar eventos' });
                return;
            }

            try {
                const event = await this.eventBus.publish(data.eventType, data.payload, {
                    source: `ws:${clientId}`,
                    metadata: { userId: subscription.userId },
                });

                socket.emit('published', { eventId: event.id, success: true });
            } catch (error) {
                socket.emit('error', { message: 'Error publicando evento' });
            }
        });

        // Desconexión
        socket.on('disconnect', (reason) => {
            const subscription = this.subscriptions.get(clientId);

            if (subscription) {
                // Limpiar suscripciones
                for (const pattern of subscription.eventPatterns) {
                    this.eventToSockets.get(pattern)?.delete(clientId);
                }
                this.subscriptions.delete(clientId);
            }

            logger.info(`Cliente WebSocket desconectado: ${clientId} (${reason})`);
        });

        // Ping/pong para keepalive
        socket.on('ping', () => {
            socket.emit('pong', { timestamp: Date.now() });
        });
    }

    /**
     * Distribuir evento a clientes suscritos
     */
    private distributeEvent(event: SGASEvent): void {
        // Buscar suscripciones que coincidan
        for (const [pattern, socketIds] of this.eventToSockets.entries()) {
            if (this.matchPattern(event.type, pattern)) {
                for (const socketId of socketIds) {
                    this.io.to(socketId).emit('event', event);
                }
            }
        }

        // También emitir a rooms
        this.io.to(`event:${event.type}`).emit('event', event);
    }

    /**
     * Enviar evento a un usuario específico
     */
    sendToUser(userId: string, event: SGASEvent): void {
        for (const [socketId, subscription] of this.subscriptions.entries()) {
            if (subscription.userId === userId) {
                this.io.to(socketId).emit('event', event);
            }
        }
    }

    /**
     * Broadcast a todos los clientes conectados
     */
    broadcast(event: SGASEvent): void {
        this.io.emit('event', event);
    }

    /**
     * Obtener estadísticas de conexiones
     */
    getStats(): {
        connectedClients: number;
        authenticatedClients: number;
        subscriptionCount: number;
    } {
        let authenticatedClients = 0;
        let subscriptionCount = 0;

        for (const subscription of this.subscriptions.values()) {
            if (subscription.userId) authenticatedClients++;
            subscriptionCount += subscription.eventPatterns.length;
        }

        return {
            connectedClients: this.subscriptions.size,
            authenticatedClients,
            subscriptionCount,
        };
    }

    /**
     * Verificar si un patrón coincide con un tipo de evento
     */
    private matchPattern(eventType: string, pattern: string): boolean {
        if (pattern === '#' || pattern === '*') return true;

        // Soporte básico para wildcards
        const regexPattern = pattern
            .replace(/\./g, '\\.')
            .replace(/\*/g, '[^.]+')
            .replace(/#/g, '.*');

        return new RegExp(`^${regexPattern}$`).test(eventType);
    }
}
