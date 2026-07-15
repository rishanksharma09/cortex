export class AppError extends Error {
  public readonly statusCode: number;
  public readonly errorCode: string;
  public readonly details: any;

  constructor(message: string, statusCode: number, errorCode: string, details: any = null) {
    super(message);
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.details = details;

    Object.setPrototypeOf(this, new.target.prototype);

    Error.captureStackTrace(this, this.constructor);
  }
}

export class JobNotFoundError extends AppError {
  constructor(message: string = "Review Job not found", details: any = null) {
    super(message, 404, "JOB_NOT_FOUND", details);
  }
}

export class InvalidJobStateTransitionError extends AppError {
  constructor(message: string = "Invalid state transition for this job", details: any = null) {
    super(message, 400, "INVALID_STATE_TRANSITION", details);
  }
}

export class KafkaConnectionError extends AppError {
  constructor(message: string = "Failed to connect to Kafka", details: any = null) {
    super(message, 500, "KAFKA_CONNECTION_ERROR", details);
  }
}

export class KafkaPublishError extends AppError {
  constructor(message: string = "Failed to publish Kafka event", details: any = null) {
    super(message, 500, "KAFKA_PUBLISH_ERROR", details);
  }
}

export class InvalidPayloadError extends AppError {
  constructor(message: string = "Invalid request payload", details: any = null) {
    super(message, 400, "INVALID_PAYLOAD", details);
  }
}
