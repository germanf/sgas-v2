using Minio;
using Minio.DataModel.Args;

namespace SGAS.Marketplace.Services;

public interface IStorageService
{
    Task<string> UploadArtifactAsync(string aspectName, string version, Stream content, long size);
    Task<Stream> DownloadArtifactAsync(string aspectName, string version);
    Task DeleteArtifactAsync(string aspectName, string version);
    Task<bool> ExistsAsync(string aspectName, string version);
}

public class MinioStorageService : IStorageService
{
    private readonly IMinioClient _minio;
    private readonly string _bucketName;
    private readonly ILogger<MinioStorageService> _logger;

    public MinioStorageService(IConfiguration config, ILogger<MinioStorageService> logger)
    {
        _logger = logger;
        _bucketName = config["MinIO:BucketName"] ?? "sgas-artifacts";

        _minio = new MinioClient()
            .WithEndpoint(config["MinIO:Endpoint"] ?? "localhost:9000")
            .WithCredentials(
                config["MinIO:AccessKey"] ?? "sgas_admin",
                config["MinIO:SecretKey"] ?? "sgas_secret_key"
            )
            .WithSSL(config.GetValue<bool>("MinIO:UseSSL", false))
            .Build();

        // Crear bucket si no existe
        Task.Run(async () =>
        {
            var exists = await _minio.BucketExistsAsync(new BucketExistsArgs().WithBucket(_bucketName));
            if (!exists)
            {
                await _minio.MakeBucketAsync(new MakeBucketArgs().WithBucket(_bucketName));
                _logger.LogInformation("Bucket {Bucket} created", _bucketName);
            }
        });
    }

    private string GetObjectName(string aspectName, string version) => $"{aspectName}/{version}/artifact.tar.gz";

    public async Task<string> UploadArtifactAsync(string aspectName, string version, Stream content, long size)
    {
        var objectName = GetObjectName(aspectName, version);

        await _minio.PutObjectAsync(new PutObjectArgs()
            .WithBucket(_bucketName)
            .WithObject(objectName)
            .WithStreamData(content)
            .WithObjectSize(size)
            .WithContentType("application/gzip")
        );

        _logger.LogInformation("Artifact uploaded: {Object}", objectName);
        return $"s3://{_bucketName}/{objectName}";
    }

    public async Task<Stream> DownloadArtifactAsync(string aspectName, string version)
    {
        var objectName = GetObjectName(aspectName, version);
        var memoryStream = new MemoryStream();

        await _minio.GetObjectAsync(new GetObjectArgs()
            .WithBucket(_bucketName)
            .WithObject(objectName)
            .WithCallbackStream(stream => stream.CopyTo(memoryStream))
        );

        memoryStream.Position = 0;
        return memoryStream;
    }

    public async Task DeleteArtifactAsync(string aspectName, string version)
    {
        var objectName = GetObjectName(aspectName, version);

        await _minio.RemoveObjectAsync(new RemoveObjectArgs()
            .WithBucket(_bucketName)
            .WithObject(objectName)
        );

        _logger.LogInformation("Artifact deleted: {Object}", objectName);
    }

    public async Task<bool> ExistsAsync(string aspectName, string version)
    {
        try
        {
            var objectName = GetObjectName(aspectName, version);
            await _minio.StatObjectAsync(new StatObjectArgs()
                .WithBucket(_bucketName)
                .WithObject(objectName)
            );
            return true;
        }
        catch
        {
            return false;
        }
    }
}
