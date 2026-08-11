import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  ExceptionFilter,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';
import { DomainError, httpStatusForDomainCode } from './domain-error';

type ErrorBody = { code: string; message: string };

/**
 * Maps DomainError + ValidationPipe BadRequest to Design §3.4 `{ code, message }`.
 */
@Catch(DomainError, BadRequestException)
export class DomainExceptionFilter implements ExceptionFilter {
  catch(
    exception: DomainError | BadRequestException,
    host: ArgumentsHost,
  ): void {
    const res = host.switchToHttp().getResponse<Response>();

    if (exception instanceof DomainError) {
      this.send(res, httpStatusForDomainCode(exception.code), {
        code: exception.code,
        message: exception.message,
      });
      return;
    }

    this.send(res, HttpStatus.BAD_REQUEST, {
      code: 'VALIDATION_ERROR',
      message: this.formatValidationMessage(exception),
    });
  }

  private send(res: Response, status: number, body: ErrorBody): void {
    res.status(status).json(body);
  }

  private formatValidationMessage(exception: BadRequestException): string {
    const payload = exception.getResponse();
    if (typeof payload === 'string') {
      return payload;
    }
    if (typeof payload === 'object' && payload !== null && 'message' in payload) {
      const message = (payload as { message: string | string[] }).message;
      return Array.isArray(message) ? message.join('; ') : message;
    }
    return 'Validation failed';
  }
}
