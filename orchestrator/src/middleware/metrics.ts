/**
 * SGAS Orchestrator - Metrics Middleware (Prometheus)
 */

import { Request, Response, NextFunction } from 'express';
import promClient from 'prom-client';

// Crear registro de métricas
const register = new promClient.Registry();

// Métricas por defecto de Node.js
promClient.collectDefaultMetrics({ register });

// Contador de requests HTTP
const httpRequestsTotal = new promClient.Counter({
    name: 'sgas_http_requests_total',
    help: 'Total de requests HTTP',
    labelNames: ['method', 'route', 'status_code'],
    registers: [register],
});

// Histograma de duración de requests
const httpRequestDuration = new promClient.Histogram({
    name: 'sgas_http_request_duration_seconds',
    help: 'Duración de requests HTTP en segundos',
    labelNames: ['method', 'route', 'status_code'],
    buckets: [0.001, 0.005, 0.015, 0.05, 0.1, 0.5, 1, 5],
    registers: [register],
});

// Gauge de conexiones WebSocket activas
export const wsConnectionsGauge = new promClient.Gauge({
    name: 'sgas_websocket_connections_active',
    help: 'Conexiones WebSocket activas',
    registers: [register],
});

// Contador de eventos publicados
export const eventsPublishedTotal = new promClient.Counter({
    name: 'sgas_events_published_total',
    help: 'Total de eventos publicados',
    labelNames: ['event_type'],
    registers: [register],
});

// Contador de eventos consumidos
export const eventsConsumedTotal = new promClient.Counter({
    name: 'sgas_events_consumed_total',
    help: 'Total de eventos consumidos',
    labelNames: ['event_type'],
    registers: [register],
});

// Gauge de aspectos registrados
export const aspectsRegisteredGauge = new promClient.Gauge({
    name: 'sgas_aspects_registered',
    help: 'Número de aspectos registrados',
    labelNames: ['type', 'status'],
    registers: [register],
});

/**
 * Middleware para capturar métricas de requests
 */
export function metricsMiddleware(
    req: Request,
    res: Response,
    next: NextFunction
): void {
    const start = process.hrtime.bigint();

    res.on('finish', () => {
        const duration = Number(process.hrtime.bigint() - start) / 1e9;
        const route = req.route?.path || req.path;
        const labels = {
            method: req.method,
            route,
            status_code: res.statusCode.toString(),
        };

        httpRequestsTotal.inc(labels);
        httpRequestDuration.observe(labels, duration);
    });

    next();
}

/**
 * Endpoint para exponer métricas
 */
export async function metricsEndpoint(
    req: Request,
    res: Response
): Promise<void> {
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
}
