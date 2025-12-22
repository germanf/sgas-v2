using FluentValidation;

namespace SGAS.ProfileService.DTOs;

public record CreateProfileRequest(
    Guid UserId,
    string DisplayName,
    string? Bio = null,
    string? Location = null,
    string? Website = null,
    string? Company = null
);

public record UpdateProfileRequest(
    string? DisplayName = null,
    string? Bio = null,
    string? Location = null,
    string? Website = null,
    string? Company = null,
    bool? IsPublic = null
);

public record ProfileDto(
    Guid Id,
    Guid UserId,
    string DisplayName,
    string? Bio,
    string? AvatarUrl,
    string? Location,
    string? Website,
    string? Company,
    bool IsPublic,
    DateTime CreatedAt,
    DateTime? UpdatedAt
);

public class CreateProfileRequestValidator : AbstractValidator<CreateProfileRequest>
{
    public CreateProfileRequestValidator()
    {
        RuleFor(x => x.UserId).NotEmpty();
        RuleFor(x => x.DisplayName).NotEmpty().MaximumLength(100);
        RuleFor(x => x.Bio).MaximumLength(500);
        RuleFor(x => x.Website).Must(BeValidUrl).When(x => !string.IsNullOrEmpty(x.Website))
            .WithMessage("Website debe ser una URL válida");
    }

    private bool BeValidUrl(string? url) => Uri.TryCreate(url, UriKind.Absolute, out _);
}

public class UpdateProfileRequestValidator : AbstractValidator<UpdateProfileRequest>
{
    public UpdateProfileRequestValidator()
    {
        RuleFor(x => x.DisplayName).MaximumLength(100).When(x => x.DisplayName != null);
        RuleFor(x => x.Bio).MaximumLength(500).When(x => x.Bio != null);
    }
}
