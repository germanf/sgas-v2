using System.Text;
using System.Text.Json;
using RabbitMQ.Client;
using RabbitMQ.Client.Events;
using SGAS.EmailsService.Services;

namespace SGAS.EmailsService.Events;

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
        var queueName = $"emails-service.{eventPattern.Replace(".", "-")}";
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

public class EmailEventConsumer : BackgroundService
{
    private readonly IEventBus _eventBus;
    private readonly IServiceProvider _services;
    private readonly ILogger<EmailEventConsumer> _logger;

    public EmailEventConsumer(IEventBus eventBus, IServiceProvider services, ILogger<EmailEventConsumer> logger)
    {
        _eventBus = eventBus;
        _services = services;
        _logger = logger;
    }

    protected override Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Enviar email de bienvenida al registrarse
        _eventBus.Subscribe("user.registered", async (_, body) =>
        {
            using var scope = _services.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<IEmailService>();
            var message = JsonSerializer.Deserialize<JsonElement>(body);
            var payload = message.GetProperty("payload");
            
            await service.SendTemplateEmailAsync(
                payload.GetProperty("email").GetString()!,
                "welcome",
                new { Username = payload.GetProperty("username").GetString() }
            );
        });

        // Enviar email al publicar aspecto
        _eventBus.Subscribe("aspect.published", async (_, body) =>
        {
            using var scope = _services.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<IEmailService>();
            var message = JsonSerializer.Deserialize<JsonElement>(body);
            var payload = message.GetProperty("payload");
            
            if (payload.TryGetProperty("authorEmail", out var email))
            {
                await service.SendTemplateEmailAsync(
                    email.GetString()!,
                    "aspect-published",
                    new
                    {
                        AspectName = payload.GetProperty("name").GetString(),
                        Version = payload.GetProperty("version").GetString()
                    }
                );
            }
        });

        // Soliciud directa de email
        _eventBus.Subscribe("email.send", async (_, body) =>
        {
            using var scope = _services.CreateScope();
            var service = scope.ServiceProvider.GetRequiredService<IEmailService>();
            var message = JsonSerializer.Deserialize<JsonElement>(body);
            var payload = message.GetProperty("payload");
            
            await service.QueueEmailAsync(
                payload.GetProperty("to").GetString()!,
                payload.GetProperty("subject").GetString()!,
                payload.GetProperty("body").GetString()!
            );
        });

        return Task.CompletedTask;
    }
}

public class EmailQueueProcessor : BackgroundService
{
    private readonly IServiceProvider _services;
    private readonly ILogger<EmailQueueProcessor> _logger;

    public EmailQueueProcessor(IServiceProvider services, ILogger<EmailQueueProcessor> logger)
    {
        _services = services;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _logger.LogInformation("Email queue processor started");

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = _services.CreateScope();
                var service = scope.ServiceProvider.GetRequiredService<IEmailService>();
                var emails = await service.GetQueuedEmailsAsync(10);

                foreach (var email in emails)
                {
                    await service.SendEmailAsync(email);
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error processing email queue");
            }

            await Task.Delay(TimeSpan.FromSeconds(10), stoppingToken);
        }
    }
}
