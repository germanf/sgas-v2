/**
 * SGAS CLI Command: validate-contracts
 * 
 * Validates TOON contract files for syntax and compliance.
 * Run before publishing an aspect to ensure contract validity.
 */

import { readFileSync, readdirSync, statSync } from 'fs';
import { resolve, extname } from 'path';
import { logger } from '../utils/logger.js';

export interface TOONValidationResult {
  valid: boolean;
  file: string;
  errors: string[];
  warnings: string[];
  contractsFound: number;
}

export class TOONContractValidator {
  /**
   * Validate a single TOON contract file
   */
  static validateFile(filePath: string): TOONValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];
    let contractsFound = 0;

    try {
      const content = readFileSync(filePath, 'utf-8');

      // Check for required structure
      if (!content.includes('event ')) {
        errors.push('No events defined in contract file');
      }

      // Parse events and validate syntax
      const eventRegex = /event\s+(\w+\.\w+)\s+v(\d+)\s*\{([^}]*)\}/g;
      let match;

      while ((match = eventRegex.exec(content)) !== null) {
        const [fullMatch, eventName, version, body] = match;
        contractsFound++;

        // Validate event name format (must be domain.action)
        if (!eventName.includes('.')) {
          errors.push(
            `Invalid event name: "${eventName}" - must follow format "domain.action"`
          );
        }

        // Validate version is numeric
        if (!/^\d+$/.test(version)) {
          errors.push(`Invalid version in event "${eventName}": v${version} - must be numeric`);
        }

        // Validate body contains fields
        if (body.trim().length === 0) {
          warnings.push(`Event "${eventName}" has empty body`);
        }

        // Check for required MCP headers
        const requiredHeaders = [
          'correlation_id',
          'issued_at',
          'actor',
          'payload',
        ];
        const missingHeaders = requiredHeaders.filter(
          (header) => !body.includes(header)
        );

        if (missingHeaders.length > 0) {
          errors.push(
            `Event "${eventName}" missing required MCP headers: ${missingHeaders.join(', ')}`
          );
        }

        // Validate field types
        const fieldRegex = /(\w+)\s*:\s*([^,\n}]+)/g;
        let fieldMatch;
        while ((fieldMatch = fieldRegex.exec(body)) !== null) {
          const [, fieldName, fieldType] = fieldMatch;
          if (!this.isValidType(fieldType)) {
            warnings.push(
              `Event "${eventName}" field "${fieldName}" has potentially invalid type: ${fieldType}`
            );
          }
        }
      }

      if (contractsFound === 0) {
        errors.push('No valid events found in contract file');
      }

      return {
        valid: errors.length === 0,
        file: filePath,
        errors,
        warnings,
        contractsFound,
      };
    } catch (error) {
      return {
        valid: false,
        file: filePath,
        errors: [`Failed to parse file: ${error}`],
        warnings: [],
        contractsFound: 0,
      };
    }
  }

  /**
   * Validate all TOON contracts in a directory
   */
  static validateDirectory(dirPath: string): TOONValidationResult[] {
    const results: TOONValidationResult[] = [];

    try {
      const files = this.findTOONFiles(dirPath);

      for (const file of files) {
        const result = this.validateFile(file);
        results.push(result);
      }

      return results;
    } catch (error) {
      return [
        {
          valid: false,
          file: dirPath,
          errors: [`Failed to scan directory: ${error}`],
          warnings: [],
          contractsFound: 0,
        },
      ];
    }
  }

  /**
   * Validate all contracts in an aspect (sgas.json)
   */
  static validateAspect(aspectRootPath: string): {
    valid: boolean;
    results: TOONValidationResult[];
    summary: string;
  } {
    const contractsPath = resolve(aspectRootPath, 'contracts');
    const results = this.validateDirectory(contractsPath);

    const totalErrors = results.reduce((sum, r) => sum + r.errors.length, 0);
    const totalWarnings = results.reduce((sum, r) => sum + r.warnings.length, 0);
    const totalContracts = results.reduce((sum, r) => sum + r.contractsFound, 0);

    const valid = results.every((r) => r.valid);
    const summary = `Validated ${results.length} files with ${totalContracts} contracts. Errors: ${totalErrors}, Warnings: ${totalWarnings}`;

    return { valid, results, summary };
  }

  // Private helpers
  private static findTOONFiles(dirPath: string): string[] {
    const files: string[] = [];

    try {
      const items = readdirSync(dirPath);

      for (const item of items) {
        const fullPath = resolve(dirPath, item);
        const stat = statSync(fullPath);

        if (stat.isDirectory()) {
          files.push(...this.findTOONFiles(fullPath));
        } else if (extname(item) === '.toon') {
          files.push(fullPath);
        }
      }
    } catch (error) {
      logger.warn(`Could not scan directory ${dirPath}: ${error}`);
    }

    return files;
  }

  private static isValidType(typeStr: string): boolean {
    const validTypes = [
      'uuid',
      'string',
      'int32',
      'int64',
      'float',
      'double',
      'bool',
      'timestamp',
      'bytes',
      'map',
      'any',
    ];

    // Handle nullable types
    const baseType = typeStr.split('|')[0].trim();
    // Handle nested types like map[string]any
    const simplifiedType = baseType.split('[')[0].trim();

    return validTypes.includes(simplifiedType);
  }
}

/**
 * Format validation results for display
 */
export function formatValidationResults(results: TOONValidationResult[]): string {
  let output = '\n=== TOON Contract Validation ===\n';

  for (const result of results) {
    const icon = result.valid ? '✓' : '✗';
    output += `\n${icon} ${result.file}\n`;

    if (result.errors.length > 0) {
      output += `  Errors:\n`;
      for (const error of result.errors) {
        output += `    • ${error}\n`;
      }
    }

    if (result.warnings.length > 0) {
      output += `  Warnings:\n`;
      for (const warning of result.warnings) {
        output += `    ⚠ ${warning}\n`;
      }
    }

    if (result.contractsFound > 0) {
      output += `  Contracts found: ${result.contractsFound}\n`;
    }
  }

  return output;
}
