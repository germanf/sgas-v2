using Xunit;
using SGAS.LoginService.Validation;
using SGAS.LoginService.Contracts;
using System;

namespace SGAS.LoginService.Tests.Validation;

public class MCPValidatorTests
{
    private readonly MCPValidator _validator;

    public MCPValidatorTests()
    {
        _validator = new MCPValidator();
    }

    public class ValidateEventTests : MCPValidatorTests
    {
        [Fact]
        public void ValidateEvent_WithValidMCPHeaders_ReturnsSuccess()
        {
            // Arrange
            var @event = new LoginRequest
            {
                CorrelationId = Guid.NewGuid(),
                IssuedAt = DateTime.UtcNow,
                Actor = new Actor { Id = Guid.NewGuid(), Type = "user" },
                Payload = new LoginRequest.LoginPayload { Email = "test@test.com", Password = "hash" }
            };

            // Act
            var result = _validator.ValidateEvent(@event);

            // Assert
            Assert.True(result.IsValid);
            Assert.Empty(result.Errors);
            Assert.Null(result.Message);
        }

        [Fact]
        public void ValidateEvent_WithoutCorrelationId_ReturnsFail()
        {
            // Arrange
            var @event = new LoginRequest
            {
                CorrelationId = Guid.Empty, // Invalid
                IssuedAt = DateTime.UtcNow,
                Actor = new Actor { Id = Guid.NewGuid(), Type = "user" },
                Payload = new LoginRequest.LoginPayload { Email = "test@test.com", Password = "hash" }
            };

            // Act
            var result = _validator.ValidateEvent(@event);

            // Assert
            Assert.False(result.IsValid);
            Assert.NotEmpty(result.Errors);
            Assert.Contains("correlation_id", result.Message!);
        }

        [Fact]
        public void ValidateEvent_WithoutIssuedAt_ReturnsFail()
        {
            // Arrange
            var @event = new LoginRequest
            {
                CorrelationId = Guid.NewGuid(),
                IssuedAt = default, // Invalid
                Actor = new Actor { Id = Guid.NewGuid(), Type = "user" },
                Payload = new LoginRequest.LoginPayload { Email = "test@test.com", Password = "hash" }
            };

            // Act
            var result = _validator.ValidateEvent(@event);

            // Assert
            Assert.False(result.IsValid);
            Assert.Contains("issued_at", result.Message!);
        }

        [Fact]
        public void ValidateEvent_WithoutActor_ReturnsFail()
        {
            // Arrange
            var @event = new LoginRequest
            {
                CorrelationId = Guid.NewGuid(),
                IssuedAt = DateTime.UtcNow,
                Actor = null!, // Invalid
                Payload = new LoginRequest.LoginPayload { Email = "test@test.com", Password = "hash" }
            };

            // Act
            var result = _validator.ValidateEvent(@event);

            // Assert
            Assert.False(result.IsValid);
            Assert.Contains("actor", result.Message!);
        }

        [Fact]
        public void ValidateEvent_WithoutActorId_ReturnsFail()
        {
            // Arrange
            var @event = new LoginRequest
            {
                CorrelationId = Guid.NewGuid(),
                IssuedAt = DateTime.UtcNow,
                Actor = new Actor { Id = Guid.Empty, Type = "user" }, // Invalid
                Payload = new LoginRequest.LoginPayload { Email = "test@test.com", Password = "hash" }
            };

            // Act
            var result = _validator.ValidateEvent(@event);

            // Assert
            Assert.False(result.IsValid);
            Assert.Contains("actor.id", result.Message!);
        }

        [Fact]
        public void ValidateEvent_WithoutActorType_ReturnsFail()
        {
            // Arrange
            var @event = new LoginRequest
            {
                CorrelationId = Guid.NewGuid(),
                IssuedAt = DateTime.UtcNow,
                Actor = new Actor { Id = Guid.NewGuid(), Type = "" }, // Invalid
                Payload = new LoginRequest.LoginPayload { Email = "test@test.com", Password = "hash" }
            };

            // Act
            var result = _validator.ValidateEvent(@event);

            // Assert
            Assert.False(result.IsValid);
            Assert.Contains("actor.type", result.Message!);
        }

        [Fact]
        public void ValidateEvent_WithoutPayload_ReturnsFail()
        {
            // Arrange
            var @event = new LoginRequest
            {
                CorrelationId = Guid.NewGuid(),
                IssuedAt = DateTime.UtcNow,
                Actor = new Actor { Id = Guid.NewGuid(), Type = "user" },
                Payload = null! // Invalid
            };

            // Act
            var result = _validator.ValidateEvent(@event);

            // Assert
            Assert.False(result.IsValid);
            Assert.Contains("payload", result.Message!);
        }
    }

    public class ValidateEventVersionTests : MCPValidatorTests
    {
        [Fact]
        public void ValidateEventVersion_WithSupportedVersion_ReturnsSuccess()
        {
            // Arrange
            var @event = new LoginRequest
            {
                CorrelationId = Guid.NewGuid(),
                IssuedAt = DateTime.UtcNow,
                Actor = new Actor { Id = Guid.NewGuid(), Type = "user" },
                Payload = new LoginRequest.LoginPayload { Email = "test@test.com", Password = "hash" }
            };

            // Act
            var result = _validator.ValidateEventVersion("login.request", 1, @event);

            // Assert
            Assert.True(result.IsValid);
            Assert.Empty(result.Errors);
        }

        [Fact]
        public void ValidateEventVersion_WithUnsupportedVersion_ReturnsFail()
        {
            // Arrange
            var @event = new LoginRequest
            {
                CorrelationId = Guid.NewGuid(),
                IssuedAt = DateTime.UtcNow,
                Actor = new Actor { Id = Guid.NewGuid(), Type = "user" },
                Payload = new LoginRequest.LoginPayload { Email = "test@test.com", Password = "hash" }
            };

            // Act
            var result = _validator.ValidateEventVersion("login.request", 999, @event);

            // Assert
            Assert.False(result.IsValid);
            Assert.Contains("version", result.Message!);
        }

        [Fact]
        public void ValidateEventVersion_WithUnknownEventName_ReturnsFail()
        {
            // Arrange
            var @event = new LoginRequest
            {
                CorrelationId = Guid.NewGuid(),
                IssuedAt = DateTime.UtcNow,
                Actor = new Actor { Id = Guid.NewGuid(), Type = "user" },
                Payload = new LoginRequest.LoginPayload { Email = "test@test.com", Password = "hash" }
            };

            // Act
            var result = _validator.ValidateEventVersion("nonexistent.event", 1, @event);

            // Assert
            Assert.False(result.IsValid);
            Assert.Contains("not found", result.Message!);
        }

        [Theory]
        [InlineData("login.response", 1)]
        [InlineData("login.failed", 1)]
        [InlineData("user.registered", 1)]
        public void ValidateEventVersion_WithAllSupportedEvents_ReturnsSuccess(string eventName, int version)
        {
            // Arrange
            var @event = new LoginRequest
            {
                CorrelationId = Guid.NewGuid(),
                IssuedAt = DateTime.UtcNow,
                Actor = new Actor { Id = Guid.NewGuid(), Type = "service" },
                Payload = new LoginRequest.LoginPayload { Email = "test@test.com", Password = "hash" }
            };

            // Act
            var result = _validator.ValidateEventVersion(eventName, version, @event);

            // Assert
            Assert.True(result.IsValid, $"Event {eventName} v{version} should be supported");
        }
    }

    public class CascadingValidationTests : MCPValidatorTests
    {
        [Fact]
        public void FullValidationChain_ValidMessage_PassesAllLayers()
        {
            // Arrange
            var @event = new LoginRequest
            {
                CorrelationId = Guid.NewGuid(),
                IssuedAt = DateTime.UtcNow,
                Actor = new Actor { Id = Guid.NewGuid(), Type = "user" },
                Payload = new LoginRequest.LoginPayload { Email = "test@test.com", Password = "hash" }
            };

            // Act
            var protocolResult = _validator.ValidateEvent(@event);
            var versionResult = _validator.ValidateEventVersion("login.request", 1, @event);

            // Assert - Both validations should pass
            Assert.True(protocolResult.IsValid, "Protocol validation should pass");
            Assert.True(versionResult.IsValid, "Version validation should pass");
        }

        [Fact]
        public void FullValidationChain_InvalidMessage_FailsAtProtocolLayer()
        {
            // Arrange
            var @event = new LoginRequest
            {
                CorrelationId = Guid.Empty, // Invalid
                IssuedAt = DateTime.UtcNow,
                Actor = new Actor { Id = Guid.NewGuid(), Type = "user" },
                Payload = new LoginRequest.LoginPayload { Email = "test@test.com", Password = "hash" }
            };

            // Act
            var protocolResult = _validator.ValidateEvent(@event);
            
            // Version validation should not be called when protocol fails
            // But if it were, it would also fail

            // Assert - Protocol validation should fail
            Assert.False(protocolResult.IsValid);
            Assert.Contains("correlation_id", protocolResult.Message!);
        }

        [Fact]
        public void FullValidationChain_InvalidVersion_FailsAtVersionLayer()
        {
            // Arrange
            var @event = new LoginRequest
            {
                CorrelationId = Guid.NewGuid(),
                IssuedAt = DateTime.UtcNow,
                Actor = new Actor { Id = Guid.NewGuid(), Type = "user" },
                Payload = new LoginRequest.LoginPayload { Email = "test@test.com", Password = "hash" }
            };

            // Act
            var protocolResult = _validator.ValidateEvent(@event);
            var versionResult = _validator.ValidateEventVersion("login.request", 999, @event);

            // Assert - Protocol passes but version fails
            Assert.True(protocolResult.IsValid);
            Assert.False(versionResult.IsValid);
        }
    }

    public class ErrorMessageTests : MCPValidatorTests
    {
        [Fact]
        public void ErrorMessages_AreDescriptiveAndActionable()
        {
            // Arrange
            var @event = new LoginRequest
            {
                CorrelationId = Guid.Empty,
                IssuedAt = default,
                Actor = null!,
                Payload = null!
            };

            // Act
            var result = _validator.ValidateEvent(@event);

            // Assert
            Assert.False(result.IsValid);
            Assert.NotEmpty(result.Message);
            // Message should help developers understand what's wrong
            Assert.Contains("MCP", result.Message);
        }

        [Fact]
        public void ErrorMessages_IncludeFieldNames()
        {
            // Arrange
            var @event = new LoginRequest
            {
                CorrelationId = Guid.NewGuid(),
                IssuedAt = DateTime.UtcNow,
                Actor = new Actor { Id = Guid.Empty, Type = "user" },
                Payload = new LoginRequest.LoginPayload { Email = "test@test.com", Password = "hash" }
            };

            // Act
            var result = _validator.ValidateEvent(@event);

            // Assert
            Assert.False(result.IsValid);
            Assert.Contains("actor", result.Message!);
        }
    }
}
