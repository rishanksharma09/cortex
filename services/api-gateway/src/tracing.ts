import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-grpc';
import { Resource } from '@opentelemetry/resources';
import { SemanticResourceAttributes } from '@opentelemetry/semantic-conventions';
import { config } from './config/env';
import { logger } from './utils/logger';

const traceExporter = new OTLPTraceExporter({
  url: config.otelExporterOtlpEndpoint,
});

const resource = new Resource({
  [SemanticResourceAttributes.SERVICE_NAME]: config.otelServiceName,
  [SemanticResourceAttributes.SERVICE_VERSION]: '1.0.0',
});

const sdk = new NodeSDK({
  resource: resource,
  // @ts-ignore
  traceExporter: traceExporter,
  instrumentations: [
    getNodeAutoInstrumentations()
  ]
});

sdk.start();

logger.info("Otel Sdk started")

process.on('SIGTERM', () => {
  sdk.shutdown()
    .then(() => console.log('Tracing terminated'))
    .catch((error) => console.error('Error terminating tracing', error))
    .finally(() => process.exit(0));
});
