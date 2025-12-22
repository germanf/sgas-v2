using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SGAS.LogsService.Services;
using SGAS.LogsService.Data;
using System.Security.Claims;

namespace SGAS.LogsService.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Policy = "AdminOnly")]
public class LogsController : ControllerBase
{
    private readonly IAuditLogService _logService;

    public LogsController(IAuditLogService logService) => _logService = logService;

    [HttpGet]
    public async Task<IActionResult> Search(
        [FromQuery] string? service, [FromQuery] string? action, [FromQuery] Guid? userId,
        [FromQuery] string? level, [FromQuery] DateTime? from, [FromQuery] DateTime? to, [FromQuery] int limit = 100)
    {
        var logs = await _logService.SearchAsync(new AuditLogSearchParams(service, action, userId, level, from, to, limit));
        return Ok(logs);
    }

    [HttpGet("user/{userId:guid}")]
    public async Task<IActionResult> GetByUser(Guid userId, [FromQuery] int limit = 100)
    {
        var logs = await _logService.GetByUserAsync(userId, limit);
        return Ok(logs);
    }

    [HttpGet("statistics")]
    public async Task<IActionResult> GetStatistics([FromQuery] DateTime? from, [FromQuery] DateTime? to)
    {
        var fromDate = from ?? DateTime.UtcNow.AddDays(-7);
        var toDate = to ?? DateTime.UtcNow;
        var stats = await _logService.GetStatisticsAsync(fromDate, toDate);
        return Ok(stats);
    }

    [HttpPost]
    [AllowAnonymous] // Para que otros servicios puedan enviar logs
    public async Task<IActionResult> Create([FromBody] CreateLogRequest request)
    {
        var log = new AuditLog
        {
            UserId = request.UserId,
            Username = request.Username,
            Service = request.Service,
            Action = request.Action,
            Resource = request.Resource,
            ResourceId = request.ResourceId,
            Level = request.Level ?? "info",
            Details = request.Details,
            IpAddress = request.IpAddress ?? HttpContext.Connection.RemoteIpAddress?.ToString(),
            UserAgent = request.UserAgent ?? Request.Headers.UserAgent.ToString(),
            DurationMs = request.DurationMs,
            Success = request.Success ?? true,
            ErrorMessage = request.ErrorMessage
        };

        await _logService.LogAsync(log);
        return Created($"/api/logs/{log.Id}", log);
    }
}

public record CreateLogRequest(
    string Service,
    string Action,
    Guid? UserId = null,
    string? Username = null,
    string? Resource = null,
    string? ResourceId = null,
    string? Level = null,
    string? Details = null,
    string? IpAddress = null,
    string? UserAgent = null,
    long? DurationMs = null,
    bool? Success = null,
    string? ErrorMessage = null
);
