export class AppError extends Error {
  public statusCode: number;
  public errorCode?: string;
  public details?: any;
  public isOperational: boolean;

  constructor(message: string, statusCode: number, isOperational: boolean = true, errorCode?: string, details?: any) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    this.errorCode = errorCode;
    this.details = details;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class KafkaConnectionError extends AppError {
  constructor(description = 'Failed to connect to Kafka broker',err:Error) {
    super(description, 500, true, 'KAFKA_ERROR', err);
  }
}
