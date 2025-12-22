using System.Text;
using System.Text.Json;
using RabbitMQ.Client;
using RabbitMQ.Client.Events;

namespace SGAS.ProfileService.Events;

public interface IEventBus
{
    Task PublishAsync<T>(string eventType, T payload, string? correlationId = null);
    void Subscribe(string eventPattern, Func<string, string, Task> handler);
}

public class RabbitMQEventBus : IEventBus, IDisposable
{
    private readonly IConnection _connection;
    private readonly IModel _channel;
    private readonly ILogger<RabbitMQEventBus> _logger;
    private readonly string _exchangeName = "sgas.events";

    public RabbitMQEventBus(IConfiguration config, ILogger<RabbitMQEventBus> logger)
    {
        _logger = logger;

        var factory = new ConnectionFactory
        {
            HostName = config["RabbitMQ:Host"] ?? "localhost",
            Port = config.GetValue<int>("RabbitMQ:Port", 5672),
            UserName = config["RabbitMQ:Username"] ?? "sgas",
            Password = config["RabbitMQ:Password"] ?? "sgas_secret",
            VirtualHost = config["RabbitMQ:VirtualHost"] ?? "sgas",
            AutomaticRecoveryEnabled = true
        };

        try
        {
            _connection = factory.CreateConnection();
            _channel = _connection.CreateModel();
            _channel.ExchangeDeclare(_exchangeName, ExchangeType.Topic, durable: true);
            _logger.LogInformation("RabbitMQ EventBus conectado");
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error conectando a RabbitMQ");
            throw;
        }
    }

    public Task PublishAsync<T>(string eventType, T payload, string? correlationId = null)
    {
        var message = new
        {
            Id = Guid.NewGuid().ToString(),
            Type = eventType,
            Source = "profile-service",
            Timestamp = DateTime.UtcNow.ToString("O"),
            CorrelationId = correlationId ?? Guid.NewGuid().ToString(),
            Payload = payload
        };

        var body = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(message, new JsonSerializerOptions
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase
        }));

        var properties = _channel.CreateBasicProperties();
        properties.Persistent = true;
        properties.MessageId = message.Id;
        properties.CorrelationId = message.CorrelationId;
        properties.ContentType = "application/json";

        _channel.BasicPublish(_exchangeName, eventType, properties, body);
        _logger.LogDebug("Evento publicado: {EventType}", eventType);

        return Task.CompletedTask;
    }

    public void Subscribe(string eventPattern, Func<string, string, Task> handler)
    {
        var queueName = $"profile-service.{eventPattern.Replace(".", "-")}";
        _channel.QueueDeclare(queueName, durable: true, exclusive: false, autoDelete: false);
        _channel.QueueBind(queueName, _exchangeName, eventPattern);

        var consumer = new AsyncEventingBasicConsumer(_channel);
        consumer.Received += async (_, ea) =>
        {
            var body = Encoding.UTF8.GetString(ea.Body.ToArray());
            try
            {
                await handler(ea.RoutingKey, body);
                _channel.BasicAck(ea.DeliveryTag, false);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error procesando evento");
                _channel.BasicNack(ea.DeliveryTag, false, false);
            }
        };

        _channel.BasicConsume(queueName, false, consumer);
    }

    public void Dispose()
    {
        _channel?.Close();
        _connection?.Close();
    }
}

public class ProfileEventConsumer : BackgroundService
{
    private readonly IEventBus _eventBus;
    private readonly IServiceProvider _services;
    private readonly ILogger<ProfileEventConsumer> _logger;

    public ProfileEventConsumer(IEventBus eventBus, IServiceProvider services, ILogger<ProfileEventConsumer> logger)
    {
        _eventBus = eventBus;
        _services = services;
        _logger = logger;
    }

    protected override Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Crear perfil automáticamente cuando se registra un usuario
        _eventBus.Subscribe("user.registered", async (eventType, body) =>
        {
            _logger.LogInformation("Evento recibido: {EventType}", eventType);
            
            using var scope = _services.CreateScope();
            var profileService = scope.ServiceProvider.GetRequiredService<IProfileService>();
            
            try
            {
                var message = JsonSerializer.Deserialize<JsonElement>(body);
                var payload = message.GetProperty("payload");
                var userId = Guid.Parse(payload.GetProperty("userId").GetString()!);
                var username = payload.GetProperty("username").GetString()!;

                await profileService.CreateAsync(new DTOs.CreateProfileRequest(userId, username));
                _logger.LogInformation("Perfil creado para usuario {UserId}", userId);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error creando perfil automático");
            }
        });

        return Task.CompletedTask;
    }
}
