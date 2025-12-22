using Microsoft.EntityFrameworkCore;

namespace SGAS.EmailsService.Data;

public class EmailsDbContext : DbContext
{
    public EmailsDbContext(DbContextOptions<EmailsDbContext> options) : base(options) { }
    public DbSet<EmailQueue> EmailQueue => Set<EmailQueue>();
    public DbSet<EmailTemplate> EmailTemplates => Set<EmailTemplate>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<EmailQueue>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.HasIndex(e => e.Status);
            entity.HasIndex(e => e.ScheduledAt);
        });

        modelBuilder.Entity<EmailTemplate>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.HasIndex(e => e.Name).IsUnique();
        });

        // Seed templates
        modelBuilder.Entity<EmailTemplate>().HasData(
            new EmailTemplate { Id = Guid.Parse("00000001-0000-0000-0000-000000000001"), Name = "welcome", Subject = "¡Bienvenido a SGAS!", Body = WelcomeTemplate },
            new EmailTemplate { Id = Guid.Parse("00000002-0000-0000-0000-000000000001"), Name = "password-reset", Subject = "Restablecer contraseña", Body = PasswordResetTemplate },
            new EmailTemplate { Id = Guid.Parse("00000003-0000-0000-0000-000000000001"), Name = "aspect-published", Subject = "Tu aspecto ha sido publicado", Body = AspectPublishedTemplate }
        );
    }

    private const string WelcomeTemplate = @"
<h1>¡Bienvenido a SGAS, @Model.Username!</h1>
<p>Gracias por registrarte en el Sistema Gestor de Aspectos.</p>
<p>Ya puedes comenzar a explorar y publicar aspectos.</p>
<a href=""@Model.DashboardUrl"">Ir al Dashboard</a>";

    private const string PasswordResetTemplate = @"
<h1>Restablecer contraseña</h1>
<p>Hola @Model.Username,</p>
<p>Has solicitado restablecer tu contraseña. Haz clic en el siguiente enlace:</p>
<a href=""@Model.ResetUrl"">Restablecer contraseña</a>
<p>Este enlace expira en 24 horas.</p>";

    private const string AspectPublishedTemplate = @"
<h1>¡Tu aspecto ha sido publicado!</h1>
<p>@Model.AspectName v@Model.Version está ahora disponible en el Marketplace.</p>
<a href=""@Model.AspectUrl"">Ver en Marketplace</a>";
}

public class EmailQueue
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string To { get; set; } = string.Empty;
    public string? Cc { get; set; }
    public string? Bcc { get; set; }
    public string Subject { get; set; } = string.Empty;
    public string Body { get; set; } = string.Empty;
    public bool IsHtml { get; set; } = true;
    public string Status { get; set; } = "pending"; // pending, sending, sent, failed
    public int RetryCount { get; set; } = 0;
    public string? LastError { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? ScheduledAt { get; set; }
    public DateTime? SentAt { get; set; }
}

public class EmailTemplate
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Name { get; set; } = string.Empty;
    public string Subject { get; set; } = string.Empty;
    public string Body { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }
}
