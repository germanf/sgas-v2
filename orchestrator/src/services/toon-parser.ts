/**
 * TOON Contract Parser and Validator
 * 
 * Responsible for parsing and validating TOON contract format.
 * Does NOT interpret business logic - only validates structure.
 */

import { logger } from '../utils/logger.js';

export interface ContractDefinition {
  name: string;
  version: string;
  description: string;
  fields: Map<string, FieldDefinition>;
}

export interface FieldDefinition {
  name: string;
  type: string;
  required: boolean;
  description?: string;
}

export interface MCPMessage {
  correlation_id: string;
  issued_at: string;
  actor: {
    id: string;
    type: string;
  };
  payload: Record<string, any>;
}

export class TOONParser {
  private contracts: Map<string, ContractDefinition> = new Map();

  /**
   * Parse TOON contract file content
   */
  parseContractFile(content: string): ContractDefinition[] {
    const results: ContractDefinition[] = [];
    
    try {
      // Simple regex-based parser for TOON format
      // event <name> v<version> { ... }
      const eventRegex = /event\s+(\w+\.\w+)\s+v(\d+)\s*\{([^}]+)\}/g;
      let match;

      while ((match = eventRegex.exec(content)) !== null) {
        const [, name, version, bodyText] = match;
        
        const contract: ContractDefinition = {
          name,
          version,
          description: this.extractDescription(content, match.index),
          fields: this.parseFields(bodyText),
        };

        results.push(contract);
        logger.debug(`Parsed TOON contract: ${name} v${version}`);
      }

      return results;
    } catch (error) {
      logger.error(`TOON parse error: ${error}`);
      throw new Error(`Failed to parse TOON contract: ${error}`);
    }
  }

  /**
   * Validate MCP message against contract definition
   */
  validateMessage(message: any, contractName: string, contractVersion: string): {
    valid: boolean;
    errors: string[];
  } {
    const key = `${contractName}:${contractVersion}`;
    const contract = this.contracts.get(key);

    if (!contract) {
      return {
        valid: false,
        errors: [`Contract ${key} not found in registry`],
      };
    }

    const errors: string[] = [];

    // Mandatory MCP headers
    if (!message.correlation_id) {
      errors.push('Missing required MCP header: correlation_id');
    }
    if (!message.issued_at) {
      errors.push('Missing required MCP header: issued_at');
    }
    if (!message.actor) {
      errors.push('Missing required MCP header: actor');
    }

    // Validate actor structure
    if (message.actor) {
      if (!message.actor.id) errors.push('actor.id is required');
      if (!message.actor.type) errors.push('actor.type is required');
    }

    // Validate payload fields (basic check - services do deeper validation)
    if (!message.payload) {
      errors.push('Missing payload object');
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }

  /**
   * Register contract for validation
   */
  registerContract(contract: ContractDefinition): void {
    const key = `${contract.name}:${contract.version}`;
    this.contracts.set(key, contract);
    logger.info(`Registered MCP contract: ${key}`);
  }

  /**
   * Register multiple contracts
   */
  registerContracts(contracts: ContractDefinition[]): void {
    contracts.forEach((c) => this.registerContract(c));
  }

  /**
   * Get contract by name and version
   */
  getContract(name: string, version: string): ContractDefinition | undefined {
    return this.contracts.get(`${name}:${version}`);
  }

  /**
   * List all registered contracts
   */
  listContracts(): string[] {
    return Array.from(this.contracts.keys());
  }

  /**
   * Check if contract version exists
   */
  hasContract(name: string, version: string): boolean {
    return this.contracts.has(`${name}:${version}`);
  }

  // Private helpers
  private extractDescription(content: string, index: number): string {
    const beforeEvent = content.substring(Math.max(0, index - 200), index);
    const commentMatch = beforeEvent.match(/\/\*\*\s*([\s\S]*?)\*\//);
    return commentMatch ? commentMatch[1].trim() : '';
  }

  private parseFields(bodyText: string): Map<string, FieldDefinition> {
    const fields = new Map<string, FieldDefinition>();
    
    // Simple field extraction
    const fieldRegex = /(\w+)\s*:\s*([^,\n}]+)/g;
    let match;

    while ((match = fieldRegex.exec(bodyText)) !== null) {
      const [, name, type] = match;
      fields.set(name, {
        name,
        type: type.trim(),
        required: !type.includes('| null'),
      });
    }

    return fields;
  }
}

export class ProtocolError extends Error {
  constructor(
    message: string,
    public contractName: string,
    public contractVersion: string,
  ) {
    super(message);
    this.name = 'ProtocolError';
  }
}
