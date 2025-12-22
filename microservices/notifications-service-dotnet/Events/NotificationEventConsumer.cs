using System.Text;
using System.Text.Json;
using RabbitMQ.Client;
using RabbitMQ.Client.Events;
using SGAS.NotificationsService.Services;

namespace SGAS.NotificationsService.Events;

public interface IEventBus
{
    Task PublishAsync<T>(string eventType, T payload);
    void Subscribe(string eventPattern, Func<string, string, Task> handler);
}

public class RabbitMQEventBus : IEventBus, IDisposable
{
    private readonly IConnection _connection;
    private readonly IModel _channel;
    private readonly string _exchangeName = "sgas.events";

    public RabbitMQEventBus(IConfiguration config, ILogger<RabbitMQEventBus> logger)
    {
        var factory = new ConnectionFactory
        {
            HostName = config["RabbitMQ:Host"] ?? "localhost",
            Port = config.GetValue<int>("RabbitMQ:Port", 5672),
            UserName = config["RabbitMQ:Username"] ?? "sgas",
            Password = config["RabbitMQ:Password"] ?? "sgas_secret",
            VirtualHost = config["RabbitMQ:VirtualHost"] ?? "sgas"
        };
        _connection = factory.CreateConnection();
        _channel = _connection.CreateModel();
        _channel.ExchangeDeclare(_exchangeName, ExchangeType.Topic, durable: true);
    }

    public Task PublishAsync<T>(string eventType, T payload)
    {
        var body = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new { Type = eventType, Payload = payload }));
        _channel.BasicPublish(_exchangeName, eventType, null, body);
        return Task.CompletedTask;
    }

    public void Subscribe(string eventPattern, Func<string, string, Task> handler)
    {
        var queueName = $"notifications-service.{eventPattern.Replace(".", "-")}";
        _channel.QueueDeclare(queueName, durable: true, exclusive: false, autoDelete: false);
        _channel.QueueBind(queueName, _exchangeName, eventPattern);

        var consumer = new AsyncEventingBasicConsumer(_channel);
        consumer.Received += async (_, ea) =>
        {
            await handler(ea.RoutingKey, Encoding.UTF8.GetString(ea.Body.ToArray()));
            _channel.BasicAck(ea.DeliveryTag, false);
        };
        _channel.BasicConsume(queueName, false, consumer);
    }

    public void Dispose() { _channel?.Close(); _connection?.Close(); }
}

public class NotificationEventConsumer : BackgroundService
{
    private readonly IEventBus _eventBus;
    private readonly IServiceProvider _services;
    private readonly ILogger<NotificationEventConsumer> _logger;

    public NotificationEventConsumer(IEventBus eventBus, IServiceProvider services, ILogger<NotificationEventConsumer> logger)
    {
        _eventBus = eventBus;
        _services = services;
        _logger = logger;
    }

    protected override Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Escuchar eventos de notificación
        _eventBus.Subscribe("notification.send", async (eventType, body) =>
        {
            using var scope = _services.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<INotificationService>();
            
            var message = JsonSerializer.Deserialize<JsonElement>(body);
            var payload = message.GetProperty("payload");
            
            await service.CreateAsync(
                Guid.Parse(payload.GetProperty("userId").GetString()!),
                payload.GetProperty("type").GetString()!,
                payload.GetProperty("title").GetString()!,
                payload.GetProperty("message").GetString()!,
                payload.TryGetProperty("channel", out var ch) ? ch.GetString()! : "in-app"
            );
        });

        // Notificar cuando un usuario hace login
        _eventBus.Subscribe("login.response", async (eventType, body) =>
        {
            using var scope = _services.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<INotificationService>();
            
            var message = JsonSerializer.Deserialize<JsonElement>(body);
            if (message.TryGetProperty("payload", out var payload) && 
                payload.TryGetProperty("success", out var success) && success.GetBoolean())
            {
                var userId = Guid.Parse(payload.GetProperty("userId").GetString()!);
                await service.CreateAsync(userId, "info", "Inicio de sesión", "Has iniciado sesión correctamente");
            }
        });

        return Task.CompletedTask;
    }
}
