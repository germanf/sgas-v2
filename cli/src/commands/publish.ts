/**
 * SGAS CLI - Publish Command
 * 
 * Publica un aspecto al Marketplace con firma SSH.
 */

import { Command, Flags } from '@oclif/core';
import * as fs from 'fs/promises';
import * as path from 'path';
import chalk from 'chalk';
import { Listr } from 'listr2';
import axios from 'axios';
import * as tar from 'tar';
import { exec } from 'child_process';
import { promisify } from 'util';
import { ConfigStore } from '../utils/config-store.js';
import { SignatureService } from '../utils/signature.js';
import { TOONContractValidator } from '../utils/toon-validator.js';

const execAsync = promisify(exec);

interface AspectManifest {
    name: string;
    version: string;
    type: string;
    description?: string;
    author?: string;
    license?: string;
    events?: {
        publishes?: string[];
        subscribes?: string[];
    };
    endpoints?: {
        api?: string;
        ui?: string;
    };
    dependencies?: string[];
    tags?: string[];
}

export default class Publish extends Command {
    static description = 'Publicar un aspecto al Marketplace de SGAS';

    static examples = [
        '$ sgas publish',
        '$ sgas publish --sign',
        '$ sgas publish ./mi-aspecto --sign --key my-key',
    ];

    static args = {
        path: {
            name: 'path',
            description: 'Ruta al proyecto del aspecto',
            required: false,
            default: '.',
        },
    };

    static flags = {
        sign: Flags.boolean({
            char: 's',
            description: 'Firmar el aspecto con clave SSH',
            default: true,
        }),
        key: Flags.string({
            char: 'k',
            description: 'Nombre de la clave SSH a usar',
        }),
        tag: Flags.string({
            char: 't',
            description: 'Tag adicional para esta versión',
            multiple: true,
        }),
        draft: Flags.boolean({
            description: 'Publicar como borrador (sin aprobar)',
            default: false,
        }),
        'dry-run': Flags.boolean({
            description: 'Simular publicación sin subir',
            default: false,
        }),
    };

    async run(): Promise<void> {
        const { args, flags } = await this.parse(Publish);
        const config = new ConfigStore();

        // Verificar autenticación
        const auth = config.get('auth');
        if (!auth?.token) {
            this.error('Debe iniciar sesión primero. Ejecute: sgas login');
        }

        const projectPath = path.resolve(args.path);
        const manifestPath = path.join(projectPath, 'sgas.json');

        // Leer manifest
        let manifest: AspectManifest;
        try {
            const content = await fs.readFile(manifestPath, 'utf-8');
            manifest = JSON.parse(content);
        } catch {
            this.error(`No se encontró sgas.json en ${projectPath}`);
        }

        this.log(chalk.blue(`\n📦 Publicando ${manifest.name}@${manifest.version}\n`));

        // Tareas de publicación
        const tasks = new Listr([
            {
                title: 'Validando proyecto',
                task: async (ctx, task) => {
                    // Verificar campos requeridos
                    if (!manifest.name) throw new Error('Falta campo "name" en sgas.json');
                    if (!manifest.version) throw new Error('Falta campo "version" en sgas.json');
                    if (!manifest.type) throw new Error('Falta campo "type" en sgas.json');

                    // Validar versión semver
                    const semverRegex = /^\d+\.\d+\.\d+(-[a-zA-Z0-9.]+)?$/;
                    if (!semverRegex.test(manifest.version)) {
                        throw new Error('La versión debe seguir formato semver (ej: 1.0.0)');
                    }

                    task.output = `${manifest.name}@${manifest.version} (${manifest.type})`;
                },
                options: { persistentOutput: true },
            },
            {
                title: 'Validando contratos TOON',
                task: async (ctx, task) => {
                    const validator = new TOONContractValidator();
                    const result = validator.validateAspect(projectPath);

                    if (result.hasErrors) {
                        const errorDetails = result.errors
                            .map(e => `  ❌ ${e.contract}: ${e.message}`)
                            .join('\n');
                        throw new Error(`Contratos inválidos:\n${errorDetails}`);
                    }

                    ctx.contractsValidation = result;
                    
                    let output = `${result.contractsFound} contrato(s) validado(s)`;
                    if (result.hasWarnings) {
                        output += ` (⚠️  ${result.warnings.length} warning(s))`;
                    }
                    task.output = output;
                },
                options: { persistentOutput: true },
            },
            {
                title: 'Empaquetando aspecto',
                task: async (ctx) => {
                    const tarPath = path.join(projectPath, `${manifest.name}-${manifest.version}.tar.gz`);

                    // Crear tarball excluyendo archivos innecesarios
                    await tar.create(
                        {
                            gzip: true,
                            file: tarPath,
                            cwd: projectPath,
                            filter: (path) => {
                                // Excluir node_modules, dist, etc.
                                const excludes = ['node_modules', '.git', 'dist', 'bin', 'obj', '.env'];
                                return !excludes.some(exc => path.includes(exc));
                            },
                        },
                        ['.']
                    );

                    ctx.tarPath = tarPath;
                    ctx.tarSize = (await fs.stat(tarPath)).size;
                },
            },
            {
                title: 'Calculando checksum',
                task: async (ctx) => {
                    const { stdout } = await execAsync(`certutil -hashfile "${ctx.tarPath}" SHA256`);
                    const lines = stdout.split('\n');
                    ctx.checksum = lines[1]?.trim().replace(/\s/g, '');
                },
            },
            {
                title: 'Firmando con clave SSH',
                enabled: () => flags.sign,
                task: async (ctx, task) => {
                    const keyName = flags.key || config.get('defaultKey');
                    const keys = config.get('keys', {});
                    const keyInfo = keys[keyName];

                    if (!keyInfo) {
                        throw new Error(`Clave "${keyName}" no encontrada. Ejecute: sgas keygen`);
                    }

                    const signature = new SignatureService();
                    ctx.signature = await signature.signFile(ctx.tarPath, keyInfo.privatePath);
                    task.output = `Firmado con ${keyName}`;
                },
                options: { persistentOutput: true },
            },
            {
                title: 'Subiendo al Marketplace',
                skip: () => flags['dry-run'] ? 'Modo dry-run' : false,
                task: async (ctx, task) => {
                    const formData = new FormData();
                    const tarBuffer = await fs.readFile(ctx.tarPath);
                    formData.append('artifact', new Blob([tarBuffer]), `${manifest.name}-${manifest.version}.tar.gz`);
                    formData.append('manifest', JSON.stringify(manifest));
                    formData.append('checksum', ctx.checksum);
                    formData.append('draft', flags.draft.toString());

                    if (ctx.signature) {
                        formData.append('signature', ctx.signature);
                    }

                    if (flags.tag) {
                        formData.append('tags', JSON.stringify(flags.tag));
                    }

                    const response = await axios.post(
                        `${auth.server}/api/aspects/publish`,
                        formData,
                        {
                            headers: {
                                Authorization: `Bearer ${auth.token}`,
                                'Content-Type': 'multipart/form-data',
                            },
                        }
                    );

                    ctx.publishResult = response.data;
                    task.output = `Publicado: ${response.data.url || 'OK'}`;
                },
                options: { persistentOutput: true },
            },
            {
                title: 'Limpiando archivos temporales',
                task: async (ctx) => {
                    await fs.unlink(ctx.tarPath);
                },
            },
        ]);

        try {
            const ctx = await tasks.run();

            this.log(chalk.green('\n✅ Aspecto publicado exitosamente!\n'));

            if (!flags['dry-run'] && ctx.publishResult) {
                this.log(`  URL: ${chalk.cyan(ctx.publishResult.url || `${auth.server}/aspects/${manifest.name}`)}`);
                this.log(`  Versión: ${chalk.cyan(manifest.version)}`);
                this.log(`  Checksum: ${chalk.dim(ctx.checksum)}`);

                if (flags.draft) {
                    this.log(chalk.yellow('\n  ⚠️  Publicado como borrador. Apruebe desde el Marketplace.'));
                }
            }

            // Mostrar detalles de validación de contratos
            if (ctx.contractsValidation) {
                this.log(chalk.blue('\n📋 Contratos TOON:'));
                ctx.contractsValidation.contracts.forEach(c => {
                    this.log(`  ✅ ${c.name} v${c.version} (${c.events} eventos)`);
                });
                
                if (ctx.contractsValidation.hasWarnings) {
                    this.log(chalk.yellow('\n  ⚠️  Warnings:'));
                    ctx.contractsValidation.warnings.forEach(w => {
                        this.log(`    - ${w.contract}: ${w.message}`);
                    });
                }
            }

            this.log(`\n  Instalar: ${chalk.cyan(`sgas install ${manifest.author || 'owner'}/${manifest.name}@${manifest.version}`)}\n`);
        } catch (error) {
            this.error(`Error publicando: ${error}`);
        }
    }
}
