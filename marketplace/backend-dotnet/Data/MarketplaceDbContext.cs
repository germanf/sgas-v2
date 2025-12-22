using Microsoft.EntityFrameworkCore;

namespace SGAS.Marketplace.Data;

public class MarketplaceDbContext : DbContext
{
    public MarketplaceDbContext(DbContextOptions<MarketplaceDbContext> options) : base(options) { }

    public DbSet<Aspect> Aspects => Set<Aspect>();
    public DbSet<AspectVersion> AspectVersions => Set<AspectVersion>();
    public DbSet<Rating> Ratings => Set<Rating>();
    public DbSet<Download> Downloads => Set<Download>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Aspect>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.HasIndex(e => e.Name).IsUnique();
            entity.HasIndex(e => new { e.OwnerId, e.Name }).IsUnique();
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
        });

        modelBuilder.Entity<AspectVersion>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.HasIndex(e => new { e.AspectId, e.Version }).IsUnique();
            entity.HasOne(e => e.Aspect).WithMany(a => a.Versions).HasForeignKey(e => e.AspectId);
        });

        modelBuilder.Entity<Rating>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.HasIndex(e => new { e.AspectId, e.UserId }).IsUnique();
            entity.HasOne(e => e.Aspect).WithMany(a => a.Ratings).HasForeignKey(e => e.AspectId);
        });

        modelBuilder.Entity<Download>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.HasIndex(e => e.DownloadedAt);
        });
    }
}

public class Aspect
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Name { get; set; } = string.Empty;
    public string DisplayName { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string Type { get; set; } = "backend"; // backend, frontend, full
    public Guid OwnerId { get; set; }
    public string OwnerName { get; set; } = string.Empty;
    public string License { get; set; } = "MIT";
    public string? Homepage { get; set; }
    public string? Repository { get; set; }
    public string LatestVersion { get; set; } = "0.0.0";
    public int TotalDownloads { get; set; } = 0;
    public double AverageRating { get; set; } = 0;
    public int RatingCount { get; set; } = 0;
    public string[] Tags { get; set; } = Array.Empty<string>();
    public bool IsFeatured { get; set; } = false;
    public bool IsVerified { get; set; } = false;
    public bool IsPrivate { get; set; } = false;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public ICollection<AspectVersion> Versions { get; set; } = new List<AspectVersion>();
    public ICollection<Rating> Ratings { get; set; } = new List<Rating>();
}

public class AspectVersion
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AspectId { get; set; }
    public string Version { get; set; } = string.Empty;
    public string? Changelog { get; set; }
    public string? Readme { get; set; }
    public string ArtifactUrl { get; set; } = string.Empty;
    public string Checksum { get; set; } = string.Empty;
    public long SizeBytes { get; set; }
    public string? Signature { get; set; }
    public string? SignerPublicKey { get; set; }
    public bool IsSigned { get; set; } = false;
    public string? Manifest { get; set; } // JSON
    public string Status { get; set; } = "published"; // draft, pending, published, deprecated
    public int Downloads { get; set; } = 0;
    public DateTime PublishedAt { get; set; } = DateTime.UtcNow;

    public Aspect Aspect { get; set; } = null!;
}

public class Rating
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AspectId { get; set; }
    public Guid UserId { get; set; }
    public string Username { get; set; } = string.Empty;
    public int Stars { get; set; } // 1-5
    public string? Review { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public Aspect Aspect { get; set; } = null!;
}

public class Download
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AspectVersionId { get; set; }
    public Guid? UserId { get; set; }
    public string? IpAddress { get; set; }
    public string? UserAgent { get; set; }
    public DateTime DownloadedAt { get; set; } = DateTime.UtcNow;
}
