import client from 'prom-client';

// Enable default metrics collection (CPU, Memory, Event Loop, etc.)
client.collectDefaultMetrics();

// Create a custom histogram for HTTP request duration
export const httpRequestDurationMicroseconds = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.01, 0.05, 0.1, 0.5, 1, 2, 5],
});

export const metricsRegistry = client.register;
