import { describe, it, expect, beforeEach } from 'vitest';
import { TOONParser } from '../toon-parser';

describe('TOONParser', () => {
    let parser: TOONParser;

    beforeEach(() => {
        parser = new TOONParser();
    });

    describe('parseContractFile', () => {
        it('should parse valid TOON contract file', () => {
            const content = `
/**
 * Event: login.request v1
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
            parser.parseContractFile(content);
            const contract = parser.getContract('login.request', 1);
            
            expect(contract).toBeDefined();
            expect(contract?.name).toBe('login.request');
            expect(contract?.version).toBe(1);
        });

        it('should parse multiple contracts from file', () => {
            const content = `
event login.request v1 { correlation_id: uuid }
event login.response v1 { correlation_id: uuid }
event login.failed v1 { correlation_id: uuid }
`;
            parser.parseContractFile(content);
            const contracts = parser.listContracts();
            
            expect(contracts).toHaveLength(3);
            expect(contracts.map(c => c.name)).toContain('login.request');
            expect(contracts.map(c => c.name)).toContain('login.response');
        });

        it('should handle contracts without version', () => {
            const content = `event simple.event { field: string }`;
            
            expect(() => parser.parseContractFile(content)).not.toThrow();
        });

        it('should throw on malformed contract', () => {
            const content = `event invalid {`;
            
            expect(() => parser.parseContractFile(content)).toThrow();
        });
    });

    describe('getContract', () => {
        beforeEach(() => {
            const content = `
event login.request v1 { correlation_id: uuid }
event login.request v2 { correlation_id: uuid, actor: object }
`;
            parser.parseContractFile(content);
        });

        it('should retrieve contract by name and version', () => {
            const contract = parser.getContract('login.request', 1);
            
            expect(contract).toBeDefined();
            expect(contract?.version).toBe(1);
        });

        it('should return undefined for non-existent contract', () => {
            const contract = parser.getContract('nonexistent.event', 1);
            
            expect(contract).toBeUndefined();
        });

        it('should support multiple versions of same contract', () => {
            const v1 = parser.getContract('login.request', 1);
            const v2 = parser.getContract('login.request', 2);
            
            expect(v1).toBeDefined();
            expect(v2).toBeDefined();
            expect(v1?.version).toBe(1);
            expect(v2?.version).toBe(2);
        });
    });

    describe('validateMessage', () => {
        beforeEach(() => {
            const content = `
event login.request v1 {
    correlation_id: uuid
    issued_at: timestamp
    actor { id: uuid, type: user | service }
    payload { email: string, password: string }
}
`;
            parser.parseContractFile(content);
        });

        it('should validate correct MCP message', () => {
            const message = {
                correlation_id: '550e8400-e29b-41d4-a716-446655440000',
                issued_at: new Date().toISOString(),
                actor: { id: '123', type: 'user' },
                payload: { email: 'test@test.com', password: 'hash' }
            };

            const result = parser.validateMessage(message, 'login.request', 1);
            
            expect(result.valid).toBe(true);
            expect(result.errors).toHaveLength(0);
        });

        it('should reject message without correlation_id', () => {
            const message = {
                issued_at: new Date().toISOString(),
                actor: { id: '123', type: 'user' },
                payload: {}
            };

            const result = parser.validateMessage(message, 'login.request', 1);
            
            expect(result.valid).toBe(false);
            expect(result.errors).toContain(expect.stringContaining('correlation_id'));
        });

        it('should reject message without issued_at', () => {
            const message = {
                correlation_id: '550e8400-e29b-41d4-a716-446655440000',
                actor: { id: '123', type: 'user' },
                payload: {}
            };

            const result = parser.validateMessage(message, 'login.request', 1);
            
            expect(result.valid).toBe(false);
            expect(result.errors).toContain(expect.stringContaining('issued_at'));
        });

        it('should reject message without actor', () => {
            const message = {
                correlation_id: '550e8400-e29b-41d4-a716-446655440000',
                issued_at: new Date().toISOString(),
                payload: {}
            };

            const result = parser.validateMessage(message, 'login.request', 1);
            
            expect(result.valid).toBe(false);
            expect(result.errors).toContain(expect.stringContaining('actor'));
        });

        it('should reject message with malformed actor', () => {
            const message = {
                correlation_id: '550e8400-e29b-41d4-a716-446655440000',
                issued_at: new Date().toISOString(),
                actor: { id: '123' }, // Missing 'type'
                payload: {}
            };

            const result = parser.validateMessage(message, 'login.request', 1);
            
            expect(result.valid).toBe(false);
        });

        it('should reject message for non-existent contract', () => {
            const message = {
                correlation_id: '550e8400-e29b-41d4-a716-446655440000',
                issued_at: new Date().toISOString(),
                actor: { id: '123', type: 'user' },
                payload: {}
            };

            const result = parser.validateMessage(message, 'nonexistent.event', 1);
            
            expect(result.valid).toBe(false);
            expect(result.errors).toContain(expect.stringContaining('not found'));
        });

        it('should reject message with wrong contract version', () => {
            const message = {
                correlation_id: '550e8400-e29b-41d4-a716-446655440000',
                issued_at: new Date().toISOString(),
                actor: { id: '123', type: 'user' },
                payload: {}
            };

            const result = parser.validateMessage(message, 'login.request', 999);
            
            expect(result.valid).toBe(false);
            expect(result.errors).toContain(expect.stringContaining('version'));
        });
    });

    describe('listContracts', () => {
        it('should return empty list when no contracts loaded', () => {
            const contracts = parser.listContracts();
            
            expect(contracts).toHaveLength(0);
        });

        it('should return all loaded contracts', () => {
            const content = `
event event1 v1 { field: string }
event event2 v1 { field: string }
event event3 v2 { field: string }
`;
            parser.parseContractFile(content);
            const contracts = parser.listContracts();
            
            expect(contracts.length).toBeGreaterThanOrEqual(3);
        });

        it('should track contract names correctly', () => {
            const content = `
event auth.login v1 { correlation_id: uuid }
event auth.logout v1 { correlation_id: uuid }
event profile.updated v1 { correlation_id: uuid }
`;
            parser.parseContractFile(content);
            const contracts = parser.listContracts();
            const names = contracts.map(c => c.name);
            
            expect(names).toContain('auth.login');
            expect(names).toContain('auth.logout');
            expect(names).toContain('profile.updated');
        });
    });
});
