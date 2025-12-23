using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using SGAS.Marketplace.Data;
using SGAS.Marketplace.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace SGAS.Marketplace.Services;

/// <summary>
/// Service for managing TOON contracts in the Marketplace
/// Responsible for storing, retrieving, and validating contracts
/// </summary>
public interface IContractService
{
    /// <summary>
    /// Register contracts when aspect version is published
    /// </summary>
    Task RegisterContractsAsync(
        Guid aspectVersionId,
        IEnumerable<TOONContractDefinition> contracts
    );

    /// <summary>
    /// Get all contracts for an aspect version
    /// </summary>
    Task<IEnumerable<TOONContract>> GetContractsAsync(Guid aspectVersionId);

    /// <summary>
    /// Get specific contract by name and version
    /// </summary>
    Task<TOONContract?> GetContractAsync(string contractName, int contractVersion);

    /// <summary>
    /// Verify contract hash integrity
    /// </summary>
    bool VerifyContractHash(string expectedHash, IEnumerable<TOONContract> contracts);

    /// <summary>
    /// Search contracts by name
    /// </summary>
    Task<IEnumerable<TOONContract>> SearchContractsAsync(string namePattern);

    /// <summary>
    /// Get all versions of a contract
    /// </summary>
    Task<IEnumerable<TOONContract>> GetContractVersionsAsync(string contractName);

    /// <summary>
    /// Mark contract as deprecated
    /// </summary>
    Task DeprecateContractAsync(string contractName, int version, string? migrateToVersion = null);
}

public record TOONContractDefinition
{
    public required string Name { get; init; } // "domain.event"
    public required int Version { get; init; }
    public required string Type { get; init; } // "event", "command", "query"
    public required string Definition { get; init; } // Raw TOON text
    public List<string> Fields { get; init; } = new();
}

public class ContractService : IContractService
{
    private readonly MarketplaceDbContext _db;
    private readonly ILogger<ContractService> _logger;

    public ContractService(MarketplaceDbContext db, ILogger<ContractService> logger)
    {
        _db = db;
        _logger = logger;
    }

    public async Task RegisterContractsAsync(
        Guid aspectVersionId,
        IEnumerable<TOONContractDefinition> contracts
    )
    {
        var toonContracts = new List<TOONContract>();

        foreach (var contract in contracts)
        {
            var hash = TOONContract.ComputeDefinitionHash(contract.Definition);

            // Check if this exact contract already exists
            var existing = await _db.TOONContracts
                .FirstOrDefaultAsync(c =>
                    c.ContractName == contract.Name &&
                    c.ContractVersion == contract.Version &&
                    c.DefinitionHash == hash
                );

            if (existing != null)
            {
                _logger.LogInformation(
                    "Contract already exists: {ContractName} v{Version}",
                    contract.Name,
                    contract.Version
                );
                continue;
            }

            var toonContract = new TOONContract
            {
                AspectVersionId = aspectVersionId,
                ContractName = contract.Name,
                ContractVersion = contract.Version,
                ContractType = contract.Type,
                Definition = contract.Definition,
                DefinitionHash = hash,
                Fields = string.Join(",", contract.Fields),
            };

            toonContracts.Add(toonContract);

            _logger.LogInformation(
                "Registered contract: {ContractName} v{Version} (hash: {Hash})",
                contract.Name,
                contract.Version,
                hash
            );
        }

        if (toonContracts.Any())
        {
            _db.TOONContracts.AddRange(toonContracts);
            await _db.SaveChangesAsync();
        }
    }

    public async Task<IEnumerable<TOONContract>> GetContractsAsync(Guid aspectVersionId)
    {
        return await _db.TOONContracts
            .Where(c => c.AspectVersionId == aspectVersionId && !c.IsDeprecated)
            .OrderBy(c => c.ContractName)
            .ThenBy(c => c.ContractVersion)
            .ToListAsync();
    }

    public async Task<TOONContract?> GetContractAsync(string contractName, int contractVersion)
    {
        return await _db.TOONContracts
            .FirstOrDefaultAsync(c =>
                c.ContractName == contractName &&
                c.ContractVersion == contractVersion &&
                !c.IsDeprecated
            );
    }

    public bool VerifyContractHash(string expectedHash, IEnumerable<TOONContract> contracts)
    {
        // Concatenate all contract hashes in order and compute aggregate hash
        var sortedHashes = contracts
            .OrderBy(c => c.ContractName)
            .ThenBy(c => c.ContractVersion)
            .Select(c => c.DefinitionHash)
            .ToList();

        var aggregateContent = string.Concat(sortedHashes);
        var computedHash = TOONContract.ComputeDefinitionHash(aggregateContent);

        var isValid = computedHash == expectedHash;

        if (!isValid)
        {
            _logger.LogWarning(
                "Contract hash mismatch. Expected: {Expected}, Got: {Got}",
                expectedHash,
                computedHash
            );
        }

        return isValid;
    }

    public async Task<IEnumerable<TOONContract>> SearchContractsAsync(string namePattern)
    {
        var pattern = $"%{namePattern}%";
        return await _db.TOONContracts
            .Where(c =>
                EF.Functions.Like(c.ContractName, pattern) &&
                !c.IsDeprecated
            )
            .OrderBy(c => c.ContractName)
            .ToListAsync();
    }

    public async Task<IEnumerable<TOONContract>> GetContractVersionsAsync(string contractName)
    {
        return await _db.TOONContracts
            .Where(c => c.ContractName == contractName)
            .OrderBy(c => c.ContractVersion)
            .ToListAsync();
    }

    public async Task DeprecateContractAsync(
        string contractName,
        int version,
        string? migrateToVersion = null
    )
    {
        var contract = await _db.TOONContracts
            .FirstOrDefaultAsync(c =>
                c.ContractName == contractName &&
                c.ContractVersion == version
            );

        if (contract == null)
            throw new KeyNotFoundException($"Contract {contractName} v{version} not found");

        contract.IsDeprecated = true;
        contract.DeprecatedIn = migrateToVersion;

        await _db.SaveChangesAsync();

        _logger.LogInformation(
            "Deprecated contract: {ContractName} v{Version}",
            contractName,
            version
        );
    }
}
