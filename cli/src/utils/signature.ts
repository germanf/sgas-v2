/**
 * SGAS CLI - Signature Service
 * 
 * Firma y verificación de artefactos con claves SSH.
 */

import { exec } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';
import * as crypto from 'crypto';

const execAsync = promisify(exec);

export class SignatureService {
    private tempDir: string;

    constructor() {
        this.tempDir = path.join(os.tmpdir(), 'sgas-signatures');
    }

    /**
     * Firmar un archivo con clave SSH
     */
    async signFile(filePath: string, privateKeyPath: string): Promise<string> {
        await fs.mkdir(this.tempDir, { recursive: true });

        const sigPath = path.join(this.tempDir, `${path.basename(filePath)}.sig`);

        try {
            // Usar ssh-keygen para firmar
            await execAsync(
                `ssh-keygen -Y sign -f "${privateKeyPath}" -n sgas-aspect "${filePath}"`
            );

            // La firma se guarda en filePath.sig
            const originalSigPath = `${filePath}.sig`;
            const signature = await fs.readFile(originalSigPath, 'utf-8');

            // Limpiar archivo de firma temporal
            await fs.unlink(originalSigPath);

            return signature;
        } catch (error) {
            throw new Error(`Error firmando archivo: ${error}`);
        }
    }

    /**
     * Verificar firma de archivo con clave pública SSH
     */
    async verifyFile(
        filePath: string,
        signaturePath: string,
        publicKeyPath: string
    ): Promise<boolean> {
        try {
            // Crear archivo de allowed signers temporal
            const allowedSigners = await this.createAllowedSignersFile(publicKeyPath);

            await execAsync(
                `ssh-keygen -Y verify -f "${allowedSigners}" -I sgas-aspect -n sgas-aspect -s "${signaturePath}" < "${filePath}"`
            );

            // Limpiar temporal
            await fs.unlink(allowedSigners);

            return true;
        } catch {
            return false;
        }
    }

    /**
     * Verificar firma de buffer
     */
    async verifyBuffer(
        data: Buffer,
        signature: string,
        publicKey: string
    ): Promise<boolean> {
        await fs.mkdir(this.tempDir, { recursive: true });

        const tempFile = path.join(this.tempDir, `verify-${crypto.randomUUID()}`);
        const tempSig = `${tempFile}.sig`;
        const tempKey = `${tempFile}.pub`;
        const tempAllowed = `${tempFile}.allowed`;

        try {
            // Escribir archivos temporales
            await fs.writeFile(tempFile, data);
            await fs.writeFile(tempSig, signature);
            await fs.writeFile(tempKey, publicKey);

            // Crear allowed signers
            await fs.writeFile(tempAllowed, `sgas-aspect ${publicKey}`);

            await execAsync(
                `ssh-keygen -Y verify -f "${tempAllowed}" -I sgas-aspect -n sgas-aspect -s "${tempSig}" < "${tempFile}"`
            );

            return true;
        } catch {
            return false;
        } finally {
            // Limpiar temporales
            await Promise.all([
                fs.unlink(tempFile).catch(() => { }),
                fs.unlink(tempSig).catch(() => { }),
                fs.unlink(tempKey).catch(() => { }),
                fs.unlink(tempAllowed).catch(() => { }),
            ]);
        }
    }

    /**
     * Calcular hash SHA256 de un archivo
     */
    async hashFile(filePath: string): Promise<string> {
        const content = await fs.readFile(filePath);
        return crypto.createHash('sha256').update(content).digest('hex');
    }

    /**
     * Crear archivo de allowed signers temporal
     */
    private async createAllowedSignersFile(publicKeyPath: string): Promise<string> {
        const publicKey = await fs.readFile(publicKeyPath, 'utf-8');
        const allowedPath = path.join(this.tempDir, `allowed-signers-${Date.now()}`);

        await fs.writeFile(allowedPath, `sgas-aspect ${publicKey.trim()}`);

        return allowedPath;
    }

    /**
     * Generar firma en JSON (alternativa sin ssh-keygen)
     */
    async signJSON(data: object, privateKeyPath: string): Promise<{
        data: object;
        signature: string;
        signedAt: string;
    }> {
        const jsonString = JSON.stringify(data, null, 2);
        const tempFile = path.join(this.tempDir, `sign-${crypto.randomUUID()}.json`);

        await fs.mkdir(this.tempDir, { recursive: true });
        await fs.writeFile(tempFile, jsonString);

        const signature = await this.signFile(tempFile, privateKeyPath);

        await fs.unlink(tempFile);

        return {
            data,
            signature,
            signedAt: new Date().toISOString(),
        };
    }
}
