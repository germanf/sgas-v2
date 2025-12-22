using Microsoft.EntityFrameworkCore;
using SGAS.ProfileService.Data;
using SGAS.ProfileService.Models;
using SGAS.ProfileService.DTOs;
using SGAS.ProfileService.Events;

namespace SGAS.ProfileService.Services;

public interface IProfileService
{
    Task<ProfileDto?> GetByIdAsync(Guid id);
    Task<ProfileDto?> GetByUserIdAsync(Guid userId);
    Task<ProfileDto> CreateAsync(CreateProfileRequest request);
    Task<ProfileDto?> UpdateAsync(Guid userId, UpdateProfileRequest request);
    Task<bool> DeleteAsync(Guid userId);
    Task<IEnumerable<ProfileDto>> GetPublicProfilesAsync(int limit = 20, int offset = 0);
}

public class ProfileService : IProfileService
{
    private readonly ProfileDbContext _db;
    private readonly IEventBus _eventBus;
    private readonly ILogger<ProfileService> _logger;

    public ProfileService(ProfileDbContext db, IEventBus eventBus, ILogger<ProfileService> logger)
    {
        _db = db;
        _eventBus = eventBus;
        _logger = logger;
    }

    public async Task<ProfileDto?> GetByIdAsync(Guid id)
    {
        var profile = await _db.Profiles.FindAsync(id);
        return profile != null ? MapToDto(profile) : null;
    }

    public async Task<ProfileDto?> GetByUserIdAsync(Guid userId)
    {
        var profile = await _db.Profiles.FirstOrDefaultAsync(p => p.UserId == userId);
        return profile != null ? MapToDto(profile) : null;
    }

    public async Task<ProfileDto> CreateAsync(CreateProfileRequest request)
    {
        var profile = new Profile
        {
            UserId = request.UserId,
            DisplayName = request.DisplayName,
            Bio = request.Bio,
            Location = request.Location,
            Website = request.Website,
            Company = request.Company
        };

        _db.Profiles.Add(profile);
        await _db.SaveChangesAsync();

        await _eventBus.PublishAsync("profile.created", new
        {
            ProfileId = profile.Id,
            UserId = profile.UserId,
            DisplayName = profile.DisplayName,
            Timestamp = DateTime.UtcNow
        });

        _logger.LogInformation("Profile created for user {UserId}", request.UserId);
        return MapToDto(profile);
    }

    public async Task<ProfileDto?> UpdateAsync(Guid userId, UpdateProfileRequest request)
    {
        var profile = await _db.Profiles.FirstOrDefaultAsync(p => p.UserId == userId);
        if (profile == null) return null;

        if (request.DisplayName != null) profile.DisplayName = request.DisplayName;
        if (request.Bio != null) profile.Bio = request.Bio;
        if (request.Location != null) profile.Location = request.Location;
        if (request.Website != null) profile.Website = request.Website;
        if (request.Company != null) profile.Company = request.Company;
        if (request.IsPublic.HasValue) profile.IsPublic = request.IsPublic.Value;
        profile.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync();

        await _eventBus.PublishAsync("profile.updated", new
        {
            ProfileId = profile.Id,
            UserId = profile.UserId,
            Timestamp = DateTime.UtcNow
        });

        _logger.LogInformation("Profile updated for user {UserId}", userId);
        return MapToDto(profile);
    }

    public async Task<bool> DeleteAsync(Guid userId)
    {
        var profile = await _db.Profiles.FirstOrDefaultAsync(p => p.UserId == userId);
        if (profile == null) return false;

        _db.Profiles.Remove(profile);
        await _db.SaveChangesAsync();

        await _eventBus.PublishAsync("profile.deleted", new { UserId = userId, Timestamp = DateTime.UtcNow });

        return true;
    }

    public async Task<IEnumerable<ProfileDto>> GetPublicProfilesAsync(int limit = 20, int offset = 0)
    {
        var profiles = await _db.Profiles
            .Where(p => p.IsPublic)
            .OrderByDescending(p => p.CreatedAt)
            .Skip(offset)
            .Take(limit)
            .ToListAsync();

        return profiles.Select(MapToDto);
    }

    private static ProfileDto MapToDto(Profile p) => new(
        p.Id, p.UserId, p.DisplayName, p.Bio, p.AvatarUrl,
        p.Location, p.Website, p.Company, p.IsPublic, p.CreatedAt, p.UpdatedAt
    );
}
