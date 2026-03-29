import { TOONParser } from './toon-parser.js';

/**
 * ContractCache
 * 
 * In-memory cache for TOON contracts with TTL support.
 * Reduces parsing overhead for high-frequency validations.
 */
export class ContractCache {
    private cache: Map<string, CacheEntry> = new Map();
    private ttl: number; // milliseconds
    private hits = 0;
    private misses = 0;
    private evictions = 0;
    private maxSize: number;

    constructor(ttlSeconds: number = 3600, maxSize: number = 10000) {
        this.ttl = ttlSeconds * 1000;
        this.maxSize = maxSize;
        
        // Periodic cleanup of expired entries
        this.startCleanupInterval();
    }

    /**
     * Get contract from cache
     */
    get(contractName: string, version: string): any | null {
        const key = `${contractName}:${version}`;
        const entry = this.cache.get(key);

        if (!entry) {
            this.misses++;
            return null;
        }

        // Check if expired
        if (Date.now() > entry.expiresAt) {
            this.cache.delete(key);
            this.misses++;
            return null;
        }

        this.hits++;
        entry.accessCount++;
        entry.lastAccessed = Date.now();
        return entry.value;
    }

    /**
     * Set contract in cache
     */
    set(contractName: string, version: string, contract: any): void {
        const key = `${contractName}:${version}`;

        // Check size limit - evict LRU if needed
        if (this.cache.size >= this.maxSize) {
            this.evictLRU();
        }

        this.cache.set(key, {
            value: contract,
            expiresAt: Date.now() + this.ttl,
            createdAt: Date.now(),
            lastAccessed: Date.now(),
            accessCount: 0
        });
    }

    /**
     * Clear all cache
     */
    clear(): void {
        this.cache.clear();
        this.hits = 0;
        this.misses = 0;
        this.evictions = 0;
    }

    /**
     * Get cache statistics
     */
    getStats(): CacheStats {
        const total = this.hits + this.misses;
        const hitRate = total > 0 ? (this.hits / total) * 100 : 0;

        return {
            size: this.cache.size,
            maxSize: this.maxSize,
            hits: this.hits,
            misses: this.misses,
            evictions: this.evictions,
            hitRate: hitRate.toFixed(2) + '%',
            ttlSeconds: this.ttl / 1000
        };
    }

    /**
     * Get all cached contracts (for diagnostics)
     */
    listCached(): string[] {
        return Array.from(this.cache.keys());
    }

    private evictLRU(): void {
        let lruKey: string | null = null;
        let lruEntry: CacheEntry | null = null;

        for (const [key, entry] of this.cache.entries()) {
            if (lruEntry === null || entry.lastAccessed < lruEntry.lastAccessed) {
                lruKey = key;
                lruEntry = entry;
            }
        }

        if (lruKey) {
            this.cache.delete(lruKey);
            this.evictions++;
        }
    }

    private startCleanupInterval(): void {
        // Run cleanup every 5 minutes
        setInterval(() => {
            const before = this.cache.size;
            
            for (const [key, entry] of this.cache.entries()) {
                if (Date.now() > entry.expiresAt) {
                    this.cache.delete(key);
                }
            }

            const after = this.cache.size;
            if (before !== after) {
                console.debug(`Cache cleanup: removed ${before - after} expired entries`);
            }
        }, 5 * 60 * 1000);
    }
}

interface CacheEntry {
    value: any;
    expiresAt: number;
    createdAt: number;
    lastAccessed: number;
    accessCount: number;
}

interface CacheStats {
    size: number;
    maxSize: number;
    hits: number;
    misses: number;
    evictions: number;
    hitRate: string;
    ttlSeconds: number;
}

/**
 * CachedTOONParser
 * 
 * Extends TOONParser with caching support
 */
export class CachedTOONParser extends TOONParser {
    private contractCache: ContractCache;

    constructor(cacheConfig?: { ttlSeconds?: number; maxSize?: number }) {
        super();
        this.contractCache = new ContractCache(
            cacheConfig?.ttlSeconds ?? 3600,
            cacheConfig?.maxSize ?? 10000
        );
    }

    /**
     * Get contract with cache lookup
     */
    override getContract(contractName: string, version: string): any {
        // Try cache first
        const cached = this.contractCache.get(contractName, version);
        if (cached) {
            return cached;
        }

        // Fall back to parent
        const contract = super.getContract(contractName, version);
        
        // Cache the result
        if (contract) {
            this.contractCache.set(contractName, version, contract);
        }

        return contract;
    }

    /**
     * Validate message with cache
     */
    override validateMessage(message: any, contractName: string, version: string): any {
        // Cached contract lookup in validateMessage
        const cached = this.contractCache.get(contractName, version);
        
        if (cached) {
            // Validate against cached contract
            return this.performValidation(message, cached);
        }

        // Fall back to parent
        return super.validateMessage(message, contractName, version);
    }

    /**
     * Clear cache
     */
    clearCache(): void {
        this.contractCache.clear();
    }

    /**
     * Get cache statistics
     */
    getCacheStats() {
        return this.contractCache.getStats();
    }

    /**
     * List cached contracts
     */
    listCachedContracts(): string[] {
        return this.contractCache.listCached();
    }

    /**
     * Helper for validation logic
     */
    private performValidation(message: any, contract: any): any {
        // Re-use parent's validation logic with string version
        const version = String(contract.version);
        return super.validateMessage(message, contract.name, version);
    }
}
