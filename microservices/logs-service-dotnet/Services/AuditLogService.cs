using Microsoft.EntityFrameworkCore;
using SGAS.LogsService.Data;

namespace SGAS.LogsService.Services;

public interface IAuditLogService
{
    Task<AuditLog> LogAsync(AuditLog log);
    Task<IEnumerable<AuditLog>> SearchAsync(AuditLogSearchParams search);
    Task<IEnumerable<AuditLog>> GetByUserAsync(Guid userId, int limit = 100);
    Task<IEnumerable<object>> GetStatisticsAsync(DateTime from, DateTime to);
}

public record AuditLogSearchParams(
    string? Service = null,
    string? Action = null,
    Guid? UserId = null,
    string? Level = null,
    DateTime? From = null,
    DateTime? To = null,
    int Limit = 100
);

public class AuditLogService : IAuditLogService
{
    private readonly LogsDbContext _db;
    private readonly IElasticsearchService _elastic;
    private readonly ILogger<AuditLogService> _logger;

    public AuditLogService(LogsDbContext db, IElasticsearchService elastic, ILogger<AuditLogService> logger)
    {
        _db = db;
        _elastic = elastic;
        _logger = logger;
    }

    public async Task<AuditLog> LogAsync(AuditLog log)
    {
        _db.AuditLogs.Add(log);
        await _db.SaveChangesAsync();

        // También indexar en Elasticsearch para búsqueda rápida
        await _elastic.IndexLogAsync(log);

        return log;
    }

    public async Task<IEnumerable<AuditLog>> SearchAsync(AuditLogSearchParams search)
    {
        var query = _db.AuditLogs.AsQueryable();

        if (!string.IsNullOrEmpty(search.Service))
            query = query.Where(l => l.Service == search.Service);
        if (!string.IsNullOrEmpty(search.Action))
            query = query.Where(l => l.Action == search.Action);
        if (search.UserId.HasValue)
            query = query.Where(l => l.UserId == search.UserId);
        if (!string.IsNullOrEmpty(search.Level))
            query = query.Where(l => l.Level == search.Level);
        if (search.From.HasValue)
            query = query.Where(l => l.Timestamp >= search.From);
        if (search.To.HasValue)
            query = query.Where(l => l.Timestamp <= search.To);

        return await query.OrderByDescending(l => l.Timestamp).Take(search.Limit).ToListAsync();
    }

    public async Task<IEnumerable<AuditLog>> GetByUserAsync(Guid userId, int limit = 100)
    {
        return await _db.AuditLogs
            .Where(l => l.UserId == userId)
            .OrderByDescending(l => l.Timestamp)
            .Take(limit)
            .ToListAsync();
    }

    public async Task<IEnumerable<object>> GetStatisticsAsync(DateTime from, DateTime to)
    {
        var stats = await _db.AuditLogs
            .Where(l => l.Timestamp >= from && l.Timestamp <= to)
            .GroupBy(l => new { l.Service, l.Action })
            .Select(g => new
            {
                Service = g.Key.Service,
                Action = g.Key.Action,
                Total = g.Count(),
                Success = g.Count(l => l.Success),
                Failed = g.Count(l => !l.Success),
                AvgDurationMs = g.Average(l => l.DurationMs)
            })
            .ToListAsync();

        return stats;
    }
}

public interface IElasticsearchService
{
    Task IndexLogAsync(AuditLog log);
    Task<IEnumerable<AuditLog>> SearchAsync(string query);
}

public class ElasticsearchService : IElasticsearchService
{
    private readonly IConfiguration _config;
    private readonly ILogger<ElasticsearchService> _logger;

    public ElasticsearchService(IConfiguration config, ILogger<ElasticsearchService> logger)
    {
        _config = config;
        _logger = logger;
    }

    public Task IndexLogAsync(AuditLog log)
    {
        // TODO: Implementar con Elastic.Clients.Elasticsearch
        _logger.LogDebug("Indexing log {Id} to Elasticsearch", log.Id);
        return Task.CompletedTask;
    }

    public Task<IEnumerable<AuditLog>> SearchAsync(string query)
    {
        // TODO: Implementar búsqueda en Elasticsearch
        return Task.FromResult<IEnumerable<AuditLog>>(Array.Empty<AuditLog>());
    }
}
