using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using SGAS.Marketplace.Data;
using SGAS.Marketplace.Models;
using DataTOONContract = SGAS.Marketplace.Data.TOONContract;
using ModelTOONContract = SGAS.Marketplace.Models.TOONContract;

namespace SGAS.Marketplace.Services;

/// <summary>
/// Service for managing TOON contracts in the Marketplace
/// </summary>
public interface IContractService
{
    /// <summary>
    /// Register contracts when an aspect version is published
    /// </summary>
    Task RegisterContractsAsync(Guid aspectVersionId, IEnumerable<TOONContractDefinition> contracts);

    /// <summary>
    /// Get all contracts for an aspect version
    /// </summary>
    Task<IEnumerable<DataTOONContract>> GetContractsAsync(Guid aspectVersionId);

    /// <summary>
    /// Get specific contract by name and version
    /// </summary>
    Task<DataTOONContract?> GetContractAsync(string contractName, int contractVersion);

    /// <summary>
    /// Verify contract hash integrity across a set of contracts
    /// </summary>
    bool VerifyContractHash(string expectedHash, IEnumerable<DataTOONContract> contracts);

    /// <summary>
    /// Search contracts by name (LIKE pattern)
    /// </summary>
    Task<IEnumerable<DataTOONContract>> SearchContractsAsync(string namePattern);

    /// <summary>
    /// Get all versions of a contract by name
    /// </summary>
    Task<IEnumerable<DataTOONContract>> GetContractVersionsAsync(string contractName);

    /// <summary>
    /// Mark a contract version as deprecated
    /// </summary>
    Task DeprecateContractAsync(string contractName, int version, string? migrateToVersion = null);
}

public record TOONContractDefinition
{
    public required string Name { get; init; } // "domain.event"
    public required int Version { get; init; }
    public required string Type { get; init; } // "event", "command", "query"
    public required string Definition { get; init; } // Raw TOON text
    public IEnumerable<string> Fields { get; init; } = Array.Empty<string>();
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

    public async Task RegisterContractsAsync(Guid aspectVersionId, IEnumerable<TOONContractDefinition> contracts)
    {
        var toAdd = new List<DataTOONContract>();

        foreach (var contract in contracts)
        {
            var hash = ModelTOONContract.ComputeDefinitionHash(contract.Definition);

            // Check if this exact contract already exists for this aspect version
            var existing = await _db.TOONContracts.FirstOrDefaultAsync(c =>
                c.AspectVersionId == aspectVersionId &&
                c.ContractName == contract.Name &&
                c.Version == contract.Version &&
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

            var toonContract = new DataTOONContract
            {
                AspectVersionId = aspectVersionId,
                ContractName = contract.Name,
                Version = contract.Version,
                ContractType = contract.Type,
                Definition = contract.Definition,
                DefinitionHash = hash,
                Fields = contract.Fields != null && contract.Fields.Any()
                    ? string.Join(",", contract.Fields)
                    : null
            };

            toAdd.Add(toonContract);

            _logger.LogInformation(
                "Registered contract: {ContractName} v{Version} (hash: {Hash})",
                contract.Name,
                contract.Version,
                hash
            );
        }

        if (toAdd.Any())
        {
            _db.TOONContracts.AddRange(toAdd);
            await _db.SaveChangesAsync();
        }
    }

    public async Task<IEnumerable<DataTOONContract>> GetContractsAsync(Guid aspectVersionId)
    {
        return await _db.TOONContracts
            .Where(c => c.AspectVersionId == aspectVersionId && !c.IsDeprecated)
            .OrderBy(c => c.ContractName)
            .ThenBy(c => c.Version)
            .ToListAsync();
    }

    public async Task<DataTOONContract?> GetContractAsync(string contractName, int contractVersion)
    {
        return await _db.TOONContracts
            .FirstOrDefaultAsync(c =>
                c.ContractName == contractName &&
                c.Version == contractVersion &&
                !c.IsDeprecated
            );
    }

    public bool VerifyContractHash(string expectedHash, IEnumerable<DataTOONContract> contracts)
    {
        var sortedHashes = contracts
            .OrderBy(c => c.ContractName)
            .ThenBy(c => c.Version)
            .Select(c => c.DefinitionHash)
            .ToList();

        var aggregateContent = string.Concat(sortedHashes);
        var computedHash = ModelTOONContract.ComputeDefinitionHash(aggregateContent);

        var isValid = string.Equals(computedHash, expectedHash, StringComparison.OrdinalIgnoreCase);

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

    public async Task<IEnumerable<DataTOONContract>> SearchContractsAsync(string namePattern)
    {
        var pattern = $"%{namePattern}%";
        return await _db.TOONContracts
            .Where(c => EF.Functions.Like(c.ContractName, pattern) && !c.IsDeprecated)
            .OrderBy(c => c.ContractName)
            .ThenBy(c => c.Version)
            .ToListAsync();
    }

    public async Task<IEnumerable<DataTOONContract>> GetContractVersionsAsync(string contractName)
    {
        return await _db.TOONContracts
            .Where(c => c.ContractName == contractName)
            .OrderBy(c => c.Version)
            .ToListAsync();
    }

    public async Task DeprecateContractAsync(string contractName, int version, string? migrateToVersion = null)
    {
        var contract = await _db.TOONContracts
            .FirstOrDefaultAsync(c => c.ContractName == contractName && c.Version == version);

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
