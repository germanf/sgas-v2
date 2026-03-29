using System.Text.Json;
using SGAS.LoginService.Services;
using SGAS.LoginService.Validation;
using SGAS.LoginService.Contracts;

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
    private readonly IMCPValidator _mcpValidator;

    public LoginEventConsumer(
        IEventBus eventBus,
        IServiceProvider serviceProvider,
        ILogger<LoginEventConsumer> logger,
        IMCPValidator mcpValidator)
    {
        _eventBus = eventBus;
        _serviceProvider = serviceProvider;
        _logger = logger;
        _mcpValidator = mcpValidator;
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
            var message = JsonSerializer.Deserialize<LoginRequest>(messageBody, new JsonSerializerOptions
            {
                PropertyNameCaseInsensitive = true
            });

            if (message == null)
            {
                _logger.LogWarning("Mensaje de login vacío o inválido");
                return;
            }

            // 1. VALIDACIÓN PROTOCOLO MCP
            var protocolResult = _mcpValidator.ValidateEvent(message);
            if (!protocolResult.IsValid)
            {
                _logger.LogError("MCP protocol error: {Error}", protocolResult.Message);
                // En caso de error de protocolo, rechazamos sin procesar
                return;
            }

            // 2. VALIDACIÓN VERSIÓN DE EVENTO
            var versionResult = _mcpValidator.ValidateEventVersion("login.request", 1, message);
            if (!versionResult.IsValid)
            {
                _logger.LogError("Incompatible event version: {Error}", versionResult.Message);
                // Rechazamos si la versión no es compatible
                return;
            }

            // 3. LÓGICA DE NEGOCIO
            var payload = message.Payload;

            _logger.LogInformation("Validación MCP exitosa. Procesando login para {Email}", 
                payload.Email);

            // Procesar login
            var result = await authService.LoginAsync(
                new DTOs.LoginRequest(payload.Email, payload.PasswordHash),
                null,
                null
            );

            // Publicar respuesta con MCP headers
            var responseEvent = new LoginResponse
            {
                CorrelationId = message.CorrelationId,
                IssuedAt = DateTime.UtcNow,
                Actor = new Actor { Id = Guid.NewGuid(), Type = "service" },
                Payload = new LoginResponsePayload
                {
                    Success = result.Success,
                    Message = result.Message,
                    AccessToken = result.Data?.AccessToken,
                    RefreshToken = result.Data?.RefreshToken,
                    ExpiresAt = result.Data?.ExpiresAt
                }
            };

            await _eventBus.PublishAsync("login.response", responseEvent);

            _logger.LogInformation(
                "Published: login.response (correlation_id: {CorrelationId}, success: {Success})",
                message.CorrelationId,
                result.Success);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error procesando login.request");
        }
    }
}
