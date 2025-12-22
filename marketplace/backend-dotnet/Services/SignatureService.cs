using System.Diagnostics;
using System.Text;

namespace SGAS.Marketplace.Services;

public interface ISignatureService
{
    Task<bool> VerifySignatureAsync(byte[] data, string signature, string publicKey);
    string ComputeChecksum(byte[] data);
}

public class SignatureService : ISignatureService
{
    private readonly ILogger<SignatureService> _logger;

    public SignatureService(ILogger<SignatureService> logger)
    {
        _logger = logger;
    }

    public async Task<bool> VerifySignatureAsync(byte[] data, string signature, string publicKey)
    {
        try
        {
            // Crear archivos temporales
            var dataPath = Path.GetTempFileName();
            var sigPath = Path.GetTempFileName() + ".sig";
            var pubKeyPath = Path.GetTempFileName() + ".pub";
            var allowedSignersPath = Path.GetTempFileName();

            await File.WriteAllBytesAsync(dataPath, data);
            await File.WriteAllTextAsync(sigPath, signature);
            await File.WriteAllTextAsync(pubKeyPath, publicKey);
            await File.WriteAllTextAsync(allowedSignersPath, $"sgas-aspect {publicKey}");

            try
            {
                var startInfo = new ProcessStartInfo
                {
                    FileName = "ssh-keygen",
                    Arguments = $"-Y verify -f \"{allowedSignersPath}\" -I sgas-aspect -n sgas-aspect -s \"{sigPath}\"",
                    RedirectStandardInput = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    UseShellExecute = false
                };

                using var process = new Process { StartInfo = startInfo };
                process.Start();

                await using var stdin = process.StandardInput;
                await stdin.WriteAsync(Encoding.UTF8.GetString(data));
                await stdin.FlushAsync();
                stdin.Close();

                await process.WaitForExitAsync();
                return process.ExitCode == 0;
            }
            finally
            {
                File.Delete(dataPath);
                File.Delete(sigPath);
                File.Delete(pubKeyPath);
                File.Delete(allowedSignersPath);
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error verifying SSH signature");
            return false;
        }
    }

    public string ComputeChecksum(byte[] data)
    {
        using var sha256 = System.Security.Cryptography.SHA256.Create();
        var hash = sha256.ComputeHash(data);
        return Convert.ToHexString(hash).ToLower();
    }
}
