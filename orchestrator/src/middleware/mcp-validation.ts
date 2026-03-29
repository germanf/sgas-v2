/**
 * MCP Validation Middleware
 * 
 * Validates incoming messages against TOON contract definitions.
 * Enforces that all events follow the MCP protocol structure.
 */

import { Request, Response, NextFunction } from 'express';
import { TOONParser, ProtocolError } from '../services/toon-parser.js';
import { logger } from '../utils/logger.js';

export function mcpValidationMiddleware(toonParser: TOONParser) {
  return (req: Request, res: Response, next: NextFunction) => {
    // Attach toon parser to request for later use
    (req as any).toonParser = toonParser;
    next();
  };
}

/**
 * Validate that event message conforms to MCP structure
 */
export function validateMCPMessage(
  message: any,
  contractName: string,
  contractVersion: string,
  toonParser: TOONParser,
): { valid: boolean; errors: string[] } {
  const validation = toonParser.validateMessage(message, contractName, contractVersion);

  if (!validation.valid) {
    logger.warn(
      `MCP validation failed for ${contractName}:${contractVersion}: ${validation.errors.join('; ')}`,
    );
  }

  return validation;
}

/**
 * Error handler for MCP protocol violations
 */
export function mcpErrorHandler(
  error: Error,
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (error instanceof ProtocolError) {
    logger.error(
      `Protocol error for ${error.contractName}:${error.contractVersion}: ${error.message}`,
    );

    res.status(400).json({
      error: 'MCP_PROTOCOL_ERROR',
      message: error.message,
      contract: {
        name: error.contractName,
        version: error.contractVersion,
      },
    });
  } else {
    next(error);
  }
}
