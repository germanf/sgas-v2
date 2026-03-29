/**
 * Multi-Version Contract Support
 * 
 * Framework for managing multiple versions of the same contract
 * with version negotiation and migration strategies.
 */

export interface VersionedContract {
    name: string;
    version: number;
    definition: string;
    released: Date;
    status: 'active' | 'deprecated' | 'draft';
    migrationPath?: string; // Path to next version
    compatibility?: CompatibilityInfo;
}

export interface CompatibilityInfo {
    backwardCompatible: boolean;
    forwardCompatible: boolean;
    breakingChanges: string[];
    addedFields?: string[];
    removedFields?: string[];
    renamedFields?: Array<{ from: string; to: string }>;
}

export interface VersionNegotiationResult {
    negotiatedVersion: number;
    originalRequested: number;
    fallbackUsed: boolean;
    reason?: string;
}

/**
 * Version Registry
 * 
 * Manages multiple versions of a contract with negotiation strategy
 */
export class VersionRegistry {
    private versions: Map<number, VersionedContract> = new Map();
    private activeVersion: number | null = null;
    private migrationPaths: Map<number, number> = new Map(); // from -> to

    add(contract: VersionedContract): void {
        this.versions.set(contract.version, contract);
        
        if (contract.status === 'active') {
            this.activeVersion = contract.version;
        }

        // Update migration path if specified
        if (contract.migrationPath) {
            this.migrationPaths.set(contract.version, parseInt(contract.migrationPath));
        }
    }

    get(version: number): VersionedContract | undefined {
        return this.versions.get(version);
    }

    getAll(): VersionedContract[] {
        return Array.from(this.versions.values())
            .sort((a, b) => b.version - a.version); // Newest first
    }

    getActive(): VersionedContract | undefined {
        if (this.activeVersion === null) return undefined;
        return this.versions.get(this.activeVersion);
    }

    getSupported(): number[] {
        return Array.from(this.versions.keys())
            .filter(v => {
                const contract = this.versions.get(v);
                return contract?.status === 'active' || contract?.status === 'draft';
            })
            .sort((a, b) => b - a);
    }

    isDeprecated(version: number): boolean {
        const contract = this.versions.get(version);
        return contract?.status === 'deprecated' ?? false;
    }

    getMigrationPath(version: number): number[] {
        const path: number[] = [];
        let current = version;

        while (this.migrationPaths.has(current)) {
            const next = this.migrationPaths.get(current)!;
            path.push(next);
            current = next;

            // Prevent infinite loops
            if (path.length > 10) break;
        }

        return path;
    }
}

/**
 * Version Negotiator
 * 
 * Negotiates compatible version when exact version not available
 */
export class VersionNegotiator {
    negotiate(
        requestedVersion: number,
        supportedVersions: number[],
        strategy: 'strict' | 'downgrade' | 'upgrade' = 'downgrade'
    ): VersionNegotiationResult {
        // Exact match
        if (supportedVersions.includes(requestedVersion)) {
            return {
                negotiatedVersion: requestedVersion,
                originalRequested: requestedVersion,
                fallbackUsed: false
            };
        }

        switch (strategy) {
            case 'strict':
                throw new Error(`Version ${requestedVersion} not supported. Supported: ${supportedVersions.join(',')}`);

            case 'downgrade':
                // Use highest supported version <= requested
                const downgradeCandidates = supportedVersions.filter(v => v <= requestedVersion);
                if (downgradeCandidates.length === 0) {
                    throw new Error(`No compatible downgrade path for version ${requestedVersion}`);
                }
                const downgradeVersion = Math.max(...downgradeCandidates);
                return {
                    negotiatedVersion: downgradeVersion,
                    originalRequested: requestedVersion,
                    fallbackUsed: true,
                    reason: `Downgraded from v${requestedVersion} to v${downgradeVersion}`
                };

            case 'upgrade':
                // Use lowest supported version >= requested
                const upgradeCandidates = supportedVersions.filter(v => v >= requestedVersion);
                if (upgradeCandidates.length === 0) {
                    throw new Error(`No compatible upgrade path for version ${requestedVersion}`);
                }
                const upgradeVersion = Math.min(...upgradeCandidates);
                return {
                    negotiatedVersion: upgradeVersion,
                    originalRequested: requestedVersion,
                    fallbackUsed: true,
                    reason: `Upgraded from v${requestedVersion} to v${upgradeVersion}`
                };
        }
    }
}

/**
 * Contract Migration
 * 
 * Transforms message from old version to new version
 */
export class ContractMigration {
    migrateMessage(message: any, fromVersion: number, toVersion: number, compatibility: CompatibilityInfo): any {
        if (fromVersion === toVersion) {
            return message;
        }

        const migrated = { ...message };

        // Handle field renames
        if (compatibility.renamedFields) {
            for (const { from, to } of compatibility.renamedFields) {
                if (message.payload && message.payload[from]) {
                    if (!migrated.payload) migrated.payload = {};
                    migrated.payload[to] = message.payload[from];
                    delete migrated.payload[from];
                }
            }
        }

        // Handle added fields (set to null if not present in old version)
        if (compatibility.addedFields && fromVersion < toVersion) {
            if (!migrated.payload) migrated.payload = {};
            for (const field of compatibility.addedFields) {
                if (!(field in migrated.payload)) {
                    migrated.payload[field] = null;
                }
            }
        }

        // Handle removed fields (strip from old version message)
        if (compatibility.removedFields && toVersion < fromVersion) {
            if (migrated.payload) {
                for (const field of compatibility.removedFields) {
                    delete migrated.payload[field];
                }
            }
        }

        return migrated;
    }
}

/**
 * Multi-Version Contract Manager
 */
export class MultiVersionContractManager {
    private registries: Map<string, VersionRegistry> = new Map();
    private negotiator: VersionNegotiator = new VersionNegotiator();
    private migrator: ContractMigration = new ContractMigration();

    registerVersion(contractName: string, contract: VersionedContract): void {
        if (!this.registries.has(contractName)) {
            this.registries.set(contractName, new VersionRegistry());
        }
        this.registries.get(contractName)!.add(contract);
    }

    getRegistry(contractName: string): VersionRegistry | undefined {
        return this.registries.get(contractName);
    }

    getSupportedVersions(contractName: string): number[] {
        const registry = this.registries.get(contractName);
        return registry?.getSupported() ?? [];
    }

    negotiateVersion(
        contractName: string,
        requestedVersion: number,
        strategy: 'strict' | 'downgrade' | 'upgrade' = 'downgrade'
    ): VersionNegotiationResult {
        const supported = this.getSupportedVersions(contractName);
        if (supported.length === 0) {
            throw new Error(`Contract ${contractName} has no supported versions`);
        }
        return this.negotiator.negotiate(requestedVersion, supported, strategy);
    }

    migrateMessage(
        contractName: string,
        message: any,
        fromVersion: number,
        toVersion: number
    ): { migrated: any; compatibility: CompatibilityInfo } {
        const fromContract = this.registries.get(contractName)?.get(fromVersion);
        const toContract = this.registries.get(contractName)?.get(toVersion);

        if (!fromContract || !toContract) {
            throw new Error(`Contract versions not found: ${contractName} v${fromVersion} -> v${toVersion}`);
        }

        const compatibility = fromContract.compatibility ?? {
            backwardCompatible: true,
            forwardCompatible: false,
            breakingChanges: []
        };

        const migrated = this.migrator.migrateMessage(message, fromVersion, toVersion, compatibility);

        return { migrated, compatibility };
    }

    getMigrationPath(contractName: string, version: number): number[] {
        return this.registries.get(contractName)?.getMigrationPath(version) ?? [];
    }

    listAllContracts(): Map<string, VersionedContract[]> {
        const result = new Map<string, VersionedContract[]>();
        for (const [name, registry] of this.registries.entries()) {
            result.set(name, registry.getAll());
        }
        return result;
    }
}

/**
 * Example: Defining contracts with versions
 */
export function defineContractVersions(): MultiVersionContractManager {
    const manager = new MultiVersionContractManager();

    // V1: Initial version
    manager.registerVersion('login.request', {
        name: 'login.request',
        version: 1,
        definition: 'event login.request v1 { correlation_id, issued_at, actor, payload { email, password } }',
        released: new Date('2024-12-01'),
        status: 'active',
        migrationPath: '2',
        compatibility: {
            backwardCompatible: true,
            forwardCompatible: false,
            breakingChanges: [],
            addedFields: [],
            removedFields: []
        }
    });

    // V2: Add optional MFA field (backward compatible with v1)
    manager.registerVersion('login.request', {
        name: 'login.request',
        version: 2,
        definition: 'event login.request v2 { correlation_id, issued_at, actor, payload { email, password, mfa_token?: string } }',
        released: new Date('2024-12-15'),
        status: 'active',
        migrationPath: '3',
        compatibility: {
            backwardCompatible: true,
            forwardCompatible: false,
            breakingChanges: [],
            addedFields: ['mfa_token'],
            removedFields: []
        }
    });

    // V3: Rename password field to password_hash (NOT backward compatible)
    manager.registerVersion('login.request', {
        name: 'login.request',
        version: 3,
        definition: 'event login.request v3 { correlation_id, issued_at, actor, payload { email, password_hash } }',
        released: new Date('2024-12-20'),
        status: 'active',
        migrationPath: undefined,
        compatibility: {
            backwardCompatible: false,
            forwardCompatible: false,
            breakingChanges: ['password field renamed to password_hash'],
            addedFields: [],
            removedFields: ['password'],
            renamedFields: [{ from: 'password', to: 'password_hash' }]
        }
    });

    // V1 marked as deprecated after v3 is stable
    manager.registerVersion('login.request', {
        name: 'login.request',
        version: 1,
        definition: 'event login.request v1 { ... } [DEPRECATED]',
        released: new Date('2024-12-01'),
        status: 'deprecated',
        migrationPath: '2',
        compatibility: {
            backwardCompatible: true,
            forwardCompatible: false,
            breakingChanges: []
        }
    });

    return manager;
}
