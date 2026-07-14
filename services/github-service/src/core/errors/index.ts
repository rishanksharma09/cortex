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

export class WebhookSignatureError extends AppError {
  constructor(message: string = "Invalid webhook signature", details: any = null) {
    super(message, 401, "INVALID_WEBHOOK_SIGNATURE", details);
  }
}

export class GithubAPIError extends AppError {
  constructor(message: string = "GitHub API request failed", details: any = null) {
    super(message, 502, "GITHUB_API_ERROR", details);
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

export class PullRequestNotFoundError extends AppError {
  constructor(message: string = "Pull Request not found in database", details: any = null) {
    super(message, 404, "PR_NOT_FOUND", details);
  }
}

export class InvalidPayloadError extends AppError {
  constructor(message: string = "Invalid webhook payload format", details: any = null) {
    super(message, 400, "INVALID_PAYLOAD", details);
  }
}
