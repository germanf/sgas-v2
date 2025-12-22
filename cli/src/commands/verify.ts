/**
 * SGAS CLI - Verify Command
 * 
 * Verifica la firma de un aspecto.
 */

import { Command, Args, Flags } from '@oclif/core';
import * as fs from 'fs/promises';
import * as path from 'path';
import chalk from 'chalk';
import axios from 'axios';
import { ConfigStore } from '../utils/config-store.js';
import { SignatureService } from '../utils/signature.js';

export default class Verify extends Command {
    static description = 'Verificar la firma de un aspecto o archivo';

    static examples = [
        '$ sgas verify owner/login-ui@1.0.0',
        '$ sgas verify ./mi-aspecto.tar.gz --signature ./mi-aspecto.sig',
        '$ sgas verify ./sgas.json --key ~/.sgas/keys/my-key.pub',
    ];

    static args = {
        target: Args.string({
            description: 'Aspecto o archivo a verificar',
            required: true,
        }),
    };

    static flags = {
        signature: Flags.string({
            char: 's',
            description: 'Archivo de firma (para archivos locales)',
        }),
        key: Flags.string({
            char: 'k',
            description: 'Clave pública para verificación',
        }),
        json: Flags.boolean({
            description: 'Salida en formato JSON',
            default: false,
        }),
    };

    async run(): Promise<void> {
        const { args, flags } = await this.parse(Verify);
        const config = new ConfigStore();

        const isLocalFile = await this.isLocalFile(args.target);

        if (isLocalFile) {
            await this.verifyLocalFile(args.target, flags);
        } else {
            await this.verifyRemoteAspect(args.target, flags, config);
        }
    }

    private async isLocalFile(target: string): Promise<boolean> {
        try {
            await fs.access(target);
            return true;
        } catch {
            return false;
        }
    }

    private async verifyLocalFile(
        filePath: string,
        flags: { signature?: string; key?: string; json: boolean }
    ): Promise<void> {
        if (!flags.signature) {
            this.error('Se requiere --signature para verificar archivos locales');
        }

        if (!flags.key) {
            this.error('Se requiere --key para verificar archivos locales');
        }

        this.log(chalk.blue(`\n🔍 Verificando ${path.basename(filePath)}...\n`));

        try {
            const fileBuffer = await fs.readFile(filePath);
            const signatureBuffer = await fs.readFile(flags.signature);
            const publicKey = await fs.readFile(flags.key, 'utf-8');

            const signature = new SignatureService();
            const valid = await signature.verifyBuffer(
                fileBuffer,
                signatureBuffer.toString(),
                publicKey
            );

            const result = {
                file: filePath,
                signature: flags.signature,
                key: flags.key,
                valid,
                verifiedAt: new Date().toISOString(),
            };

            if (flags.json) {
                this.log(JSON.stringify(result, null, 2));
            } else {
                if (valid) {
                    this.log(chalk.green('✅ Firma válida\n'));
                    this.log(`  Archivo: ${chalk.cyan(filePath)}`);
                    this.log(`  Firma: ${chalk.cyan(flags.signature)}`);
                    this.log(`  Clave: ${chalk.cyan(flags.key)}\n`);
                } else {
                    this.log(chalk.red('❌ Firma inválida\n'));
                    this.log(chalk.yellow('  El archivo puede haber sido modificado.'));
                    this.log(chalk.yellow('  No instale este aspecto.\n'));
                    this.exit(1);
                }
            }
        } catch (error) {
            this.error(`Error verificando: ${error}`);
        }
    }

    private async verifyRemoteAspect(
        aspectRef: string,
        flags: { json: boolean },
        config: ConfigStore
    ): Promise<void> {
        const server = config.get('auth.server') || 'http://localhost:3010';

        // Parsear referencia
        const parsed = this.parseAspectRef(aspectRef);

        this.log(chalk.blue(`\n🔍 Verificando ${parsed.name}@${parsed.version || 'latest'}...\n`));

        try {
            // Obtener información del aspecto
            const url = `${server}/api/aspects/${parsed.name}${parsed.version ? `/${parsed.version}` : ''}`;
            const response = await axios.get(url);
            const aspectInfo = response.data;

            // Verificar que tiene firma
            if (!aspectInfo.signatureUrl || !aspectInfo.signerPublicKey) {
                if (flags.json) {
                    this.log(JSON.stringify({
                        aspect: aspectRef,
                        signed: false,
                        message: 'Sin firma'
                    }));
                } else {
                    this.log(chalk.yellow('⚠️  Este aspecto no está firmado.\n'));
                    this.log(chalk.dim('  Considere contactar al autor para solicitar firmado.'));
                }
                return;
            }

            // Descargar y verificar
            const [artifact, sig] = await Promise.all([
                axios.get(aspectInfo.artifactUrl, { responseType: 'arraybuffer' }),
                axios.get(aspectInfo.signatureUrl),
            ]);

            const signature = new SignatureService();
            const valid = await signature.verifyBuffer(
                Buffer.from(artifact.data),
                sig.data,
                aspectInfo.signerPublicKey
            );

            const result = {
                aspect: `${aspectInfo.name}@${aspectInfo.version}`,
                signed: true,
                valid,
                signer: aspectInfo.author,
                signedAt: aspectInfo.signedAt,
                checksum: aspectInfo.checksum,
                verifiedAt: new Date().toISOString(),
            };

            if (flags.json) {
                this.log(JSON.stringify(result, null, 2));
            } else {
                if (valid) {
                    this.log(chalk.green('✅ Firma válida\n'));
                    this.log(`  Aspecto: ${chalk.cyan(`${aspectInfo.name}@${aspectInfo.version}`)}`);
                    this.log(`  Firmante: ${chalk.cyan(aspectInfo.author)}`);
                    this.log(`  Checksum: ${chalk.dim(aspectInfo.checksum)}`);
                    this.log(`  Firmado: ${chalk.dim(aspectInfo.signedAt)}\n`);
                    this.log(chalk.green('  ✓ Es seguro instalar este aspecto.\n'));
                } else {
                    this.log(chalk.red('❌ Firma inválida\n'));
                    this.log(chalk.red('  ⚠️  El aspecto puede haber sido modificado.'));
                    this.log(chalk.red('  ⚠️  NO instale este aspecto.\n'));
                    this.exit(1);
                }
            }
        } catch (error) {
            if (axios.isAxiosError(error) && error.response?.status === 404) {
                this.error(`Aspecto "${parsed.name}" no encontrado`);
            }
            this.error(`Error verificando: ${error}`);
        }
    }

    private parseAspectRef(ref: string): { owner?: string; name: string; version?: string } {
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
