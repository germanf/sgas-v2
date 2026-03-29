using System;
using System.Security.Cryptography;
using System.Text;
using System.ComponentModel.DataAnnotations;

namespace SGAS.Marketplace.Models;

/// <summary>
/// Aspect version with associated MCP contracts
/// </summary>
public class AspectVersion
{
    [Key]
    public Guid Id { get; set; }

    [Required]
    public required Guid AspectId { get; set; }

    [Required]
    [StringLength(50)]
    public required string Version { get; set; } // e.g., "1.0.0"

    [Required]
    public DateTime PublishedAt { get; set; } = DateTime.UtcNow;

    [Required]
    [StringLength(255)]
    public required string Publisher { get; set; }

    /// <summary>
    /// SHA256 hash of the packaged artifact
    /// </summary>
    [Required]
    [StringLength(64)]
    public required string ArtifactHash { get; set; }

    /// <summary>
    /// Size of the artifact in bytes
    /// </summary>
    public long ArtifactSize { get; set; }

    /// <summary>
    /// SHA256 hash of all compiled TOON contracts
    /// Used to verify contract integrity
    /// </summary>
    [Required]
    [StringLength(64)]
    public required string ContractHash { get; set; }

    /// <summary>
    /// Comma-separated list of MCP versions supported
    /// e.g., "1.0.0,1.1.0"
    /// </summary>
    [Required]
    [StringLength(255)]
    public required string SupportedMCPVersions { get; set; } = "1.0.0";

    /// <summary>
    /// Count of downloads
    /// </summary>
    public int DownloadCount { get; set; }

    /// <summary>
    /// Associated TOON contracts
    /// </summary>
    public ICollection<TOONContract> Contracts { get; set; } = new List<TOONContract>();

    /// <summary>
    /// Associated metadata
    /// </summary>
    public ICollection<AspectVersionMetadata> Metadata { get; set; } = new List<AspectVersionMetadata>();
}

/// <summary>
/// TOON Contract associated with an aspect version
/// Immutable - one entry per contract definition
/// </summary>
public class TOONContract
{
    [Key]
    public Guid Id { get; set; }

    [Required]
    public Guid AspectVersionId { get; set; }

    /// <summary>
    /// Fully qualified contract name: "domain.event"
    /// </summary>
    [Required]
    [StringLength(100)]
    public required string ContractName { get; set; }

    /// <summary>
    /// Contract version: 1, 2, 3...
    /// </summary>
    [Required]
    public int ContractVersion { get; set; }

    /// <summary>
    /// Type of contract: event, command, query
    /// </summary>
    [Required]
    [StringLength(20)]
    public required string ContractType { get; set; } = "event";

    /// <summary>
    /// Raw TOON contract definition
    /// </summary>
    [Required]
    public required string Definition { get; set; }

    /// <summary>
    /// SHA256 hash of definition for integrity checking
    /// </summary>
    [Required]
    [StringLength(64)]
    public required string DefinitionHash { get; set; }

    /// <summary>
    /// Comma-separated list of field names in contract
    /// For quick search/filtering
    /// </summary>
    [StringLength(500)]
    public string? Fields { get; set; }

    /// <summary>
    /// Whether this contract version is deprecated
    /// </summary>
    public bool IsDeprecated { get; set; }

    /// <summary>
    /// Migration path to newer version
    /// e.g., "2.0.0" if this contract is deprecated
    /// </summary>
    [StringLength(20)]
    public string? DeprecatedIn { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public AspectVersion? AspectVersion { get; set; }

    /// <summary>
    /// Helper: Compute SHA256 of definition
    /// </summary>
    public static string ComputeDefinitionHash(string definition)
    {
        using var sha256 = SHA256.Create();
        var hash = sha256.ComputeHash(Encoding.UTF8.GetBytes(definition));
        return BitConverter.ToString(hash).Replace("-", "").ToLower();
    }
}

/// <summary>
/// Metadata about aspect version and its contracts
/// </summary>
public class AspectVersionMetadata
{
    [Key]
    public Guid Id { get; set; }

    [Required]
    public Guid AspectVersionId { get; set; }

    [Required]
    [StringLength(50)]
    public required string Key { get; set; }

    [Required]
    public required string Value { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public AspectVersion? AspectVersion { get; set; }
}

/// <summary>
/// MCP Event published when aspect is released
/// Contains contract information for discovery
/// </summary>
public record AspectPublishedEvent
{
    public Guid CorrelationId { get; set; }
    public DateTime IssuedAt { get; set; }
    public ActorInfo Actor { get; set; } = new();
    public AspectPublishedPayload Payload { get; set; } = new AspectPublishedPayload
    {
        AspectName = string.Empty,
        AspectVersion = "0.0.0",
        Publisher = "service",
        ContractHash = string.Empty,
        ArtifactHash = string.Empty
    };
}

public record ActorInfo
{
    public Guid Id { get; set; }
    public string Type { get; set; } = "service"; // "service", "user", "system"
}

public record AspectPublishedPayload
{
    public Guid AspectId { get; set; }
    public required string AspectName { get; set; }
    public required string AspectVersion { get; set; }
    public required string Publisher { get; set; }
    
    /// <summary>
    /// SHA256 hash of all contracts for integrity verification
    /// </summary>
    public required string ContractHash { get; set; }
    
    /// <summary>
    /// List of contracts in this version
    /// </summary>
    public List<ContractInfo> Contracts { get; set; } = new();
    
    /// <summary>
    /// Supported MCP protocol versions
    /// </summary>
    public List<string> MCPVersions { get; set; } = new();
    
    public required string ArtifactHash { get; set; }
    public long ArtifactSize { get; set; }
    public DateTime PublishedAt { get; set; }
}

public record ContractInfo
{
    public required string Name { get; set; }
    public int Version { get; set; }
    public required string Type { get; set; } // "event", "command", "query"
    public required string Hash { get; set; }
}
