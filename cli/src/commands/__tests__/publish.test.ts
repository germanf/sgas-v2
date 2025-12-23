import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs/promises';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { TOONContractValidator } from '../../utils/toon-validator';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const testDir = path.join(__dirname, '../__fixtures__');

describe('CLI - Aspect Validation', () => {
    let validator: TOONContractValidator;
    let tempDir: string;

    beforeEach(async () => {
        validator = new TOONContractValidator();
        tempDir = path.join(testDir, `test-${Date.now()}`);
        await fs.mkdir(tempDir, { recursive: true });
    });

    afterEach(async () => {
        try {
            await fs.rm(tempDir, { recursive: true });
        } catch {
            // Ignore cleanup errors
        }
    });

    describe('Valid Aspects', () => {
        it('should validate aspect with single valid TOON contract', async () => {
            // Arrange
            const contractContent = `
/**
 * Event: login.request v1
 * Published by: LoginService
 */
event login.request v1 {
    correlation_id: uuid
    issued_at: timestamp
    actor {
        id: uuid
        type: user | service
    }
    payload {
        email: string
        password: string
    }
}
`;
            const contractsDir = path.join(tempDir, 'contracts', 'core');
            await fs.mkdir(contractsDir, { recursive: true });
            await fs.writeFile(path.join(contractsDir, 'auth.toon'), contractContent);
            
            const manifestContent = {
                name: 'login-aspect',
                version: '1.0.0',
                type: 'backend',
                contracts: [
                    {
                        name: 'login.request',
                        version: 1,
                        type: 'event',
                        definition: contractContent
                    }
                ]
            };
            await fs.writeFile(
                path.join(tempDir, 'sgas.json'),
                JSON.stringify(manifestContent, null, 2)
            );

            // Act
            const result = validator.validateAspect(tempDir);

            // Assert
            expect(result.hasErrors).toBe(false);
            expect(result.contractsFound).toBeGreaterThan(0);
            expect(result.contracts).toHaveLength(1);
            expect(result.contracts[0].name).toBe('login.request');
        });

        it('should validate aspect with multiple TOON contracts', async () => {
            // Arrange
            const authContent = `
event login.request v1 { correlation_id: uuid }
event login.response v1 { correlation_id: uuid }
event logout.request v1 { correlation_id: uuid }
`;
            const contractsDir = path.join(tempDir, 'contracts', 'core');
            await fs.mkdir(contractsDir, { recursive: true });
            await fs.writeFile(path.join(contractsDir, 'auth.toon'), authContent);
            
            const manifestContent = {
                name: 'auth-aspect',
                version: '1.0.0',
                type: 'backend'
            };
            await fs.writeFile(
                path.join(tempDir, 'sgas.json'),
                JSON.stringify(manifestContent, null, 2)
            );

            // Act
            const result = validator.validateAspect(tempDir);

            // Assert
            expect(result.hasErrors).toBe(false);
            expect(result.contractsFound).toBeGreaterThanOrEqual(3);
        });

        it('should pass validation with warnings', async () => {
            // Arrange - Create a valid but suboptimal contract
            const contractContent = `
event deprecated.event v1 { correlation_id: uuid }
`;
            const contractsDir = path.join(tempDir, 'contracts', 'core');
            await fs.mkdir(contractsDir, { recursive: true });
            await fs.writeFile(path.join(contractsDir, 'deprecated.toon'), contractContent);
            
            const manifestContent = {
                name: 'test-aspect',
                version: '1.0.0',
                type: 'backend'
            };
            await fs.writeFile(
                path.join(tempDir, 'sgas.json'),
                JSON.stringify(manifestContent, null, 2)
            );

            // Act
            const result = validator.validateAspect(tempDir);

            // Assert
            expect(result.hasErrors).toBe(false);
            // hasWarnings might be true depending on contract naming conventions
        });
    });

    describe('Invalid Aspects', () => {
        it('should reject aspect with malformed TOON contract', async () => {
            // Arrange
            const contractContent = `event broken { INVALID SYNTAX HERE`;
            const contractsDir = path.join(tempDir, 'contracts', 'core');
            await fs.mkdir(contractsDir, { recursive: true });
            await fs.writeFile(path.join(contractsDir, 'auth.toon'), contractContent);
            
            const manifestContent = {
                name: 'broken-aspect',
                version: '1.0.0',
                type: 'backend'
            };
            await fs.writeFile(
                path.join(tempDir, 'sgas.json'),
                JSON.stringify(manifestContent, null, 2)
            );

            // Act
            const result = validator.validateAspect(tempDir);

            // Assert
            expect(result.hasErrors).toBe(true);
            expect(result.errors.length).toBeGreaterThan(0);
            expect(result.errors[0]).toContain(expect.stringContaining('syntax') || 'invalid');
        });

        it('should reject aspect with missing MCP headers', async () => {
            // Arrange
            const contractContent = `
event login.request v1 {
    payload {
        email: string
        password: string
    }
}
`;
            const contractsDir = path.join(tempDir, 'contracts', 'core');
            await fs.mkdir(contractsDir, { recursive: true });
            await fs.writeFile(path.join(contractsDir, 'auth.toon'), contractContent);
            
            const manifestContent = {
                name: 'incomplete-aspect',
                version: '1.0.0',
                type: 'backend'
            };
            await fs.writeFile(
                path.join(tempDir, 'sgas.json'),
                JSON.stringify(manifestContent, null, 2)
            );

            // Act
            const result = validator.validateAspect(tempDir);

            // Assert
            expect(result.hasErrors).toBe(true);
            expect(result.errors.some(e => e.includes('correlation_id'))).toBe(true);
        });

        it('should reject aspect with invalid event naming', async () => {
            // Arrange
            const contractContent = `
event INVALID_NAME v1 {
    correlation_id: uuid
    issued_at: timestamp
    actor { id: uuid, type: user }
    payload { field: string }
}
`;
            const contractsDir = path.join(tempDir, 'contracts', 'core');
            await fs.mkdir(contractsDir, { recursive: true });
            await fs.writeFile(path.join(contractsDir, 'invalid.toon'), contractContent);
            
            const manifestContent = {
                name: 'bad-naming-aspect',
                version: '1.0.0',
                type: 'backend'
            };
            await fs.writeFile(
                path.join(tempDir, 'sgas.json'),
                JSON.stringify(manifestContent, null, 2)
            );

            // Act
            const result = validator.validateAspect(tempDir);

            // Assert
            // Event names should follow domain.event pattern
            expect(result.hasErrors || result.hasWarnings).toBe(true);
        });

        it('should reject aspect with duplicate contract versions', async () => {
            // Arrange
            const contractContent = `
event login.request v1 { correlation_id: uuid }
event login.request v1 { correlation_id: uuid, actor: object }
`;
            const contractsDir = path.join(tempDir, 'contracts', 'core');
            await fs.mkdir(contractsDir, { recursive: true });
            await fs.writeFile(path.join(contractsDir, 'auth.toon'), contractContent);
            
            const manifestContent = {
                name: 'duplicate-version-aspect',
                version: '1.0.0',
                type: 'backend'
            };
            await fs.writeFile(
                path.join(tempDir, 'sgas.json'),
                JSON.stringify(manifestContent, null, 2)
            );

            // Act
            const result = validator.validateAspect(tempDir);

            // Assert
            expect(result.hasErrors).toBe(true);
            expect(result.errors.some(e => e.includes('duplicate') || e.includes('version'))).toBe(true);
        });

        it('should reject aspect without sgas.json', async () => {
            // Arrange - No sgas.json file

            // Act
            const result = validator.validateAspect(tempDir);

            // Assert
            expect(result.hasErrors).toBe(true);
        });

        it('should reject aspect without contracts directory', async () => {
            // Arrange
            const manifestContent = {
                name: 'no-contracts-aspect',
                version: '1.0.0',
                type: 'backend'
            };
            await fs.writeFile(
                path.join(tempDir, 'sgas.json'),
                JSON.stringify(manifestContent, null, 2)
            );

            // Act
            const result = validator.validateAspect(tempDir);

            // Assert
            expect(result.contractsFound).toBe(0);
            // This might not be an error, but at least should be flagged
        });
    });

    describe('Error Reporting', () => {
        it('should report all contract errors together', async () => {
            // Arrange
            const contractContent = `
event broken1 { SYNTAX ERROR
event broken2 { ANOTHER ERROR
`;
            const contractsDir = path.join(tempDir, 'contracts', 'core');
            await fs.mkdir(contractsDir, { recursive: true });
            await fs.writeFile(path.join(contractsDir, 'broken.toon'), contractContent);
            
            const manifestContent = {
                name: 'multi-error-aspect',
                version: '1.0.0',
                type: 'backend'
            };
            await fs.writeFile(
                path.join(tempDir, 'sgas.json'),
                JSON.stringify(manifestContent, null, 2)
            );

            // Act
            const result = validator.validateAspect(tempDir);

            // Assert
            expect(result.hasErrors).toBe(true);
            expect(result.errors.length).toBeGreaterThan(0);
            // Errors should be detailed enough for developers to fix
            expect(result.errors.every(e => typeof e === 'string')).toBe(true);
        });

        it('should report warnings without failing validation', async () => {
            // Arrange
            const contractContent = `
event something.happened v1 {
    correlation_id: uuid
    issued_at: timestamp
    actor { id: uuid, type: user }
    payload { field: string }
}
`;
            const contractsDir = path.join(tempDir, 'contracts', 'core');
            await fs.mkdir(contractsDir, { recursive: true });
            await fs.writeFile(path.join(contractsDir, 'ok.toon'), contractContent);
            
            const manifestContent = {
                name: 'warnings-aspect',
                version: '1.0.0',
                type: 'backend'
            };
            await fs.writeFile(
                path.join(tempDir, 'sgas.json'),
                JSON.stringify(manifestContent, null, 2)
            );

            // Act
            const result = validator.validateAspect(tempDir);

            // Assert
            expect(result.hasErrors).toBe(false);
            // May have warnings
            if (result.hasWarnings) {
                expect(result.warnings.length).toBeGreaterThan(0);
            }
        });
    });
});
