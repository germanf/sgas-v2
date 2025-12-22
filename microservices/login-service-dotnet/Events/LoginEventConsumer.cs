using System.Text.Json;
using SGAS.LoginService.Services;

namespace SGAS.LoginService.Events;

/// <summary>
/// Consumidor de eventos de login desde el bus.
/// Escucha eventos 'login.request' y responde con 'login.response'.
/// </summary>
public class LoginEventConsumer : BackgroundService
{
    private readonly IEventBus _eventBus;
    private readonly IServiceProvider _serviceProvider;
    private readonly ILogger<LoginEventConsumer> _logger;

    public LoginEventConsumer(
        IEventBus eventBus,
        IServiceProvider serviceProvider,
        ILogger<LoginEventConsumer> logger)
    {
        _eventBus = eventBus;
        _serviceProvider = serviceProvider;
        _logger = logger;
    }

    protected override Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _logger.LogInformation("LoginEventConsumer iniciado");

        // Suscribirse a eventos de login
        _eventBus.Subscribe("login.request", HandleLoginRequest);

        return Task.CompletedTask;
    }

    private async Task HandleLoginRequest(string eventType, string messageBody)
    {
        _logger.LogDebug("Evento recibido: {EventType}", eventType);

        try
        {
            using var scope = _serviceProvider.CreateScope();
            var authService = scope.ServiceProvider.GetRequiredService<IAuthService>();

            // Parsear el mensaje
            var message = JsonSerializer.Deserialize<EventMessage<LoginRequestPayload>>(messageBody, new JsonSerializerOptions
            {
                PropertyNameCaseInsensitive = true
            });

            if (message?.Payload == null)
            {
                _logger.LogWarning("Payload de login vacío");
                return;
            }

            var payload = message.Payload;

            // Procesar login
            var result = await authService.LoginAsync(
                new DTOs.LoginRequest(payload.Username, payload.Password),
                payload.IpAddress,
                payload.UserAgent
            );

            // Publicar respuesta
            await _eventBus.PublishAsync("login.response", new
            {
                CorrelationId = message.CorrelationId,
                Success = result.Success,
                Message = result.Message,
                Data = result.Data != null ? new
                {
                    AccessToken = result.Data.AccessToken,
                    RefreshToken = result.Data.RefreshToken,
                    ExpiresAt = result.Data.ExpiresAt,
                    User = result.Data.User
                } : null
            }, message.CorrelationId);

            _logger.LogInformation("Login procesado para {Username}: {Success}", 
                payload.Username, result.Success);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error procesando login.request");
        }
    }
}

// Clases auxiliares para deserialización
public class EventMessage<T>
{
    public string Id { get; set; } = string.Empty;
    public string Type { get; set; } = string.Empty;
    public string Source { get; set; } = string.Empty;
    public string Timestamp { get; set; } = string.Empty;
    public string CorrelationId { get; set; } = string.Empty;
    public T? Payload { get; set; }
}

public class LoginRequestPayload
{
    public string Username { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
    public string? IpAddress { get; set; }
    public string? UserAgent { get; set; }
}
