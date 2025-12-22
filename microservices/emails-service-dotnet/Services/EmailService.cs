using Microsoft.EntityFrameworkCore;
using MailKit.Net.Smtp;
using MimeKit;
using SGAS.EmailsService.Data;

namespace SGAS.EmailsService.Services;

public interface IEmailService
{
    Task<EmailQueue> QueueEmailAsync(string to, string subject, string body, bool isHtml = true, DateTime? scheduledAt = null);
    Task<EmailQueue> SendTemplateEmailAsync(string to, string templateName, object model);
    Task<bool> SendEmailAsync(EmailQueue email);
    Task<IEnumerable<EmailQueue>> GetQueuedEmailsAsync(int limit = 50);
}

public class EmailService : IEmailService
{
    private readonly EmailsDbContext _db;
    private readonly IConfiguration _config;
    private readonly ITemplateService _templateService;
    private readonly ILogger<EmailService> _logger;

    public EmailService(EmailsDbContext db, IConfiguration config, ITemplateService templateService, ILogger<EmailService> logger)
    {
        _db = db;
        _config = config;
        _templateService = templateService;
        _logger = logger;
    }

    public async Task<EmailQueue> QueueEmailAsync(string to, string subject, string body, bool isHtml = true, DateTime? scheduledAt = null)
    {
        var email = new EmailQueue
        {
            To = to,
            Subject = subject,
            Body = body,
            IsHtml = isHtml,
            ScheduledAt = scheduledAt ?? DateTime.UtcNow
        };

        _db.EmailQueue.Add(email);
        await _db.SaveChangesAsync();

        _logger.LogInformation("Email queued for {To}: {Subject}", to, subject);
        return email;
    }

    public async Task<EmailQueue> SendTemplateEmailAsync(string to, string templateName, object model)
    {
        var template = await _db.EmailTemplates.FirstOrDefaultAsync(t => t.Name == templateName && t.IsActive);
        if (template == null)
            throw new InvalidOperationException($"Template '{templateName}' not found");

        var subject = await _templateService.RenderAsync(template.Subject, model);
        var body = await _templateService.RenderAsync(template.Body, model);

        return await QueueEmailAsync(to, subject, body);
    }

    public async Task<bool> SendEmailAsync(EmailQueue email)
    {
        try
        {
            email.Status = "sending";
            await _db.SaveChangesAsync();

            var message = new MimeMessage();
            message.From.Add(new MailboxAddress(
                _config["Smtp:FromName"] ?? "SGAS",
                _config["Smtp:FromAddress"] ?? "noreply@sgas.local"
            ));
            message.To.Add(MailboxAddress.Parse(email.To));
            
            if (!string.IsNullOrEmpty(email.Cc))
                message.Cc.Add(MailboxAddress.Parse(email.Cc));
            if (!string.IsNullOrEmpty(email.Bcc))
                message.Bcc.Add(MailboxAddress.Parse(email.Bcc));

            message.Subject = email.Subject;

            var bodyBuilder = new BodyBuilder();
            if (email.IsHtml)
                bodyBuilder.HtmlBody = email.Body;
            else
                bodyBuilder.TextBody = email.Body;

            message.Body = bodyBuilder.ToMessageBody();

            using var client = new SmtpClient();
            await client.ConnectAsync(
                _config["Smtp:Host"] ?? "localhost",
                _config.GetValue<int>("Smtp:Port", 25),
                _config.GetValue<bool>("Smtp:UseSsl", false)
            );

            var username = _config["Smtp:Username"];
            var password = _config["Smtp:Password"];
            if (!string.IsNullOrEmpty(username))
                await client.AuthenticateAsync(username, password);

            await client.SendAsync(message);
            await client.DisconnectAsync(true);

            email.Status = "sent";
            email.SentAt = DateTime.UtcNow;
            await _db.SaveChangesAsync();

            _logger.LogInformation("Email sent to {To}", email.To);
            return true;
        }
        catch (Exception ex)
        {
            email.Status = "failed";
            email.RetryCount++;
            email.LastError = ex.Message;
            await _db.SaveChangesAsync();

            _logger.LogError(ex, "Failed to send email to {To}", email.To);
            return false;
        }
    }

    public async Task<IEnumerable<EmailQueue>> GetQueuedEmailsAsync(int limit = 50)
    {
        return await _db.EmailQueue
            .Where(e => e.Status == "pending" && e.ScheduledAt <= DateTime.UtcNow && e.RetryCount < 3)
            .OrderBy(e => e.ScheduledAt)
            .Take(limit)
            .ToListAsync();
    }
}

public interface ITemplateService
{
    Task<string> RenderAsync(string template, object model);
}

public class TemplateService : ITemplateService
{
    public Task<string> RenderAsync(string template, object model)
    {
        // Simple placeholder replacement (en producción usar RazorLight)
        var result = template;
        foreach (var prop in model.GetType().GetProperties())
        {
            var value = prop.GetValue(model)?.ToString() ?? "";
            result = result.Replace($"@Model.{prop.Name}", value);
        }
        return Task.FromResult(result);
    }
}
