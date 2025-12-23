import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import axios, { AxiosInstance } from 'axios';

/**
 * E2E Tests - MCP Validation Cascada
 * 
 * Verificar que la validación en 3 capas funciona correctamente:
 * Capa 1 (Orchestrator): MCP headers (correlation_id, actor, issued_at)
 * Capa 2 (Service): Version compatibility
 * Capa 3 (Business): Lógica de negocio
 */

describe('E2E - MCP Validation Cascada', () => {
    let client: AxiosInstance;
    const baseURL = process.env.ORCHESTRATOR_URL || 'http://localhost:3000';

    beforeAll(() => {
        client = axios.create({
            baseURL,
            validateStatus: () => true // Don't throw on any status
        });
    });

    afterAll(() => {
        // Cleanup
    });

    describe('Capa 1: Protocol Validation (Orchestrator)', () => {
        it('should accept valid MCP headers', async () => {
            const response = await client.post('/api/events/validate', {
                event_name: 'login.request',
                event_version: '1',
                message: {
                    correlation_id: '550e8400-e29b-41d4-a716-446655440000',
                    issued_at: new Date().toISOString(),
                    actor: { id: 'user-123', type: 'user' },
                    payload: { email: 'test@test.com', password: 'hash' }
                }
            });

            expect(response.status).toBe(200);
            expect(response.data).toMatchObject({
                status: 'valid',
                contract: 'login.request'
            });
        });

        it('should reject missing correlation_id', async () => {
            const response = await client.post('/api/events/validate', {
                event_name: 'login.request',
                event_version: '1',
                message: {
                    // Missing correlation_id
                    issued_at: new Date().toISOString(),
                    actor: { id: 'user-123', type: 'user' },
                    payload: { email: 'test@test.com', password: 'hash' }
                }
            });

            expect(response.status).toBe(400);
            expect(response.data.error).toBe('INVALID_MCP_MESSAGE');
            expect(response.data.details).toContain(expect.stringMatching(/correlation_id/i));
        });

        it('should reject missing issued_at', async () => {
            const response = await client.post('/api/events/validate', {
                event_name: 'login.request',
                event_version: '1',
                message: {
                    correlation_id: '550e8400-e29b-41d4-a716-446655440000',
                    // Missing issued_at
                    actor: { id: 'user-123', type: 'user' },
                    payload: { email: 'test@test.com', password: 'hash' }
                }
            });

            expect(response.status).toBe(400);
            expect(response.data.error).toBe('INVALID_MCP_MESSAGE');
            expect(response.data.details).toContain(expect.stringMatching(/issued_at/i));
        });

        it('should reject missing actor', async () => {
            const response = await client.post('/api/events/validate', {
                event_name: 'login.request',
                event_version: '1',
                message: {
                    correlation_id: '550e8400-e29b-41d4-a716-446655440000',
                    issued_at: new Date().toISOString(),
                    // Missing actor
                    payload: { email: 'test@test.com', password: 'hash' }
                }
            });

            expect(response.status).toBe(400);
            expect(response.data.error).toBe('INVALID_MCP_MESSAGE');
            expect(response.data.details).toContain(expect.stringMatching(/actor/i));
        });

        it('should reject malformed actor (missing id)', async () => {
            const response = await client.post('/api/events/validate', {
                event_name: 'login.request',
                event_version: '1',
                message: {
                    correlation_id: '550e8400-e29b-41d4-a716-446655440000',
                    issued_at: new Date().toISOString(),
                    actor: { type: 'user' }, // Missing id
                    payload: { email: 'test@test.com', password: 'hash' }
                }
            });

            expect(response.status).toBe(400);
            expect(response.data.error).toBe('INVALID_MCP_MESSAGE');
        });

        it('should reject empty payload', async () => {
            const response = await client.post('/api/events/validate', {
                event_name: 'login.request',
                event_version: '1',
                message: {
                    correlation_id: '550e8400-e29b-41d4-a716-446655440000',
                    issued_at: new Date().toISOString(),
                    actor: { id: 'user-123', type: 'user' }
                    // Missing payload
                }
            });

            expect(response.status).toBe(400);
            expect(response.data.error).toBe('INVALID_MCP_MESSAGE');
        });
    });

    describe('Capa 2: Version Validation (Service)', () => {
        it('should accept supported contract version', async () => {
            const response = await client.post('/api/events/validate', {
                event_name: 'login.request',
                event_version: '1',
                message: {
                    correlation_id: '550e8400-e29b-41d4-a716-446655440000',
                    issued_at: new Date().toISOString(),
                    actor: { id: 'user-123', type: 'user' },
                    payload: { email: 'test@test.com', password: 'hash' }
                }
            });

            expect(response.status).toBe(200);
            expect(response.data.version).toBe('1');
        });

        it('should reject unsupported contract version', async () => {
            const response = await client.post('/api/events/validate', {
                event_name: 'login.request',
                event_version: '999', // Non-existent version
                message: {
                    correlation_id: '550e8400-e29b-41d4-a716-446655440000',
                    issued_at: new Date().toISOString(),
                    actor: { id: 'user-123', type: 'user' },
                    payload: { email: 'test@test.com', password: 'hash' }
                }
            });

            expect(response.status).toBe(400);
            expect(response.data.error).toContain(expect.stringMatching(/version|supported/i));
        });

        it('should reject unknown contract', async () => {
            const response = await client.post('/api/events/validate', {
                event_name: 'nonexistent.event', // Unknown contract
                event_version: '1',
                message: {
                    correlation_id: '550e8400-e29b-41d4-a716-446655440000',
                    issued_at: new Date().toISOString(),
                    actor: { id: 'user-123', type: 'user' },
                    payload: {}
                }
            });

            expect(response.status).toBe(400);
            expect(response.data.error).toContain(expect.stringMatching(/not found|unknown/i));
        });
    });

    describe('Performance: Cache Effect', () => {
        it('should validate first request with cache miss', async () => {
            const startTime = Date.now();

            const response = await client.post('/api/events/validate', {
                event_name: 'login.request',
                event_version: '1',
                message: {
                    correlation_id: '550e8400-e29b-41d4-a716-446655440000',
                    issued_at: new Date().toISOString(),
                    actor: { id: 'user-123', type: 'user' },
                    payload: { email: 'test@test.com', password: 'hash' }
                }
            });

            const duration1 = Date.now() - startTime;
            expect(response.status).toBe(200);

            // Second request should be faster (cache hit)
            const startTime2 = Date.now();

            const response2 = await client.post('/api/events/validate', {
                event_name: 'login.request',
                event_version: '1',
                message: {
                    correlation_id: '550e8400-e29b-41d4-a716-446655440001',
                    issued_at: new Date().toISOString(),
                    actor: { id: 'user-124', type: 'user' },
                    payload: { email: 'test2@test.com', password: 'hash' }
                }
            });

            const duration2 = Date.now() - startTime2;
            expect(response2.status).toBe(200);

            // Second request should be faster due to cache
            // Not a hard assertion as timing can vary, but informational
            console.log(`Request 1: ${duration1}ms (cache miss), Request 2: ${duration2}ms (cache hit)`);
        });
    });

    describe('Multi-Contract Validation', () => {
        it('should validate login.response', async () => {
            const response = await client.post('/api/events/validate', {
                event_name: 'login.response',
                event_version: '1',
                message: {
                    correlation_id: '550e8400-e29b-41d4-a716-446655440000',
                    issued_at: new Date().toISOString(),
                    actor: { id: 'service-login', type: 'service' },
                    payload: { success: true, access_token: 'token', expires_at: new Date().toISOString() }
                }
            });

            expect(response.status).toBe(200);
            expect(response.data.contract).toBe('login.response');
        });

        it('should validate user.registered', async () => {
            const response = await client.post('/api/events/validate', {
                event_name: 'user.registered',
                event_version: '1',
                message: {
                    correlation_id: '550e8400-e29b-41d4-a716-446655440000',
                    issued_at: new Date().toISOString(),
                    actor: { id: 'service-login', type: 'service' },
                    payload: { user_id: '123', email: 'new@test.com', created_at: new Date().toISOString() }
                }
            });

            expect(response.status).toBe(200);
            expect(response.data.contract).toBe('user.registered');
        });
    });

    describe('Error Reporting', () => {
        it('should provide detailed error information', async () => {
            const response = await client.post('/api/events/validate', {
                event_name: 'login.request',
                event_version: '1',
                message: {
                    // Multiple errors
                    issued_at: new Date().toISOString(),
                    actor: { type: 'user' } // Missing id
                }
            });

            expect(response.status).toBe(400);
            expect(response.data).toHaveProperty('error');
            expect(response.data).toHaveProperty('contract', 'login.request');
            expect(Array.isArray(response.data.details)).toBe(true);
        });

        it('should maintain correlation_id in error response', async () => {
            const correlationId = '550e8400-e29b-41d4-a716-446655440099';

            const response = await client.post('/api/events/validate', {
                event_name: 'login.request',
                event_version: '1',
                message: {
                    correlation_id: correlationId,
                    issued_at: new Date().toISOString(),
                    actor: { id: 'user-123', type: 'user' }
                    // Missing payload
                }
            });

            expect(response.status).toBe(400);
            // Error response should reference the correlation_id for tracing
            expect(JSON.stringify(response.data)).toContain(correlationId);
        });
    });

    describe('Stress: High Volume Requests', () => {
        it('should handle 100 parallel validation requests', async () => {
            const promises = [];

            for (let i = 0; i < 100; i++) {
                const promise = client.post('/api/events/validate', {
                    event_name: 'login.request',
                    event_version: '1',
                    message: {
                        correlation_id: `550e8400-e29b-41d4-a716-44665544${String(i).padStart(4, '0')}`,
                        issued_at: new Date().toISOString(),
                        actor: { id: `user-${i}`, type: 'user' },
                        payload: { email: `test${i}@test.com`, password: 'hash' }
                    }
                });

                promises.push(promise);
            }

            const results = await Promise.all(promises);
            const successCount = results.filter(r => r.status === 200).length;

            expect(successCount).toBe(100);
            expect(results.every(r => r.status === 200)).toBe(true);
        });
    });

    describe('Contract Discovery', () => {
        it('should list available contracts', async () => {
            const response = await client.get('/api/events/contracts');

            expect(response.status).toBe(200);
            expect(Array.isArray(response.data)).toBe(true);
            expect(response.data.length).toBeGreaterThan(0);

            // Should include known contracts
            const contractNames = response.data.map((c: any) => c.name);
            expect(contractNames).toContain(expect.stringMatching(/login\./));
        });

        it('should provide contract schema', async () => {
            const response = await client.get('/api/events/contracts/login.request?version=1');

            expect(response.status).toBe(200);
            expect(response.data).toHaveProperty('name', 'login.request');
            expect(response.data).toHaveProperty('version', 1);
            expect(response.data).toHaveProperty('fields');
        });
    });
});
