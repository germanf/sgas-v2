using System.Text;
using System.Text.Json;
using RabbitMQ.Client;
using RabbitMQ.Client.Events;
using SGAS.LogsService.Data;
using SGAS.LogsService.Services;

namespace SGAS.LogsService.Events;

public interface IEventBus
{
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

    public void Subscribe(string eventPattern, Func<string, string, Task> handler)
    {
        var queueName = $"logs-service.{eventPattern.Replace(".", "-").Replace("#", "all")}";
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

public class LogEventConsumer : BackgroundService
{
    private readonly IEventBus _eventBus;
    private readonly IServiceProvider _services;
    private readonly ILogger<LogEventConsumer> _logger;

    public LogEventConsumer(IEventBus eventBus, IServiceProvider services, ILogger<LogEventConsumer> logger)
    {
        _eventBus = eventBus;
        _services = services;
        _logger = logger;
    }

    protected override Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Escuchar TODOS los eventos para auditoría
        _eventBus.Subscribe("#", async (eventType, body) =>
        {
            using var scope = _services.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<IAuditLogService>();
            
            try
            {
                var message = JsonSerializer.Deserialize<JsonElement>(body);
                var source = message.TryGetProperty("source", out var s) ? s.GetString() : "unknown";
                
                Guid? userId = null;
                string? username = null;
                
                if (message.TryGetProperty("payload", out var payload))
                {
                    if (payload.TryGetProperty("userId", out var uid))
                        userId = Guid.TryParse(uid.GetString(), out var id) ? id : null;
                    if (payload.TryGetProperty("username", out var un))
                        username = un.GetString();
                }

                await service.LogAsync(new AuditLog
                {
                    UserId = userId,
                    Username = username,
                    Service = source ?? "unknown",
                    Action = eventType,
                    Details = body,
                    Level = eventType.Contains("failed") || eventType.Contains("error") ? "error" : "info",
                    Success = !eventType.Contains("failed") && !eventType.Contains("error")
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error procesando evento para auditoría");
            }
        });

        return Task.CompletedTask;
    }
}
