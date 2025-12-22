/**
 * SGAS Orchestrator - Event Bus (RabbitMQ)
 * 
 * Servicio para publicar y consumir eventos del bus de mensajes.
 * El Orchestrator actúa como intermediario, NO procesa lógica de negocio.
 */

import amqp, { Channel, ChannelModel, ConsumeMessage } from 'amqplib';
import { EventEmitter } from 'events';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../utils/logger.js';

export interface SGASEvent {
    id: string;
    type: string;
    source: string;
    timestamp: string;
    correlationId?: string;
    causationId?: string;
    payload: unknown;
    metadata?: Record<string, unknown>;
}

export interface EventHandler {
    (event: SGASEvent): Promise<void>;
}

export class EventBus extends EventEmitter {
    private connection: ChannelModel | null = null;
    private channel: Channel | null = null;
    private readonly url: string;
    private readonly exchangeName = 'sgas.events';
    private readonly deadLetterExchange = 'sgas.events.dlx';
    private subscriptions: Map<string, string> = new Map();

    constructor(url: string) {
        super();
        this.url = url;
    }

    async connect(): Promise<void> {
        try {
            this.connection = await amqp.connect(this.url);
            this.channel = await this.connection.createChannel();

            // Configurar exchanges
            await this.channel.assertExchange(this.exchangeName, 'topic', { durable: true });
            await this.channel.assertExchange(this.deadLetterExchange, 'topic', { durable: true });

            // Dead letter queue
            await this.channel.assertQueue('sgas.events.dead-letter', {
                durable: true,
            });
            await this.channel.bindQueue('sgas.events.dead-letter', this.deadLetterExchange, '#');

            this.connection.on('error', (err) => {
                logger.error('RabbitMQ connection error:', err);
                this.emit('error', err);
            });

            this.connection.on('close', () => {
                logger.warn('RabbitMQ connection closed');
                this.emit('close');
            });

            logger.info('EventBus conectado a RabbitMQ');
        } catch (error) {
            logger.error('Error conectando a RabbitMQ:', error);
            throw error;
        }
    }

    async disconnect(): Promise<void> {
        try {
            if (this.channel) {
                await this.channel.close();
            }
            if (this.connection) {
                await this.connection.close();
            }
            logger.info('EventBus desconectado');
        } catch (error) {
            logger.error('Error desconectando EventBus:', error);
        }
    }

    /**
     * Publicar un evento al bus
     */
    async publish(eventType: string, payload: unknown, options?: {
        correlationId?: string;
        causationId?: string;
        source?: string;
        metadata?: Record<string, unknown>;
    }): Promise<SGASEvent> {
        if (!this.channel) {
            throw new Error('EventBus no está conectado');
        }

        const event: SGASEvent = {
            id: uuidv4(),
            type: eventType,
            source: options?.source || 'orchestrator',
            timestamp: new Date().toISOString(),
            correlationId: options?.correlationId || uuidv4(),
            causationId: options?.causationId,
            payload,
            metadata: options?.metadata,
        };

        const routingKey = eventType.replace(/\./g, '-');

        this.channel.publish(
            this.exchangeName,
            eventType,
            Buffer.from(JSON.stringify(event)),
            {
                persistent: true,
                messageId: event.id,
                correlationId: event.correlationId,
                timestamp: Date.now(),
                contentType: 'application/json',
                headers: {
                    'x-event-type': event.type,
                    'x-source': event.source,
                },
            }
        );

        logger.debug(`Evento publicado: ${eventType}`, { eventId: event.id });
        this.emit('published', event);

        return event;
    }

    /**
     * Suscribirse a un tipo de evento
     */
    async subscribe(eventPattern: string, handler: EventHandler, options?: {
        queueName?: string;
        prefetch?: number;
    }): Promise<string> {
        if (!this.channel) {
            throw new Error('EventBus no está conectado');
        }

        const queueName = options?.queueName || `sgas.orchestrator.${eventPattern.replace(/[.*#]/g, '-')}`;

        await this.channel.assertQueue(queueName, {
            durable: true,
            deadLetterExchange: this.deadLetterExchange,
            arguments: {
                'x-message-ttl': 86400000, // 24 hours
            },
        });

        await this.channel.bindQueue(queueName, this.exchangeName, eventPattern);

        if (options?.prefetch) {
            await this.channel.prefetch(options.prefetch);
        }

        await this.channel.consume(queueName, async (msg: ConsumeMessage | null) => {
            if (!msg) return;

            try {
                const event: SGASEvent = JSON.parse(msg.content.toString());
                logger.debug(`Evento recibido: ${event.type}`, { eventId: event.id });

                await handler(event);
                this.channel?.ack(msg);
                this.emit('processed', event);
            } catch (error) {
                logger.error('Error procesando evento:', error);
                // Requeue = false para enviar a DLX
                this.channel?.nack(msg, false, false);
                this.emit('error', error);
            }
        });

        this.subscriptions.set(eventPattern, queueName);
        logger.info(`Suscrito a eventos: ${eventPattern}`);

        return queueName;
    }

    /**
     * Cancelar suscripción
     */
    async unsubscribe(eventPattern: string): Promise<void> {
        const queueName = this.subscriptions.get(eventPattern);
        if (queueName && this.channel) {
            await this.channel.unbindQueue(queueName, this.exchangeName, eventPattern);
            this.subscriptions.delete(eventPattern);
            logger.info(`Desuscrito de eventos: ${eventPattern}`);
        }
    }

    /**
     * Verificar si está conectado
     */
    isConnected(): boolean {
        return this.connection !== null && this.channel !== null;
    }
}
