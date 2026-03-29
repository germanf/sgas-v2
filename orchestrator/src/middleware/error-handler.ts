/**
 * SGAS Orchestrator - Error Handler Middleware
 */

import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger.js';
import { ZodError } from 'zod';

export interface AppError extends Error {
    statusCode?: number;
    code?: string;
    details?: unknown;
}

export function errorHandler(
    err: AppError,
    req: Request,
    res: Response,
    next: NextFunction
): void {
    // Log del error
    logger.error('Error en request:', {
        error: err.message,
        stack: err.stack,
        path: req.path,
        method: req.method,
    });

    // Errores de validación Zod
    if (err instanceof ZodError) {
        res.status(400).json({
            error: 'Error de validación',
            code: 'VALIDATION_ERROR',
            details: err.errors.map(e => ({
                path: e.path.join('.'),
                message: e.message,
            })),
        });
        return;
    }

    // Errores con código de estado personalizado
    const statusCode = err.statusCode || 500;
    const code = err.code || 'INTERNAL_ERROR';

    res.status(statusCode).json({
        error: err.message || 'Error interno del servidor',
        code,
        ...((typeof err.details !== 'undefined') ? { details: err.details } : {}),
        ...((process.env.NODE_ENV === 'development' && err.stack) ? { stack: err.stack } : {}),
    });
}

/**
 * Crear error con código de estado
 */
export function createError(
    message: string,
    statusCode: number = 500,
    code?: string,
    details?: unknown
): AppError {
    const error = new Error(message) as AppError;
    error.statusCode = statusCode;
    error.code = code;
    error.details = details;
    return error;
}

/**
 * Errores comunes
 */
export const AppErrors = {
    notFound: (resource: string) =>
        createError(`${resource} no encontrado`, 404, 'NOT_FOUND'),

    badRequest: (message: string, details?: unknown) =>
        createError(message, 400, 'BAD_REQUEST', details),

    unauthorized: (message: string = 'No autorizado') =>
        createError(message, 401, 'UNAUTHORIZED'),

    forbidden: (message: string = 'Acceso denegado') =>
        createError(message, 403, 'FORBIDDEN'),

    conflict: (message: string) =>
        createError(message, 409, 'CONFLICT'),

    internal: (message: string = 'Error interno') =>
        createError(message, 500, 'INTERNAL_ERROR'),
};
