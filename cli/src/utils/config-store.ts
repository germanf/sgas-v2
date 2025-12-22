/**
 * SGAS CLI - Config Store
 * 
 * Almacena configuración del CLI de forma persistente.
 */

import Conf from 'conf';
import * as path from 'path';
import * as os from 'os';

interface Config {
    auth?: {
        token: string;
        refreshToken?: string;
        server: string;
        user?: {
            id: string;
            username: string;
            email: string;
            roles: string[];
        };
        expiresAt?: string | null;
    };
    keys?: Record<string, {
        type: string;
        privatePath: string;
        publicPath: string;
        comment: string;
        createdAt: string;
    }>;
    defaultKey?: string;
    servers?: Record<string, {
        url: string;
        name: string;
    }>;
    preferences?: {
        color: boolean;
        json: boolean;
    };
}

export class ConfigStore {
    private conf: Conf<Config>;

    constructor() {
        this.conf = new Conf<Config>({
            projectName: 'sgas',
            cwd: path.join(os.homedir(), '.sgas'),
            encryptionKey: 'sgas-cli-encryption-key-v1', // En producción, usar algo más seguro
        });
    }

    get<K extends keyof Config>(key: K): Config[K];
    get<T>(key: string, defaultValue: T): T;
    get<T>(key: string, defaultValue?: T): T | undefined {
        return this.conf.get(key, defaultValue) as T;
    }

    set<K extends keyof Config>(key: K, value: Config[K]): void;
    set(key: string, value: unknown): void;
    set(key: string, value: unknown): void {
        this.conf.set(key, value);
    }

    delete<K extends keyof Config>(key: K): void {
        this.conf.delete(key);
    }

    has<K extends keyof Config>(key: K): boolean {
        return this.conf.has(key);
    }

    clear(): void {
        this.conf.clear();
    }

    get path(): string {
        return this.conf.path;
    }

    /**
     * Verificar si el usuario está autenticado
     */
    isAuthenticated(): boolean {
        const auth = this.get('auth');
        if (!auth?.token) return false;

        // Verificar expiración si existe
        if (auth.expiresAt) {
            return new Date(auth.expiresAt) > new Date();
        }

        return true;
    }

    /**
     * Obtener token de acceso
     */
    getToken(): string | null {
        const auth = this.get('auth');
        return auth?.token || null;
    }

    /**
     * Obtener servidor actual
     */
    getServer(): string {
        const auth = this.get('auth');
        return auth?.server || 'http://localhost:3010';
    }

    /**
     * Obtener usuario actual
     */
    getUser(): Config['auth']['user'] | null {
        const auth = this.get('auth');
        return auth?.user || null;
    }
}
