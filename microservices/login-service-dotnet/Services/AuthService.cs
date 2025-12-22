using Microsoft.EntityFrameworkCore;
using SGAS.LoginService.Data;
using SGAS.LoginService.Models;
using SGAS.LoginService.DTOs;
using SGAS.LoginService.Events;

namespace SGAS.LoginService.Services;

public interface IAuthService
{
    Task<AuthResult> LoginAsync(LoginRequest request, string? ipAddress, string? userAgent);
    Task<AuthResult> RegisterAsync(RegisterRequest request);
    Task<AuthResult> RefreshTokenAsync(string refreshToken, string? ipAddress);
    Task<bool> LogoutAsync(Guid userId, string? refreshToken);
    Task<bool> LogoutAllAsync(Guid userId);
    Task<UserDto?> GetUserByIdAsync(Guid userId);
    Task<bool> ChangePasswordAsync(Guid userId, ChangePasswordRequest request);
}

public class AuthService : IAuthService
{
    private readonly LoginDbContext _db;
    private readonly ITokenService _tokenService;
    private readonly IPasswordService _passwordService;
    private readonly IEventBus _eventBus;
    private readonly ILogger<AuthService> _logger;
    private readonly IConfiguration _config;

    public AuthService(
        LoginDbContext db,
        ITokenService tokenService,
        IPasswordService passwordService,
        IEventBus eventBus,
        ILogger<AuthService> logger,
        IConfiguration config)
    {
        _db = db;
        _tokenService = tokenService;
        _passwordService = passwordService;
        _eventBus = eventBus;
        _logger = logger;
        _config = config;
    }

    public async Task<AuthResult> LoginAsync(LoginRequest request, string? ipAddress, string? userAgent)
    {
        // Buscar usuario
        var user = await _db.Users
            .FirstOrDefaultAsync(u => u.Username == request.Username || u.Email == request.Username);

        // Registrar intento
        var attempt = new LoginAttempt
        {
            Username = request.Username,
            IpAddress = ipAddress,
            UserAgent = userAgent,
        };

        if (user == null || !_passwordService.VerifyPassword(request.Password, user.PasswordHash))
        {
            attempt.Success = false;
            attempt.FailureReason = user == null ? "Usuario no encontrado" : "Contraseña incorrecta";
            _db.LoginAttempts.Add(attempt);
            await _db.SaveChangesAsync();

            // Publicar evento de login fallido
            await _eventBus.PublishAsync("login.failed", new
            {
                Username = request.Username,
                Reason = attempt.FailureReason,
                IpAddress = ipAddress,
                Timestamp = DateTime.UtcNow
            });

            return new AuthResult(false, "Credenciales inválidas");
        }

        if (!user.IsActive)
        {
            attempt.Success = false;
            attempt.FailureReason = "Usuario inactivo";
            _db.LoginAttempts.Add(attempt);
            await _db.SaveChangesAsync();

            return new AuthResult(false, "Usuario desactivado");
        }

        // Login exitoso
        attempt.Success = true;
        _db.LoginAttempts.Add(attempt);

        // Generar tokens
        var accessToken = _tokenService.GenerateAccessToken(user);
        var refreshToken = _tokenService.GenerateRefreshToken();
        var expirationMinutes = _config.GetValue<int>("Jwt:ExpirationMinutes", 60);
        var refreshExpirationDays = _config.GetValue<int>("Jwt:RefreshExpirationDays", 7);

        // Guardar refresh token
        var refreshTokenEntity = new RefreshToken
        {
            UserId = user.Id,
            Token = refreshToken,
            ExpiresAt = DateTime.UtcNow.AddDays(refreshExpirationDays),
            CreatedByIp = ipAddress
        };
        _db.RefreshTokens.Add(refreshTokenEntity);

        // Actualizar último login
        user.LastLoginAt = DateTime.UtcNow;
        
        await _db.SaveChangesAsync();

        // Publicar evento de login exitoso
        await _eventBus.PublishAsync("login.response", new
        {
            UserId = user.Id,
            Username = user.Username,
            Roles = user.Roles,
            Success = true,
            IpAddress = ipAddress,
            Timestamp = DateTime.UtcNow
        });

        _logger.LogInformation("Usuario {Username} inició sesión desde {IpAddress}", user.Username, ipAddress);

        return new AuthResult(true, Data: new LoginResponse(
            AccessToken: accessToken,
            RefreshToken: refreshToken,
            ExpiresAt: DateTime.UtcNow.AddMinutes(expirationMinutes),
            User: MapToDto(user)
        ));
    }

    public async Task<AuthResult> RegisterAsync(RegisterRequest request)
    {
        // Verificar si ya existe
        if (await _db.Users.AnyAsync(u => u.Username == request.Username))
        {
            return new AuthResult(false, "El nombre de usuario ya está en uso");
        }

        if (await _db.Users.AnyAsync(u => u.Email == request.Email))
        {
            return new AuthResult(false, "El email ya está registrado");
        }

        // Crear usuario
        var user = new User
        {
            Username = request.Username,
            Email = request.Email,
            PasswordHash = _passwordService.HashPassword(request.Password),
            Roles = new[] { "consumer" }, // Rol por defecto
            IsActive = true
        };

        _db.Users.Add(user);
        await _db.SaveChangesAsync();

        // Publicar evento
        await _eventBus.PublishAsync("user.registered", new
        {
            UserId = user.Id,
            Username = user.Username,
            Email = user.Email,
            Timestamp = DateTime.UtcNow
        });

        _logger.LogInformation("Nuevo usuario registrado: {Username}", user.Username);

        return new AuthResult(true, "Usuario registrado exitosamente");
    }

    public async Task<AuthResult> RefreshTokenAsync(string refreshToken, string? ipAddress)
    {
        var token = await _db.RefreshTokens
            .Include(t => t.User)
            .FirstOrDefaultAsync(t => t.Token == refreshToken);

        if (token == null)
        {
            return new AuthResult(false, "Token inválido");
        }

        if (!token.IsActive)
        {
            return new AuthResult(false, "Token expirado o revocado");
        }

        // Revocar token actual
        token.RevokedAt = DateTime.UtcNow;
        token.RevokedByIp = ipAddress;

        // Generar nuevos tokens
        var newAccessToken = _tokenService.GenerateAccessToken(token.User);
        var newRefreshToken = _tokenService.GenerateRefreshToken();
        var refreshExpirationDays = _config.GetValue<int>("Jwt:RefreshExpirationDays", 7);

        token.ReplacedByToken = newRefreshToken;

        var newRefreshTokenEntity = new RefreshToken
        {
            UserId = token.UserId,
            Token = newRefreshToken,
            ExpiresAt = DateTime.UtcNow.AddDays(refreshExpirationDays),
            CreatedByIp = ipAddress
        };
        _db.RefreshTokens.Add(newRefreshTokenEntity);

        await _db.SaveChangesAsync();

        var expirationMinutes = _config.GetValue<int>("Jwt:ExpirationMinutes", 60);

        return new AuthResult(true, Data: new LoginResponse(
            AccessToken: newAccessToken,
            RefreshToken: newRefreshToken,
            ExpiresAt: DateTime.UtcNow.AddMinutes(expirationMinutes),
            User: MapToDto(token.User)
        ));
    }

    public async Task<bool> LogoutAsync(Guid userId, string? refreshToken)
    {
        if (!string.IsNullOrEmpty(refreshToken))
        {
            var token = await _db.RefreshTokens
                .FirstOrDefaultAsync(t => t.Token == refreshToken && t.UserId == userId);
            
            if (token != null)
            {
                token.RevokedAt = DateTime.UtcNow;
                await _db.SaveChangesAsync();
            }
        }

        await _eventBus.PublishAsync("user.logout", new { UserId = userId, Timestamp = DateTime.UtcNow });
        
        return true;
    }

    public async Task<bool> LogoutAllAsync(Guid userId)
    {
        var tokens = await _db.RefreshTokens
            .Where(t => t.UserId == userId && t.RevokedAt == null)
            .ToListAsync();

        foreach (var token in tokens)
        {
            token.RevokedAt = DateTime.UtcNow;
        }

        await _db.SaveChangesAsync();
        
        return true;
    }

    public async Task<UserDto?> GetUserByIdAsync(Guid userId)
    {
        var user = await _db.Users.FindAsync(userId);
        return user != null ? MapToDto(user) : null;
    }

    public async Task<bool> ChangePasswordAsync(Guid userId, ChangePasswordRequest request)
    {
        var user = await _db.Users.FindAsync(userId);
        if (user == null)
        {
            return false;
        }

        if (!_passwordService.VerifyPassword(request.CurrentPassword, user.PasswordHash))
        {
            return false;
        }

        user.PasswordHash = _passwordService.HashPassword(request.NewPassword);
        user.UpdatedAt = DateTime.UtcNow;

        // Revocar todos los refresh tokens
        await LogoutAllAsync(userId);

        await _db.SaveChangesAsync();

        await _eventBus.PublishAsync("user.password_changed", new { UserId = userId, Timestamp = DateTime.UtcNow });

        _logger.LogInformation("Usuario {UserId} cambió su contraseña", userId);
        
        return true;
    }

    private static UserDto MapToDto(User user) => new(
        Id: user.Id,
        Username: user.Username,
        Email: user.Email,
        Roles: user.Roles,
        CreatedAt: user.CreatedAt,
        LastLoginAt: user.LastLoginAt
    );
}
