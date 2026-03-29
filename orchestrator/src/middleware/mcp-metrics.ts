import { Request, Response, NextFunction } from 'express';
import { Counter, Histogram, Gauge } from 'prom-client';

/**
 * MCP Validation Metrics
 * 
 * Tracks:
 * - Validation attempts (by result: valid, invalid, error)
 * - Validation duration (histogram)
 * - Cache hit/miss rates
 * - Error distribution (by error type)
 */

export const mcpValidationMetrics = {
    // Counter: total validation attempts
    validationAttempts: new Counter({
        name: 'mcp_validation_attempts_total',
        help: 'Total number of MCP validation attempts',
        labelNames: ['contract', 'version', 'result'] // result: valid, protocol_error, version_error, business_error
    }),

    // Counter: validation failures by type
    validationFailures: new Counter({
        name: 'mcp_validation_failures_total',
        help: 'Total MCP validation failures by type',
        labelNames: ['contract', 'error_type'] // error_type: missing_correlation_id, missing_issued_at, invalid_actor, etc.
    }),

    // Histogram: validation duration
    validationDuration: new Histogram({
        name: 'mcp_validation_duration_seconds',
        help: 'MCP validation duration in seconds',
        labelNames: ['contract', 'result'],
        buckets: [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1]
    }),

    // Counter: cache statistics
    cacheHits: new Counter({
        name: 'mcp_cache_hits_total',
        help: 'Total cache hits for contracts',
        labelNames: ['contract']
    }),

    cacheMisses: new Counter({
        name: 'mcp_cache_misses_total',
        help: 'Total cache misses for contracts',
        labelNames: ['contract']
    }),

    cacheEvictions: new Counter({
        name: 'mcp_cache_evictions_total',
        help: 'Total cache evictions (LRU)',
        labelNames: ['reason'] // reason: lru_eviction, ttl_expired
    }),

    // Gauge: current cache size
    cacheSize: new Gauge({
        name: 'mcp_cache_size_bytes',
        help: 'Current size of contract cache in bytes',
    }),

    // Counter: event processing by contract and result
    eventProcessing: new Counter({
        name: 'mcp_event_processing_total',
        help: 'Total events processed through MCP validation',
        labelNames: ['contract', 'status'] // status: accepted, rejected, error
    }),

    // Histogram: end-to-end event processing time
    eventProcessingDuration: new Histogram({
        name: 'mcp_event_processing_duration_seconds',
        help: 'End-to-end event processing duration',
        labelNames: ['contract', 'status'],
        buckets: [0.001, 0.01, 0.05, 0.1, 0.5, 1, 5]
    }),

    // Counter: incompatible version attempts
    incompatibleVersions: new Counter({
        name: 'mcp_incompatible_versions_total',
        help: 'Attempts to process incompatible contract versions',
        labelNames: ['contract', 'requested_version', 'supported_versions']
    }),

    // Gauge: supported contracts
    supportedContracts: new Gauge({
        name: 'mcp_supported_contracts_total',
        help: 'Total number of supported contracts',
    })
};

/**
 * Middleware to track MCP validation metrics
 */
export function mcpMetricsMiddleware(req: Request, res: Response, next: NextFunction) {
    // Store start time for duration calculation
    const startTime = Date.now();

    // Capture original response methods
    const originalJson = res.json.bind(res);
    const originalSend = res.send.bind(res);

    // Override json() to capture response
    res.json = function(body: any) {
        if (req.body?.event_name) {
            const contract = req.body.event_name;
            const version = req.body.event_version ?? '1';
            const duration = (Date.now() - startTime) / 1000;

            if (res.statusCode === 200) {
                mcpValidationMetrics.validationAttempts.labels(contract, version, 'valid').inc();
                mcpValidationMetrics.eventProcessing.labels(contract, 'accepted').inc();
                mcpValidationMetrics.eventProcessingDuration.labels(contract, 'accepted').observe(duration);
            } else if (res.statusCode === 400) {
                const errorType = body.error?.type ?? 'unknown';
                mcpValidationMetrics.validationAttempts.labels(contract, version, 'protocol_error').inc();
                mcpValidationMetrics.validationFailures.labels(contract, errorType).inc();
                mcpValidationMetrics.eventProcessing.labels(contract, 'rejected').inc();
                mcpValidationMetrics.eventProcessingDuration.labels(contract, 'rejected').observe(duration);
            } else {
                mcpValidationMetrics.validationAttempts.labels(contract, version, 'error').inc();
                mcpValidationMetrics.eventProcessing.labels(contract, 'error').inc();
                mcpValidationMetrics.eventProcessingDuration.labels(contract, 'error').observe(duration);
            }

            mcpValidationMetrics.validationDuration.labels(contract, 'unknown').observe(duration);
        }

        return originalJson(body);
    };

    res.send = function(body: any) {
        return originalSend(body);
    };

    next();
}

/**
 * Record cache metrics
 */
export function recordCacheMetrics(stats: any) {
    if (stats.hitRate) {
        // Parse percentage
        const hitRate = parseFloat(stats.hitRate);
        // Can't directly set histogram, just track hits/misses
    }
    mcpValidationMetrics.cacheSize.set(stats.size ?? 0);
}

/**
 * Record contract loading
 */
export function recordContractLoaded(contractName: string, version: number) {
    mcpValidationMetrics.supportedContracts.inc();
}

/**
 * Record validation attempt
 */
export function recordValidationAttempt(
    contractName: string,
    version: number,
    result: 'valid' | 'protocol_error' | 'version_error' | 'business_error'
) {
    mcpValidationMetrics.validationAttempts.labels(contractName, version.toString(), result).inc();
}

/**
 * Record validation error
 */
export function recordValidationError(
    contractName: string,
    errorType: string
) {
    mcpValidationMetrics.validationFailures.labels(contractName, errorType).inc();
}

/**
 * Record event processing result
 */
export function recordEventProcessing(
    contractName: string,
    status: 'accepted' | 'rejected' | 'error',
    durationMs: number
) {
    const durationSec = durationMs / 1000;
    mcpValidationMetrics.eventProcessing.labels(contractName, status).inc();
    mcpValidationMetrics.eventProcessingDuration.labels(contractName, status).observe(durationSec);
}

/**
 * Record cache hit/miss
 */
export function recordCacheHit(contractName: string) {
    mcpValidationMetrics.cacheHits.labels(contractName).inc();
}

export function recordCacheMiss(contractName: string) {
    mcpValidationMetrics.cacheMisses.labels(contractName).inc();
}

export function recordCacheEviction() {
    mcpValidationMetrics.cacheEvictions.labels('lru_eviction').inc();
}

/**
 * Incompatible version attempt
 */
export function recordIncompatibleVersion(
    contractName: string,
    requestedVersion: number,
    supportedVersions: number[]
) {
    mcpValidationMetrics.incompatibleVersions.labels(
        contractName,
        requestedVersion.toString(),
        supportedVersions.join(',')
    ).inc();
}
