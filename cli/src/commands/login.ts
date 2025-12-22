/**
 * SGAS CLI - Login Command
 * 
 * Autenticación con el Marketplace usando OAuth2/OIDC.
 */

import { Command, Flags } from '@oclif/core';
import axios from 'axios';
import chalk from 'chalk';
import inquirer from 'inquirer';
import { ConfigStore } from '../utils/config-store.js';
import { createServer } from 'http';
import open from 'open';

export default class Login extends Command {
    static description = 'Autenticarse con el Marketplace de SGAS';

    static examples = [
        '$ sgas login',
        '$ sgas login --token <api-token>',
    ];

    static flags = {
        token: Flags.string({ description: 'Token de API (para CI/CD)' }),
        server: Flags.string({
            description: 'URL del servidor',
            default: 'http://localhost:3010',
        }),
    };

    async run(): Promise<void> {
        const { flags } = await this.parse(Login);
        const config = new ConfigStore();

        if (flags.token) {
            // Login con token de API
            await this.loginWithToken(flags.token, flags.server, config);
            return;
        }

        // Login interactivo
        const { method } = await inquirer.prompt([
            {
                type: 'list',
                name: 'method',
                message: 'Método de autenticación:',
                choices: [
                    { name: 'Navegador (OAuth2)', value: 'browser' },
                    { name: 'Usuario y contraseña', value: 'password' },
                    { name: 'Token de API', value: 'token' },
                ],
            },
        ]);

        switch (method) {
            case 'browser':
                await this.loginWithBrowser(flags.server, config);
                break;
            case 'password':
                await this.loginWithPassword(flags.server, config);
                break;
            case 'token':
                const { apiToken } = await inquirer.prompt([
                    { type: 'password', name: 'apiToken', message: 'Token de API:' },
                ]);
                await this.loginWithToken(apiToken, flags.server, config);
                break;
        }
    }

    private async loginWithToken(token: string, server: string, config: ConfigStore): Promise<void> {
        this.log(chalk.blue('🔑 Verificando token...'));

        try {
            const response = await axios.get(`${server}/api/auth/verify`, {
                headers: { Authorization: `Bearer ${token}` },
            });

            config.set('auth', {
                token,
                server,
                user: response.data,
                expiresAt: null,
            });

            this.log(chalk.green(`\n✅ Autenticado como ${response.data.username}`));
        } catch (error) {
            this.error('Token inválido o expirado');
        }
    }

    private async loginWithPassword(server: string, config: ConfigStore): Promise<void> {
        const credentials = await inquirer.prompt([
            { type: 'input', name: 'username', message: 'Usuario:' },
            { type: 'password', name: 'password', message: 'Contraseña:' },
        ]);

        this.log(chalk.blue('\n🔐 Iniciando sesión...'));

        try {
            const response = await axios.post(`${server}/api/auth/login`, credentials);

            config.set('auth', {
                token: response.data.accessToken,
                refreshToken: response.data.refreshToken,
                server,
                user: response.data.user,
                expiresAt: response.data.expiresAt,
            });

            this.log(chalk.green(`\n✅ Autenticado como ${response.data.user.username}`));
        } catch (error) {
            if (axios.isAxiosError(error) && error.response?.status === 401) {
                this.error('Credenciales inválidas');
            }
            throw error;
        }
    }

    private async loginWithBrowser(server: string, config: ConfigStore): Promise<void> {
        const callbackPort = 8400;
        const callbackUrl = `http://localhost:${callbackPort}/callback`;

        // URL de autorización OAuth2
        const authUrl = new URL(`${server}/oauth/authorize`);
        authUrl.searchParams.set('response_type', 'code');
        authUrl.searchParams.set('client_id', 'sgas-cli');
        authUrl.searchParams.set('redirect_uri', callbackUrl);
        authUrl.searchParams.set('scope', 'openid profile email');

        this.log(chalk.blue('\n🌐 Abriendo navegador para autenticación...'));

        // Crear servidor temporal para recibir callback
        const tokenPromise = new Promise<{ token: string; user: any }>((resolve, reject) => {
            const server = createServer(async (req, res) => {
                const url = new URL(req.url!, `http://localhost:${callbackPort}`);

                if (url.pathname === '/callback') {
                    const code = url.searchParams.get('code');

                    if (code) {
                        try {
                            // Intercambiar código por token
                            const tokenResponse = await axios.post(`${server}/oauth/token`, {
                                grant_type: 'authorization_code',
                                code,
                                redirect_uri: callbackUrl,
                                client_id: 'sgas-cli',
                            });

                            res.writeHead(200, { 'Content-Type': 'text/html' });
                            res.end('<html><body><h1>¡Autenticación exitosa!</h1><p>Puede cerrar esta ventana.</p></body></html>');

                            server.close();
                            resolve({
                                token: tokenResponse.data.access_token,
                                user: tokenResponse.data.user,
                            });
                        } catch (error) {
                            res.writeHead(500);
                            res.end('Error de autenticación');
                            server.close();
                            reject(error);
                        }
                    } else {
                        const error = url.searchParams.get('error');
                        res.writeHead(400);
                        res.end(`Error: ${error}`);
                        server.close();
                        reject(new Error(error || 'Autenticación cancelada'));
                    }
                }
            });

            server.listen(callbackPort);
            setTimeout(() => {
                server.close();
                reject(new Error('Timeout de autenticación'));
            }, 120000);
        });

        // Abrir navegador
        await open(authUrl.toString());

        try {
            const { token, user } = await tokenPromise;

            config.set('auth', {
                token,
                server,
                user,
                expiresAt: null,
            });

            this.log(chalk.green(`\n✅ Autenticado como ${user?.username || 'usuario'}`));
        } catch (error) {
            this.error(`Autenticación fallida: ${error}`);
        }
    }
}
