using Microsoft.EntityFrameworkCore;
using SGAS.Marketplace.Data;

namespace SGAS.Marketplace.Services;

public interface IAspectService
{
    Task<IEnumerable<Aspect>> GetAllAsync(AspectFilter filter);
    Task<IEnumerable<Aspect>> SearchAsync(string query, int limit = 20);
    Task<Aspect?> GetByNameAsync(string name);
    Task<AspectVersion?> GetVersionAsync(string name, string version);
    Task<Aspect> CreateAsync(CreateAspectRequest request, Guid ownerId, string ownerName);
    Task<AspectVersion> PublishVersionAsync(string aspectName, PublishVersionRequest request);
    Task<bool> DeleteAsync(string name, Guid ownerId);
    Task IncrementDownloadAsync(Guid versionId, Guid? userId, string? ip, string? userAgent);
}

public record AspectFilter(
    string? Type = null,
    string? Tag = null,
    bool? Featured = null,
    string Sort = "createdAt",
    string Order = "desc",
    int Limit = 20,
    int Offset = 0
);

public record CreateAspectRequest(
    string Name,
    string? DisplayName,
    string Description,
    string Type,
    string? License,
    string? Homepage,
    string? Repository,
    string[]? Tags,
    bool? IsPrivate
);

public record PublishVersionRequest(
    string Version,
    string? Changelog,
    string? Readme,
    string ArtifactUrl,
    string Checksum,
    long SizeBytes,
    string? Signature,
    string? SignerPublicKey,
    string? Manifest,
    bool IsDraft = false
);

public class AspectService : IAspectService
{
    private readonly MarketplaceDbContext _db;
    private readonly IContractService _contractService;
    private readonly ILogger<AspectService> _logger;

    public AspectService(
        MarketplaceDbContext db, 
        IContractService contractService,
        ILogger<AspectService> logger)
    {
        _db = db;
        _contractService = contractService;
        _logger = logger;
    }

    public async Task<IEnumerable<Aspect>> GetAllAsync(AspectFilter filter)
    {
        var query = _db.Aspects.Where(a => !a.IsPrivate).AsQueryable();

        if (!string.IsNullOrEmpty(filter.Type))
            query = query.Where(a => a.Type == filter.Type);
        if (!string.IsNullOrEmpty(filter.Tag))
            query = query.Where(a => a.Tags.Contains(filter.Tag));
        if (filter.Featured.HasValue)
            query = query.Where(a => a.IsFeatured == filter.Featured);

        query = filter.Sort switch
        {
            "downloads" => filter.Order == "asc" ? query.OrderBy(a => a.TotalDownloads) : query.OrderByDescending(a => a.TotalDownloads),
            "rating" => filter.Order == "asc" ? query.OrderBy(a => a.AverageRating) : query.OrderByDescending(a => a.AverageRating),
            "name" => filter.Order == "asc" ? query.OrderBy(a => a.Name) : query.OrderByDescending(a => a.Name),
            _ => filter.Order == "asc" ? query.OrderBy(a => a.CreatedAt) : query.OrderByDescending(a => a.CreatedAt)
        };

        return await query.Skip(filter.Offset).Take(filter.Limit).ToListAsync();
    }

    public async Task<IEnumerable<Aspect>> SearchAsync(string query, int limit = 20)
    {
        var search = query.ToLower();
        return await _db.Aspects
            .Where(a => !a.IsPrivate && (
                a.Name.ToLower().Contains(search) ||
                a.DisplayName.ToLower().Contains(search) ||
                a.Description.ToLower().Contains(search)))
            .OrderByDescending(a => a.TotalDownloads)
            .Take(limit)
            .ToListAsync();
    }

    public async Task<Aspect?> GetByNameAsync(string name)
    {
        return await _db.Aspects
            .Include(a => a.Versions.OrderByDescending(v => v.PublishedAt))
            .Include(a => a.Ratings.OrderByDescending(r => r.CreatedAt).Take(10))
            .FirstOrDefaultAsync(a => a.Name == name);
    }

    public async Task<AspectVersion?> GetVersionAsync(string name, string version)
    {
        return await _db.AspectVersions
            .Include(v => v.Aspect)
            .FirstOrDefaultAsync(v => v.Aspect.Name == name && v.Version == version);
    }

    public async Task<Aspect> CreateAsync(CreateAspectRequest request, Guid ownerId, string ownerName)
    {
        var aspect = new Aspect
        {
            Name = request.Name,
            DisplayName = request.DisplayName ?? request.Name,
            Description = request.Description,
            Type = request.Type,
            OwnerId = ownerId,
            OwnerName = ownerName,
            License = request.License ?? "MIT",
            Homepage = request.Homepage,
            Repository = request.Repository,
            Tags = request.Tags ?? Array.Empty<string>(),
            IsPrivate = request.IsPrivate ?? false
        };

        _db.Aspects.Add(aspect);
        await _db.SaveChangesAsync();

        _logger.LogInformation("Aspect {Name} created by {Owner}", aspect.Name, ownerName);
        return aspect;
    }

    public async Task<AspectVersion> PublishVersionAsync(string aspectName, PublishVersionRequest request)
    {
        var aspect = await _db.Aspects.FirstOrDefaultAsync(a => a.Name == aspectName)
            ?? throw new InvalidOperationException($"Aspect '{aspectName}' not found");

        var version = new AspectVersion
        {
            AspectId = aspect.Id,
            Version = request.Version,
            Changelog = request.Changelog,
            Readme = request.Readme,
            ArtifactUrl = request.ArtifactUrl,
            Checksum = request.Checksum,
            SizeBytes = request.SizeBytes,
            Signature = request.Signature,
            SignerPublicKey = request.SignerPublicKey,
            IsSigned = !string.IsNullOrEmpty(request.Signature),
            Manifest = request.Manifest,
            Status = request.IsDraft ? "draft" : "published"
        };

        _db.AspectVersions.Add(version);
        aspect.LatestVersion = request.Version;
        aspect.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync();

        // Register TOON contracts if manifest contains contract definitions
        if (!string.IsNullOrEmpty(request.Manifest))
        {
            try
            {
                var contracts = ExtractContractsFromManifest(request.Manifest);
                if (contracts.Any())
                {
                    await _contractService.RegisterContractsAsync(version.Id, contracts);
                    _logger.LogInformation(
                        "Registered {ContractCount} contracts for {Aspect} v{Version}",
                        contracts.Count,
                        aspectName,
                        request.Version
                    );
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(
                    ex,
                    "Failed to register contracts for {Aspect} v{Version}",
                    aspectName,
                    request.Version
                );
                // Don't throw - aspect version is published but contracts registration failed
            }
        }

        _logger.LogInformation("Version {Version} published for {Aspect}", request.Version, aspectName);
        return version;
    }

    private List<TOONContractDefinition> ExtractContractsFromManifest(string manifestJson)
    {
        var contracts = new List<TOONContractDefinition>();

        try
        {
            // Parse manifest JSON to extract contracts
            // Assuming manifest has: { events: { publishes: [], subscribes: [] }, contracts: [...] }
            using (var doc = System.Text.Json.JsonDocument.Parse(manifestJson))
            {
                var root = doc.RootElement;

                if (root.TryGetProperty("contracts", out var contractsEl) && contractsEl.ValueKind == System.Text.Json.JsonValueKind.Array)
                {
                    foreach (var contractEl in contractsEl.EnumerateArray())
                    {
                        if (contractEl.TryGetProperty("name", out var nameEl) &&
                            contractEl.TryGetProperty("version", out var versionEl) &&
                            contractEl.TryGetProperty("type", out var typeEl) &&
                            contractEl.TryGetProperty("definition", out var defEl))
                        {
                            contracts.Add(new TOONContractDefinition
                            {
                                Name = nameEl.GetString() ?? "",
                                Version = versionEl.GetInt32(),
                                Type = typeEl.GetString() ?? "event",
                                Definition = defEl.GetString() ?? ""
                            });
                        }
                    }
                }
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Error extracting contracts from manifest");
        }

        return contracts;
    }

    public async Task<bool> DeleteAsync(string name, Guid ownerId)
    {
        var aspect = await _db.Aspects.FirstOrDefaultAsync(a => a.Name == name && a.OwnerId == ownerId);
        if (aspect == null) return false;

        _db.Aspects.Remove(aspect);
        await _db.SaveChangesAsync();
        return true;
    }

    public async Task IncrementDownloadAsync(Guid versionId, Guid? userId, string? ip, string? userAgent)
    {
        var version = await _db.AspectVersions.Include(v => v.Aspect).FirstOrDefaultAsync(v => v.Id == versionId);
        if (version == null) return;

        version.Downloads++;
        version.Aspect.TotalDownloads++;

        _db.Downloads.Add(new Download
        {
            AspectVersionId = versionId,
            UserId = userId,
            IpAddress = ip,
            UserAgent = userAgent
        });

        await _db.SaveChangesAsync();
    }
}
