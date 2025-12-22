using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SGAS.ProfileService.DTOs;
using SGAS.ProfileService.Services;
using System.Security.Claims;

namespace SGAS.ProfileService.Controllers;

[ApiController]
[Route("api/[controller]")]
public class ProfilesController : ControllerBase
{
    private readonly IProfileService _profileService;
    private readonly ILogger<ProfilesController> _logger;

    public ProfilesController(IProfileService profileService, ILogger<ProfilesController> logger)
    {
        _profileService = profileService;
        _logger = logger;
    }

    [HttpGet]
    public async Task<IActionResult> GetPublicProfiles([FromQuery] int limit = 20, [FromQuery] int offset = 0)
    {
        var profiles = await _profileService.GetPublicProfilesAsync(limit, offset);
        return Ok(profiles);
    }

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> GetById(Guid id)
    {
        var profile = await _profileService.GetByIdAsync(id);
        if (profile == null) return NotFound(new { error = "Perfil no encontrado" });
        return Ok(profile);
    }

    [HttpGet("user/{userId:guid}")]
    public async Task<IActionResult> GetByUserId(Guid userId)
    {
        var profile = await _profileService.GetByUserIdAsync(userId);
        if (profile == null) return NotFound(new { error = "Perfil no encontrado" });
        return Ok(profile);
    }

    [HttpGet("me")]
    [Authorize]
    public async Task<IActionResult> GetMyProfile()
    {
        var userId = GetUserId();
        var profile = await _profileService.GetByUserIdAsync(userId);
        
        if (profile == null)
        {
            // Auto-crear perfil si no existe
            profile = await _profileService.CreateAsync(new CreateProfileRequest(
                UserId: userId,
                DisplayName: User.FindFirst(ClaimTypes.Name)?.Value ?? "Usuario"
            ));
        }
        
        return Ok(profile);
    }

    [HttpPost]
    [Authorize]
    public async Task<IActionResult> Create([FromBody] CreateProfileRequest request)
    {
        var userId = GetUserId();
        
        // Verificar que no exista
        var existing = await _profileService.GetByUserIdAsync(userId);
        if (existing != null)
        {
            return Conflict(new { error = "Ya existe un perfil para este usuario" });
        }

        var profile = await _profileService.CreateAsync(request with { UserId = userId });
        return CreatedAtAction(nameof(GetByUserId), new { userId = profile.UserId }, profile);
    }

    [HttpPut("me")]
    [Authorize]
    public async Task<IActionResult> UpdateMyProfile([FromBody] UpdateProfileRequest request)
    {
        var userId = GetUserId();
        var profile = await _profileService.UpdateAsync(userId, request);
        
        if (profile == null)
        {
            return NotFound(new { error = "Perfil no encontrado" });
        }
        
        return Ok(profile);
    }

    [HttpDelete("me")]
    [Authorize]
    public async Task<IActionResult> DeleteMyProfile()
    {
        var userId = GetUserId();
        var deleted = await _profileService.DeleteAsync(userId);
        
        if (!deleted)
        {
            return NotFound(new { error = "Perfil no encontrado" });
        }
        
        return NoContent();
    }

    private Guid GetUserId()
    {
        var claim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
        return Guid.TryParse(claim, out var id) ? id : Guid.Empty;
    }
}
