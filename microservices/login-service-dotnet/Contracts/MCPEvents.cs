using System.Text.Json.Serialization;
using System.ComponentModel.DataAnnotations;

namespace SGAS.LoginService.Contracts;

/// <summary>
/// SGAS MCP (Message & Control Protocol) Event Base
/// All events must conform to this structure for protocol-level validation.
/// </summary>
public abstract record MCPEvent
{
    [Required]
    [JsonPropertyName("correlation_id")]
    public Guid CorrelationId { get; init; }

    [Required]
    [JsonPropertyName("issued_at")]
    public DateTime IssuedAt { get; init; } = DateTime.UtcNow;

    [Required]
    [JsonPropertyName("actor")]
    public required Actor Actor { get; init; }

    [Required]
    [JsonPropertyName("payload")]
    public required object Payload { get; init; }
}

/// <summary>
/// Actor information - who/what initiated the event
/// </summary>
public record Actor
{
    [Required]
    [JsonPropertyName("id")]
    public required Guid Id { get; init; }

    [Required]
    [JsonPropertyName("type")]
    public required string Type { get; init; } // "user", "service", "system"
}

// ============ Authentication Contract Events ============

/// <summary>
/// Event: login.request v1
/// Published by: Orchestrator (proxy)
/// Consumed by: LoginService
/// </summary>
public record LoginRequest : MCPEvent
{
    [JsonPropertyName("payload")]
    public required LoginRequestPayload Payload { get; init; }
}

public record LoginRequestPayload
{
    [Required]
    [EmailAddress]
    [JsonPropertyName("email")]
    public required string Email { get; init; }

    [Required]
    [JsonPropertyName("password_hash")]
    public required string PasswordHash { get; init; }
}

/// <summary>
/// Event: login.response v1
/// Published by: LoginService
/// Consumed by: Orchestrator → WebSocket
/// </summary>
public record LoginResponse : MCPEvent
{
    [JsonPropertyName("payload")]
    public required LoginResponsePayload Payload { get; init; }
}

public record LoginResponsePayload
{
    [Required]
    [JsonPropertyName("user_id")]
    public required Guid UserId { get; init; }

    [Required]
    [JsonPropertyName("access_token")]
    public required string AccessToken { get; init; }

    [Required]
    [JsonPropertyName("refresh_token")]
    public required string RefreshToken { get; init; }

    [Required]
    [JsonPropertyName("expires_in")]
    public required long ExpiresIn { get; init; }
}

/// <summary>
/// Event: login.failed v1
/// Published by: LoginService
/// Consumed by: Orchestrator → WebSocket, LogsService (audit)
/// </summary>
public record LoginFailed : MCPEvent
{
    [JsonPropertyName("payload")]
    public required LoginFailedPayload Payload { get; init; }
}

public record LoginFailedPayload
{
    [Required]
    [JsonPropertyName("reason")]
    public required string Reason { get; init; }

    [Required]
    [JsonPropertyName("attempt_count")]
    public required int AttemptCount { get; init; }

    [JsonPropertyName("locked_until")]
    public DateTime? LockedUntil { get; init; }
}

/// <summary>
/// Event: user.registered v1
/// Published by: LoginService
/// Consumed by: ProfileService, EmailsService, NotificationsService
/// </summary>
public record UserRegistered : MCPEvent
{
    [JsonPropertyName("payload")]
    public required UserRegisteredPayload Payload { get; init; }
}

public record UserRegisteredPayload
{
    [Required]
    [JsonPropertyName("user_id")]
    public required Guid UserId { get; init; }

    [Required]
    [EmailAddress]
    [JsonPropertyName("email")]
    public required string Email { get; init; }

    [Required]
    [JsonPropertyName("name")]
    public required string Name { get; init; }

    [Required]
    [JsonPropertyName("created_at")]
    public required DateTime CreatedAt { get; init; }
}
