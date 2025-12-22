/**
 * SGAS CLI - Install Command
 * 
 * Instala un aspecto desde el Marketplace.
 */

import { Command, Flags, Args } from '@oclif/core';
import * as fs from 'fs/promises';
import * as path from 'path';
import chalk from 'chalk';
import { Listr } from 'listr2';
import axios from 'axios';
import * as tar from 'tar';
import { ConfigStore } from '../utils/config-store.js';
import { SignatureService } from '../utils/signature.js';

export default class Install extends Command {
    static description = 'Instalar un aspecto desde el Marketplace de SGAS';

    static examples = [
        '$ sgas install owner/login-ui@1.0.0',
        '$ sgas install login-ui',
        '$ sgas install owner/login-ui --global',
    ];

    static args = {
        aspect: Args.string({
            description: 'Aspecto a instalar (owner/name@version)',
            required: true,
        }),
    };

    static flags = {
        global: Flags.boolean({
            char: 'g',
            description: 'Instalar globalmente',
            default: false,
        }),
        output: Flags.string({
            char: 'o',
            description: 'Directorio de salida',
        }),
        'skip-verify': Flags.boolean({
            description: 'Omitir verificación de firma (no recomendado)',
            default: false,
        }),
        dev: Flags.boolean({
            description: 'Incluir dependencias de desarrollo',
            default: false,
        }),
    };

    async run(): Promise<void> {
        const { args, flags } = await this.parse(Install);
        const config = new ConfigStore();

        // Parsear aspecto (owner/name@version)
        const parsed = this.parseAspectRef(args.aspect);
        const server = config.get('auth.server') || 'http://localhost:3010';

        this.log(chalk.blue(`\n📦 Instalando ${parsed.owner}/${parsed.name}@${parsed.version || 'latest'}\n`));

        const tasks = new Listr([
            {
                title: 'Buscando aspecto en Marketplace',
                task: async (ctx, task) => {
                    try {
                        const url = `${server}/api/aspects/${parsed.name}${parsed.version ? `/${parsed.version}` : ''}`;
                        const response = await axios.get(url);
                        ctx.aspectInfo = response.data;
                        task.output = `${ctx.aspectInfo.name}@${ctx.aspectInfo.version}`;
                    } catch (error) {
                        if (axios.isAxiosError(error) && error.response?.status === 404) {
                            throw new Error(`Aspecto "${parsed.name}" no encontrado`);
                        }
                        throw error;
                    }
                },
                options: { persistentOutput: true },
            },
            {
                title: 'Descargando aspecto',
                task: async (ctx, task) => {
                    const downloadUrl = ctx.aspectInfo.artifactUrl;

                    const response = await axios.get(downloadUrl, {
                        responseType: 'arraybuffer',
                        onDownloadProgress: (progress) => {
                            if (progress.total) {
                                const percent = Math.round((progress.loaded / progress.total) * 100);
                                task.output = `${percent}%`;
                            }
                        },
                    });

                    ctx.artifactBuffer = Buffer.from(response.data);
                    ctx.signatureUrl = ctx.aspectInfo.signatureUrl;
                },
            },
            {
                title: 'Verificando firma',
                skip: () => flags['skip-verify'] ? 'Verificación omitida' : false,
                task: async (ctx, task) => {
                    if (!ctx.signatureUrl) {
                        task.skip('Sin firma disponible');
                        return;
                    }

                    // Descargar firma y clave pública
                    const [sigResponse, keyResponse] = await Promise.all([
                        axios.get(ctx.signatureUrl),
                        axios.get(`${server}/api/keys/${ctx.aspectInfo.author}`),
                    ]);

                    const signature = new SignatureService();
                    const valid = await signature.verifyBuffer(
                        ctx.artifactBuffer,
                        sigResponse.data,
                        keyResponse.data.publicKey
                    );

                    if (!valid) {
                        throw new Error('La firma del aspecto no es válida. El paquete puede haber sido modificado.');
                    }

                    task.output = chalk.green('✓ Firma válida');
                },
                options: { persistentOutput: true },
            },
            {
                title: 'Extrayendo archivos',
                task: async (ctx) => {
                    const outputDir = flags.output || path.join(
                        process.cwd(),
                        flags.global ? 'sgas_modules' : 'node_modules/.sgas',
                        ctx.aspectInfo.name
                    );

                    await fs.mkdir(outputDir, { recursive: true });

                    // Escribir buffer a archivo temporal
                    const tempPath = path.join(outputDir, '.temp.tar.gz');
                    await fs.writeFile(tempPath, ctx.artifactBuffer);

                    // Extraer
                    await tar.extract({
                        file: tempPath,
                        cwd: outputDir,
                    });

                    // Limpiar temporal
                    await fs.unlink(tempPath);

                    ctx.outputDir = outputDir;
                },
            },
            {
                title: 'Registrando aspecto',
                task: async (ctx) => {
                    // Agregar a sgas.lock.json
                    const lockPath = path.join(process.cwd(), 'sgas.lock.json');
                    let lock: Record<string, any> = {};

                    try {
                        const content = await fs.readFile(lockPath, 'utf-8');
                        lock = JSON.parse(content);
                    } catch {
                        // No existe, crear nuevo
                    }

                    lock[ctx.aspectInfo.name] = {
                        version: ctx.aspectInfo.version,
                        resolved: ctx.aspectInfo.artifactUrl,
                        integrity: ctx.aspectInfo.checksum,
                        installedAt: new Date().toISOString(),
                    };

                    await fs.writeFile(lockPath, JSON.stringify(lock, null, 2));
                },
            },
        ]);

        try {
            const ctx = await tasks.run();

            this.log(chalk.green('\n✅ Aspecto instalado exitosamente!\n'));
            this.log(`  Ubicación: ${chalk.cyan(ctx.outputDir)}`);
            this.log(`  Versión: ${chalk.cyan(ctx.aspectInfo.version)}\n`);

            // Mostrar instrucciones post-instalación si existen
            if (ctx.aspectInfo.postInstall) {
                this.log(chalk.yellow('📝 Instrucciones post-instalación:'));
                this.log(ctx.aspectInfo.postInstall);
                this.log('');
            }
        } catch (error) {
            this.error(`Error instalando: ${error}`);
        }
    }

    private parseAspectRef(ref: string): { owner?: string; name: string; version?: string } {
        // Formato: owner/name@version, name@version, o name
        const versionMatch = ref.match(/@(.+)$/);
        const version = versionMatch ? versionMatch[1] : undefined;
        const nameWithOwner = versionMatch ? ref.replace(/@.+$/, '') : ref;

        if (nameWithOwner.includes('/')) {
            const [owner, name] = nameWithOwner.split('/');
            return { owner, name, version };
        }

        return { name: nameWithOwner, version };
    }
}
