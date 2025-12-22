using System.Text;
using System.Text.Json;
using RabbitMQ.Client;
using RabbitMQ.Client.Events;

namespace SGAS.LoginService.Events;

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
            AutomaticRecoveryEnabled = true,
            NetworkRecoveryInterval = TimeSpan.FromSeconds(10)
        };

        try
        {
            _connection = factory.CreateConnection();
            _channel = _connection.CreateModel();
            
            // Declarar exchange
            _channel.ExchangeDeclare(_exchangeName, ExchangeType.Topic, durable: true);
            
            _logger.LogInformation("RabbitMQ EventBus conectado a {Host}", config["RabbitMQ:Host"]);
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
            Source = "login-service",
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
        properties.Timestamp = new AmqpTimestamp(DateTimeOffset.UtcNow.ToUnixTimeSeconds());
        properties.ContentType = "application/json";
        properties.Headers = new Dictionary<string, object>
        {
            { "x-event-type", eventType },
            { "x-source", "login-service" }
        };

        _channel.BasicPublish(
            exchange: _exchangeName,
            routingKey: eventType,
            basicProperties: properties,
            body: body
        );

        _logger.LogDebug("Evento publicado: {EventType}, Id: {EventId}", eventType, message.Id);

        return Task.CompletedTask;
    }

    public void Subscribe(string eventPattern, Func<string, string, Task> handler)
    {
        var queueName = $"login-service.{eventPattern.Replace(".", "-").Replace("*", "all").Replace("#", "any")}";
        
        _channel.QueueDeclare(queueName, durable: true, exclusive: false, autoDelete: false);
        _channel.QueueBind(queueName, _exchangeName, eventPattern);
        _channel.BasicQos(0, 10, false);

        var consumer = new AsyncEventingBasicConsumer(_channel);
        consumer.Received += async (_, ea) =>
        {
            var body = Encoding.UTF8.GetString(ea.Body.ToArray());
            var eventType = ea.RoutingKey;

            try
            {
                await handler(eventType, body);
                _channel.BasicAck(ea.DeliveryTag, false);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error procesando evento {EventType}", eventType);
                _channel.BasicNack(ea.DeliveryTag, false, false);
            }
        };

        _channel.BasicConsume(queueName, false, consumer);
        _logger.LogInformation("Suscrito a eventos: {Pattern}", eventPattern);
    }

    public void Dispose()
    {
        _channel?.Close();
        _connection?.Close();
        _logger.LogInformation("RabbitMQ EventBus desconectado");
    }
}
