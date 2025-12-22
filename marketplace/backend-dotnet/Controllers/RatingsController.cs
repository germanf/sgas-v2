using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SGAS.Marketplace.Data;
using System.Security.Claims;

namespace SGAS.Marketplace.Controllers;

[ApiController]
[Route("api/[controller]")]
public class RatingsController : ControllerBase
{
    private readonly MarketplaceDbContext _db;
    private readonly ILogger<RatingsController> _logger;

    public RatingsController(MarketplaceDbContext db, ILogger<RatingsController> logger)
    {
        _db = db;
        _logger = logger;
    }

    [HttpGet("aspect/{aspectName}")]
    public async Task<IActionResult> GetByAspect(string aspectName, [FromQuery] int limit = 20)
    {
        var aspect = await _db.Aspects.FirstOrDefaultAsync(a => a.Name == aspectName);
        if (aspect == null)
            return NotFound(new { error = "Aspect not found" });

        var ratings = await _db.Ratings
            .Where(r => r.AspectId == aspect.Id)
            .OrderByDescending(r => r.CreatedAt)
            .Take(limit)
            .ToListAsync();

        return Ok(new
        {
            aspect = aspectName,
            average = aspect.AverageRating,
            count = aspect.RatingCount,
            ratings
        });
    }

    [HttpPost("aspect/{aspectName}")]
    [Authorize]
    public async Task<IActionResult> Rate(string aspectName, [FromBody] RateRequest request)
    {
        if (request.Stars < 1 || request.Stars > 5)
            return BadRequest(new { error = "Stars must be between 1 and 5" });

        var userId = Guid.Parse(User.FindFirst(ClaimTypes.NameIdentifier)!.Value);
        var username = User.FindFirst(ClaimTypes.Name)?.Value ?? "unknown";

        var aspect = await _db.Aspects.FirstOrDefaultAsync(a => a.Name == aspectName);
        if (aspect == null)
            return NotFound(new { error = "Aspect not found" });

        // Check if already rated
        var existing = await _db.Ratings.FirstOrDefaultAsync(r => r.AspectId == aspect.Id && r.UserId == userId);

        if (existing != null)
        {
            existing.Stars = request.Stars;
            existing.Review = request.Review;
        }
        else
        {
            _db.Ratings.Add(new Rating
            {
                AspectId = aspect.Id,
                UserId = userId,
                Username = username,
                Stars = request.Stars,
                Review = request.Review
            });
        }

        await _db.SaveChangesAsync();

        // Recalculate average
        var ratings = await _db.Ratings.Where(r => r.AspectId == aspect.Id).ToListAsync();
        aspect.AverageRating = ratings.Average(r => r.Stars);
        aspect.RatingCount = ratings.Count;
        await _db.SaveChangesAsync();

        _logger.LogInformation("User {User} rated {Aspect} with {Stars} stars", username, aspectName, request.Stars);

        return Ok(new { success = true, average = aspect.AverageRating, count = aspect.RatingCount });
    }

    [HttpDelete("aspect/{aspectName}")]
    [Authorize]
    public async Task<IActionResult> DeleteRating(string aspectName)
    {
        var userId = Guid.Parse(User.FindFirst(ClaimTypes.NameIdentifier)!.Value);

        var aspect = await _db.Aspects.FirstOrDefaultAsync(a => a.Name == aspectName);
        if (aspect == null)
            return NotFound(new { error = "Aspect not found" });

        var rating = await _db.Ratings.FirstOrDefaultAsync(r => r.AspectId == aspect.Id && r.UserId == userId);
        if (rating == null)
            return NotFound(new { error = "Rating not found" });

        _db.Ratings.Remove(rating);
        await _db.SaveChangesAsync();

        // Recalculate average
        var ratings = await _db.Ratings.Where(r => r.AspectId == aspect.Id).ToListAsync();
        if (ratings.Count > 0)
        {
            aspect.AverageRating = ratings.Average(r => r.Stars);
            aspect.RatingCount = ratings.Count;
        }
        else
        {
            aspect.AverageRating = 0;
            aspect.RatingCount = 0;
        }
        await _db.SaveChangesAsync();

        return NoContent();
    }
}

public record RateRequest(int Stars, string? Review = null);
