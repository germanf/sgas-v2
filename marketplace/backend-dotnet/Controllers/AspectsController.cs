using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SGAS.Marketplace.Services;
using System.Security.Claims;

namespace SGAS.Marketplace.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AspectsController : ControllerBase
{
    private readonly IAspectService _aspectService;
    private readonly IStorageService _storageService;
    private readonly ISignatureService _signatureService;
    private readonly ILogger<AspectsController> _logger;

    public AspectsController(
        IAspectService aspectService,
        IStorageService storageService,
        ISignatureService signatureService,
        ILogger<AspectsController> logger)
    {
        _aspectService = aspectService;
        _storageService = storageService;
        _signatureService = signatureService;
        _logger = logger;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll(
        [FromQuery] string? type,
        [FromQuery] string? tag,
        [FromQuery] bool? featured,
        [FromQuery] string sort = "createdAt",
        [FromQuery] string order = "desc",
        [FromQuery] int limit = 20,
        [FromQuery] int offset = 0)
    {
        var filter = new AspectFilter(type, tag, featured, sort, order, limit, offset);
        var aspects = await _aspectService.GetAllAsync(filter);
        return Ok(new { data = aspects, limit, offset });
    }

    [HttpGet("search")]
    public async Task<IActionResult> Search([FromQuery] string q, [FromQuery] int limit = 20)
    {
        if (string.IsNullOrWhiteSpace(q))
            return BadRequest(new { error = "Query parameter 'q' is required" });

        var aspects = await _aspectService.SearchAsync(q, limit);
        return Ok(new { data = aspects, query = q });
    }

    [HttpGet("{name}")]
    public async Task<IActionResult> GetByName(string name)
    {
        var aspect = await _aspectService.GetByNameAsync(name);
        if (aspect == null)
            return NotFound(new { error = $"Aspect '{name}' not found" });
        return Ok(aspect);
    }

    [HttpGet("{name}/{version}")]
    public async Task<IActionResult> GetVersion(string name, string version)
    {
        var aspectVersion = await _aspectService.GetVersionAsync(name, version);
        if (aspectVersion == null)
            return NotFound(new { error = $"Version '{version}' of aspect '{name}' not found" });
        return Ok(aspectVersion);
    }

    [HttpGet("{name}/{version}/download")]
    public async Task<IActionResult> Download(string name, string version)
    {
        var aspectVersion = await _aspectService.GetVersionAsync(name, version);
        if (aspectVersion == null)
            return NotFound(new { error = $"Version not found" });

        try
        {
            var stream = await _storageService.DownloadArtifactAsync(name, version);

            // Registrar descarga
            var userId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            await _aspectService.IncrementDownloadAsync(
                aspectVersion.Id,
                userId != null ? Guid.Parse(userId) : null,
                HttpContext.Connection.RemoteIpAddress?.ToString(),
                Request.Headers.UserAgent
            );

            return File(stream, "application/gzip", $"{name}-{version}.tar.gz");
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error downloading artifact");
            return StatusCode(500, new { error = "Error downloading artifact" });
        }
    }

    [HttpPost]
    [Authorize]
    public async Task<IActionResult> Create([FromBody] CreateAspectRequest request)
    {
        var userId = Guid.Parse(User.FindFirst(ClaimTypes.NameIdentifier)!.Value);
        var username = User.FindFirst(ClaimTypes.Name)?.Value ?? "unknown";

        try
        {
            var aspect = await _aspectService.CreateAsync(request, userId, username);
            return CreatedAtAction(nameof(GetByName), new { name = aspect.Name }, aspect);
        }
        catch (Exception ex)
        {
            return BadRequest(new { error = ex.Message });
        }
    }

    [HttpPost("{name}/versions")]
    [Authorize]
    public async Task<IActionResult> PublishVersion(string name, [FromBody] PublishVersionRequest request)
    {
        try
        {
            var version = await _aspectService.PublishVersionAsync(name, request);
            return CreatedAtAction(nameof(GetVersion), new { name, version = version.Version }, version);
        }
        catch (Exception ex)
        {
            return BadRequest(new { error = ex.Message });
        }
    }

    [HttpPost("publish")]
    [Authorize]
    public async Task<IActionResult> Publish([FromForm] PublishRequest request)
    {
        var userId = Guid.Parse(User.FindFirst(ClaimTypes.NameIdentifier)!.Value);
        var username = User.FindFirst(ClaimTypes.Name)?.Value ?? "unknown";

        if (request.Artifact == null || request.Artifact.Length == 0)
            return BadRequest(new { error = "Artifact file is required" });

        try
        {
            // Leer y verificar el artefacto
            using var memoryStream = new MemoryStream();
            await request.Artifact.CopyToAsync(memoryStream);
            var artifactData = memoryStream.ToArray();

            // Verificar checksum
            var computedChecksum = _signatureService.ComputeChecksum(artifactData);
            if (!string.IsNullOrEmpty(request.Checksum) && request.Checksum != computedChecksum)
                return BadRequest(new { error = "Checksum mismatch" });

            // Verificar firma si se proporciona
            if (!string.IsNullOrEmpty(request.Signature) && !string.IsNullOrEmpty(request.PublicKey))
            {
                var isValid = await _signatureService.VerifySignatureAsync(artifactData, request.Signature, request.PublicKey);
                if (!isValid)
                    return BadRequest(new { error = "Invalid signature" });
            }

            // Crear o actualizar aspecto
            var existingAspect = await _aspectService.GetByNameAsync(request.Name);
            if (existingAspect == null)
            {
                await _aspectService.CreateAsync(new CreateAspectRequest(
                    request.Name, request.DisplayName, request.Description ?? "",
                    request.Type ?? "backend", request.License, null, null, request.Tags, false
                ), userId, username);
            }

            // Subir artefacto
            memoryStream.Position = 0;
            var artifactUrl = await _storageService.UploadArtifactAsync(request.Name, request.Version, memoryStream, artifactData.Length);

            // Publicar versión
            var version = await _aspectService.PublishVersionAsync(request.Name, new PublishVersionRequest(
                request.Version,
                request.Changelog,
                request.Readme,
                artifactUrl,
                computedChecksum,
                artifactData.Length,
                request.Signature,
                request.PublicKey,
                request.Manifest,
                request.IsDraft ?? false
            ));

            return Ok(new
            {
                success = true,
                aspect = request.Name,
                version = version.Version,
                url = $"/aspects/{request.Name}",
                install = $"sgas install {username}/{request.Name}@{request.Version}"
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error publishing aspect");
            return StatusCode(500, new { error = ex.Message });
        }
    }

    [HttpDelete("{name}")]
    [Authorize]
    public async Task<IActionResult> Delete(string name)
    {
        var userId = Guid.Parse(User.FindFirst(ClaimTypes.NameIdentifier)!.Value);
        var deleted = await _aspectService.DeleteAsync(name, userId);

        if (!deleted)
            return NotFound(new { error = "Aspect not found or not authorized" });

        return NoContent();
    }
}

public record PublishRequest(
    string Name,
    string Version,
    IFormFile? Artifact,
    string? DisplayName = null,
    string? Description = null,
    string? Type = null,
    string? License = null,
    string? Changelog = null,
    string? Readme = null,
    string? Checksum = null,
    string? Signature = null,
    string? PublicKey = null,
    string? Manifest = null,
    string[]? Tags = null,
    bool? IsDraft = false
);
