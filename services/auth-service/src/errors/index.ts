export class AppError extends Error {
  public readonly statusCode: number;
  public readonly errorCode: string;
  public readonly details: any;

  constructor(message: string, statusCode: number, errorCode: string, details: any = null) {
    super(message);
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.details = details;

    // Restore prototype chain (required when extending built-in classes in TS)
    Object.setPrototypeOf(this, new.target.prototype);

    // Capture stack trace
    Error.captureStackTrace(this, this.constructor);
  }
}

export class BadRequestError extends AppError {
  constructor(message: string = "Bad Request", errorCode: string = "BAD_REQUEST", details: any = null) {
    super(message, 400, errorCode, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message: string = "Unauthorized", errorCode: string = "UNAUTHORIZED", details: any = null) {
    super(message, 401, errorCode, details);
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string = "Forbidden", errorCode: string = "FORBIDDEN", details: any = null) {
    super(message, 403, errorCode, details);
  }
}

export class NotFoundError extends AppError {
  constructor(message: string = "Not Found", errorCode: string = "NOT_FOUND", details: any = null) {
    super(message, 404, errorCode, details);
  }
}

export class ConflictError extends AppError {
  constructor(message: string = "Conflict", errorCode: string = "CONFLICT", details: any = null) {
    super(message, 409, errorCode, details);
  }
}

export class InternalServerError extends AppError {
  constructor(message: string = "Internal Server Error", errorCode: string = "INTERNAL_SERVER_ERROR", details: any = null) {
    super(message, 500, errorCode, details);
  }
}
