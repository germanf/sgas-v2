using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SGAS.EmailsService.Data;
using SGAS.EmailsService.Services;

namespace SGAS.EmailsService.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class EmailsController : ControllerBase
{
    private readonly IEmailService _emailService;
    private readonly EmailsDbContext _db;

    public EmailsController(IEmailService emailService, EmailsDbContext db)
    {
        _emailService = emailService;
        _db = db;
    }

    [HttpPost("send")]
    public async Task<IActionResult> SendEmail([FromBody] SendEmailRequest request)
    {
        var email = await _emailService.QueueEmailAsync(
            request.To, request.Subject, request.Body, request.IsHtml ?? true, request.ScheduledAt
        );
        return CreatedAtAction(nameof(GetById), new { id = email.Id }, email);
    }

    [HttpPost("send-template")]
    public async Task<IActionResult> SendTemplateEmail([FromBody] SendTemplateEmailRequest request)
    {
        try
        {
            var email = await _emailService.SendTemplateEmailAsync(request.To, request.Template, request.Data);
            return CreatedAtAction(nameof(GetById), new { id = email.Id }, email);
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
    }

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> GetById(Guid id)
    {
        var email = await _db.EmailQueue.FindAsync(id);
        if (email == null) return NotFound();
        return Ok(email);
    }

    [HttpGet("queue")]
    public async Task<IActionResult> GetQueue([FromQuery] int limit = 50)
    {
        var emails = await _emailService.GetQueuedEmailsAsync(limit);
        return Ok(emails);
    }

    [HttpGet("templates")]
    public async Task<IActionResult> GetTemplates()
    {
        var templates = await _db.EmailTemplates.Where(t => t.IsActive).ToListAsync();
        return Ok(templates);
    }

    [HttpPost("templates")]
    public async Task<IActionResult> CreateTemplate([FromBody] CreateTemplateRequest request)
    {
        var template = new EmailTemplate
        {
            Name = request.Name,
            Subject = request.Subject,
            Body = request.Body
        };
        _db.EmailTemplates.Add(template);
        await _db.SaveChangesAsync();
        return Created($"/api/emails/templates/{template.Id}", template);
    }
}

public record SendEmailRequest(string To, string Subject, string Body, bool? IsHtml = true, DateTime? ScheduledAt = null);
public record SendTemplateEmailRequest(string To, string Template, Dictionary<string, string> Data);
public record CreateTemplateRequest(string Name, string Subject, string Body);
