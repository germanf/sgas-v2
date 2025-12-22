/**
 * SGAS CLI - Keygen Command
 * 
 * Genera par de claves SSH para firma de aspectos.
 */

import { Command, Flags } from '@oclif/core';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';
import { exec } from 'child_process';
import { promisify } from 'util';
import chalk from 'chalk';
import inquirer from 'inquirer';
import { ConfigStore } from '../utils/config-store.js';

const execAsync = promisify(exec);

export default class Keygen extends Command {
    static description = 'Generar par de claves SSH para firma de aspectos';

    static examples = [
        '$ sgas keygen',
        '$ sgas keygen --type ed25519',
        '$ sgas keygen --output ~/.sgas/keys/custom',
    ];

    static flags = {
        type: Flags.string({
            char: 't',
            description: 'Tipo de clave',
            options: ['ed25519', 'rsa'],
            default: 'ed25519',
        }),
        bits: Flags.integer({
            char: 'b',
            description: 'Bits para RSA (ignorado para ed25519)',
            default: 4096,
        }),
        output: Flags.string({
            char: 'o',
            description: 'Ruta de salida para las claves',
        }),
        comment: Flags.string({
            char: 'C',
            description: 'Comentario para la clave',
        }),
        passphrase: Flags.string({
            char: 'p',
            description: 'Passphrase para cifrar la clave privada',
        }),
        force: Flags.boolean({
            char: 'f',
            description: 'Sobrescribir si existe',
        }),
    };

    async run(): Promise<void> {
        const { flags } = await this.parse(Keygen);
        const config = new ConfigStore();

        // Directorio por defecto para claves
        const sgasDir = path.join(os.homedir(), '.sgas');
        const keysDir = path.join(sgasDir, 'keys');

        // Crear directorio si no existe
        await fs.mkdir(keysDir, { recursive: true, mode: 0o700 });

        // Ruta de las claves
        const keyName = flags.output
            ? path.basename(flags.output)
            : `sgas_${flags.type}`;
        const keyPath = flags.output || path.join(keysDir, keyName);
        const pubKeyPath = `${keyPath}.pub`;

        // Verificar si ya existe
        try {
            await fs.access(keyPath);
            if (!flags.force) {
                const { overwrite } = await inquirer.prompt([
                    {
                        type: 'confirm',
                        name: 'overwrite',
                        message: `La clave ${keyName} ya existe. ¿Desea sobrescribirla?`,
                        default: false,
                    },
                ]);
                if (!overwrite) {
                    this.log(chalk.yellow('Operación cancelada.'));
                    return;
                }
            }
        } catch {
            // No existe, continuar
        }

        // Solicitar passphrase si no se proporcionó
        let passphrase = flags.passphrase;
        if (!passphrase) {
            const answers = await inquirer.prompt([
                {
                    type: 'password',
                    name: 'passphrase',
                    message: 'Passphrase para cifrar la clave (dejar vacío para ninguna):',
                },
                {
                    type: 'password',
                    name: 'confirm',
                    message: 'Confirmar passphrase:',
                    when: (prev: { passphrase: string }) => prev.passphrase.length > 0,
                    validate: (input: string, prev: { passphrase: string }) =>
                        input === prev.passphrase || 'Las passphrases no coinciden',
                },
            ]);
            passphrase = answers.passphrase;
        }

        // Comentario
        const comment = flags.comment || `sgas-cli@${os.hostname()}`;

        this.log(chalk.blue('\n🔐 Generando par de claves SSH...\n'));

        try {
            // Construir comando ssh-keygen
            const args = [
                '-t', flags.type,
                '-f', keyPath,
                '-C', comment,
                '-N', passphrase || '',
            ];

            if (flags.type === 'rsa') {
                args.push('-b', flags.bits.toString());
            }

            await execAsync(`ssh-keygen ${args.map(a => `"${a}"`).join(' ')}`);

            // Establecer permisos correctos
            await fs.chmod(keyPath, 0o600);
            await fs.chmod(pubKeyPath, 0o644);

            // Leer clave pública
            const publicKey = await fs.readFile(pubKeyPath, 'utf-8');

            // Guardar en config
            config.set('keys', {
                ...config.get('keys', {}),
                [keyName]: {
                    type: flags.type,
                    privatePath: keyPath,
                    publicPath: pubKeyPath,
                    comment,
                    createdAt: new Date().toISOString(),
                },
            });

            config.set('defaultKey', keyName);

            this.log(chalk.green('✅ Par de claves generado exitosamente!\n'));
            this.log(`  Clave privada: ${chalk.cyan(keyPath)}`);
            this.log(`  Clave pública: ${chalk.cyan(pubKeyPath)}\n`);
            this.log(chalk.dim('Clave pública:'));
            this.log(chalk.dim(publicKey.trim()));
            this.log('');
            this.log(chalk.yellow('⚠️  Guarde la clave privada de forma segura.'));
            this.log(chalk.yellow('    Nunca la comparta ni la suba a un repositorio.'));
            this.log('');
            this.log(`Para registrar la clave en el Marketplace:`);
            this.log(`  ${chalk.cyan('sgas keygen register')}`);
        } catch (error) {
            this.error(`Error generando claves: ${error}`);
        }
    }
}
