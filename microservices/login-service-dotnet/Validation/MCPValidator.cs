using System.ComponentModel.DataAnnotations;
using SGAS.LoginService.Contracts;
using Microsoft.Extensions.Logging;

namespace SGAS.LoginService.Validation;

/// <summary>
/// Validates MCP (Message & Control Protocol) compliance
/// Ensures all events follow the TOON contract format
/// </summary>
public interface IMCPValidator
{
    /// <summary>
    /// Validate event conforms to MCP structure (not business logic)
    /// </summary>
    ValidationResult ValidateEvent(MCPEvent @event);

    /// <summary>
    /// Validate event against known contract version
    /// </summary>
    ValidationResult ValidateEventVersion(string eventName, int majorVersion, MCPEvent @event);
}

public class MCPValidator : IMCPValidator
{
    private readonly ILogger<MCPValidator> _logger;

    public MCPValidator(ILogger<MCPValidator> logger)
    {
        _logger = logger;
    }

    public ValidationResult ValidateEvent(MCPEvent @event)
    {
        if (@event == null)
            return ValidationResult.Error("Event cannot be null");

        // Validate MCP protocol headers
        if (@event.CorrelationId == Guid.Empty)
            return ValidationResult.Error("correlation_id is required and must not be empty");

        if (@event.IssuedAt == default)
            return ValidationResult.Error("issued_at is required");

        if (@event.Actor == null)
            return ValidationResult.Error("actor is required");

        if (@event.Actor.Id == Guid.Empty)
            return ValidationResult.Error("actor.id must not be empty");

        if (string.IsNullOrWhiteSpace(@event.Actor.Type))
            return ValidationResult.Error("actor.type must not be empty");

        // Validate actor type is known
        var validActorTypes = new[] { "user", "service", "system" };
        if (!validActorTypes.Contains(@event.Actor.Type.ToLower()))
            return ValidationResult.Error($"actor.type must be one of: {string.Join(", ", validActorTypes)}");

        if (@event.Payload == null)
            return ValidationResult.Error("payload is required");

        _logger.LogDebug(
            "MCP event validation passed: correlation_id={CorrelationId}, actor_type={ActorType}",
            @event.CorrelationId,
            @event.Actor.Type
        );

        return ValidationResult.Success();
    }

    public ValidationResult ValidateEventVersion(string eventName, int majorVersion, MCPEvent @event)
    {
        // First validate protocol structure
        var protocolResult = ValidateEvent(@event);
        if (!protocolResult.IsValid)
            return protocolResult;

        // Then validate version compatibility
        // For now, accept all versions - in future, enforce stricter versioning
        var supportedVersions = new Dictionary<string, List<int>>
        {
            { "login.request", new List<int> { 1 } },
            { "login.response", new List<int> { 1 } },
            { "login.failed", new List<int> { 1 } },
            { "user.registered", new List<int> { 1 } },
        };

        if (!supportedVersions.TryGetValue(eventName, out var versions))
        {
            return ValidationResult.Error($"Unknown event: {eventName}");
        }

        if (!versions.Contains(majorVersion))
        {
            return ValidationResult.Error(
                $"Event {eventName} version {majorVersion} not supported. " +
                $"Supported versions: {string.Join(", ", versions.Select(v => $"v{v}"))}"
            );
        }

        _logger.LogInformation(
            "MCP event version validated: {EventName} v{Version}",
            eventName,
            majorVersion
        );

        return ValidationResult.Success();
    }
}

/// <summary>
/// Simple validation result holder
/// </summary>
public class ValidationResult
{
    public bool IsValid { get; private set; }
    public string? Message { get; private set; }

    private ValidationResult(bool isValid, string? message = null)
    {
        IsValid = isValid;
        Message = message;
    }

    public static ValidationResult Success() => new(true);
    public static ValidationResult Error(string message) => new(false, message);

    public override string ToString() => IsValid ? "Valid" : $"Invalid: {Message}";
}
