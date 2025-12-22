/**
 * SGAS Orchestrator - Auth Middleware (Keycloak)
 */

import { Request, Response, NextFunction } from 'express';
import * as jose from 'jose';
import { logger } from '../utils/logger.js';

interface KeycloakConfig {
    url: string;
    realm: string;
    clientId: string;
    clientSecret: string;
    issuer: string;
    jwksUri: string;
}

export class AuthMiddleware {
    private config: KeycloakConfig;
    private jwks: jose.JWTVerifyGetKey | null = null;

    constructor(config: KeycloakConfig) {
        this.config = config;
    }

    async initialize(): Promise<void> {
        try {
            this.jwks = jose.createRemoteJWKSet(new URL(this.config.jwksUri));
            logger.info('Auth middleware inicializado con Keycloak');
        } catch (error) {
            logger.warn('No se pudo conectar a Keycloak, usando modo desarrollo');
        }
    }

    /**
     * Middleware que requiere autenticación
     */
    required() {
        return async (req: Request, res: Response, next: NextFunction) => {
            try {
                const token = this.extractToken(req);

                if (!token) {
                    return res.status(401).json({
                        error: 'No autorizado',
                        message: 'Token de acceso requerido'
                    });
                }

                const user = await this.verifyToken(token);
                req.user = user;
                next();
            } catch (error) {
                logger.debug('Error de autenticación:', error);
                return res.status(401).json({
                    error: 'No autorizado',
                    message: 'Token inválido o expirado'
                });
            }
        };
    }

    /**
     * Middleware opcional (no bloquea si no hay token)
     */
    optional() {
        return async (req: Request, res: Response, next: NextFunction) => {
            try {
                const token = this.extractToken(req);

                if (token) {
                    const user = await this.verifyToken(token);
                    req.user = user;
                }

                next();
            } catch (error) {
                // Continuar sin usuario autenticado
                next();
            }
        };
    }

    /**
     * Middleware que requiere roles específicos
     */
    requireRoles(...roles: string[]) {
        return async (req: Request, res: Response, next: NextFunction) => {
            try {
                const token = this.extractToken(req);

                if (!token) {
                    return res.status(401).json({
                        error: 'No autorizado',
                        message: 'Token de acceso requerido'
                    });
                }

                const user = await this.verifyToken(token);

                const hasRole = roles.some(role => user.roles.includes(role));
                if (!hasRole) {
                    return res.status(403).json({
                        error: 'Prohibido',
                        message: `Se requiere uno de los roles: ${roles.join(', ')}`
                    });
                }

                req.user = user;
                next();
            } catch (error) {
                return res.status(401).json({
                    error: 'No autorizado',
                    message: 'Token inválido o expirado'
                });
            }
        };
    }

    /**
     * Extraer token del header Authorization o cookies
     */
    private extractToken(req: Request): string | null {
        // Header Authorization: Bearer <token>
        const authHeader = req.headers.authorization;
        if (authHeader?.startsWith('Bearer ')) {
            return authHeader.substring(7);
        }

        // Cookie
        if (req.cookies?.access_token) {
            return req.cookies.access_token;
        }

        return null;
    }

    /**
     * Verificar y decodificar token JWT
     */
    private async verifyToken(token: string): Promise<{
        id: string;
        username: string;
        email: string;
        roles: string[];
    }> {
        // En desarrollo sin Keycloak, permitir tokens mock
        if (!this.jwks) {
            return this.mockVerify(token);
        }

        const { payload } = await jose.jwtVerify(token, this.jwks, {
            issuer: this.config.issuer,
            audience: this.config.clientId,
        });

        // Extraer roles de Keycloak
        const realmRoles = (payload.realm_access as any)?.roles || [];
        const clientRoles = (payload.resource_access as any)?.[this.config.clientId]?.roles || [];

        return {
            id: payload.sub as string,
            username: payload.preferred_username as string || payload.sub as string,
            email: payload.email as string,
            roles: [...realmRoles, ...clientRoles],
        };
    }

    /**
     * Verificación mock para desarrollo
     */
    private mockVerify(token: string): {
        id: string;
        username: string;
        email: string;
        roles: string[];
    } {
        // Aceptar cualquier token en desarrollo
        logger.debug('Usando verificación mock (sin Keycloak)');

        try {
            // Intentar decodificar JWT sin verificar firma
            const parts = token.split('.');
            if (parts.length === 3) {
                const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString());
                return {
                    id: payload.sub || 'dev-user',
                    username: payload.preferred_username || 'developer',
                    email: payload.email || 'dev@sgas.local',
                    roles: payload.realm_access?.roles || ['admin', 'publisher', 'consumer'],
                };
            }
        } catch {
            // Ignorar errores de parsing
        }

        // Usuario de desarrollo por defecto
        return {
            id: 'dev-user-001',
            username: 'developer',
            email: 'developer@sgas.local',
            roles: ['admin', 'publisher', 'consumer'],
        };
    }
}
