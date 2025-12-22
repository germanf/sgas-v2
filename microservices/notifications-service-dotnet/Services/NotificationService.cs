using Microsoft.EntityFrameworkCore;
using SGAS.NotificationsService.Data;

namespace SGAS.NotificationsService.Services;

public interface INotificationService
{
    Task<Notification> CreateAsync(Guid userId, string type, string title, string message, string channel = "in-app", string? actionUrl = null);
    Task<IEnumerable<Notification>> GetByUserAsync(Guid userId, bool unreadOnly = false, int limit = 50);
    Task<int> GetUnreadCountAsync(Guid userId);
    Task MarkAsReadAsync(Guid notificationId);
    Task MarkAllAsReadAsync(Guid userId);
    Task DeleteAsync(Guid notificationId);
}

public class NotificationService : INotificationService
{
    private readonly NotificationsDbContext _db;
    private readonly ILogger<NotificationService> _logger;

    public NotificationService(NotificationsDbContext db, ILogger<NotificationService> logger)
    {
        _db = db;
        _logger = logger;
    }

    public async Task<Notification> CreateAsync(Guid userId, string type, string title, string message, string channel = "in-app", string? actionUrl = null)
    {
        var notification = new Notification
        {
            UserId = userId,
            Type = type,
            Title = title,
            Message = message,
            Channel = channel,
            ActionUrl = actionUrl
        };

        _db.Notifications.Add(notification);
        await _db.SaveChangesAsync();

        _logger.LogInformation("Notification created for user {UserId}: {Title}", userId, title);
        return notification;
    }

    public async Task<IEnumerable<Notification>> GetByUserAsync(Guid userId, bool unreadOnly = false, int limit = 50)
    {
        var query = _db.Notifications.Where(n => n.UserId == userId);
        if (unreadOnly) query = query.Where(n => n.ReadAt == null);
        return await query.OrderByDescending(n => n.CreatedAt).Take(limit).ToListAsync();
    }

    public async Task<int> GetUnreadCountAsync(Guid userId)
    {
        return await _db.Notifications.CountAsync(n => n.UserId == userId && n.ReadAt == null);
    }

    public async Task MarkAsReadAsync(Guid notificationId)
    {
        var notification = await _db.Notifications.FindAsync(notificationId);
        if (notification != null)
        {
            notification.ReadAt = DateTime.UtcNow;
            await _db.SaveChangesAsync();
        }
    }

    public async Task MarkAllAsReadAsync(Guid userId)
    {
        await _db.Notifications
            .Where(n => n.UserId == userId && n.ReadAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(n => n.ReadAt, DateTime.UtcNow));
    }

    public async Task DeleteAsync(Guid notificationId)
    {
        var notification = await _db.Notifications.FindAsync(notificationId);
        if (notification != null)
        {
            _db.Notifications.Remove(notification);
            await _db.SaveChangesAsync();
        }
    }
}
