import { Catch, HttpException, HttpStatus, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Prisma } from '../generated/prisma/client.js';
import type { ErrorBody, ErrorResponse } from './error-response.js';

type Mapped = { status: number } & Omit<ErrorBody, 'requestId'>;

const statusCode = (status: number) => HttpStatus[status] ?? 'ERROR';

/** Database errors that are the caller's problem. Anything else is a 500. */
const PRISMA_ERRORS: Record<string, Mapped> = {
  P2002: { status: 409, code: 'ALREADY_EXISTS', message: 'A record with these details already exists.' },
  P2003: { status: 409, code: 'IN_USE', message: 'This record is linked to others that prevent the change.' },
  P2025: { status: 404, code: 'NOT_FOUND', message: 'The requested record was not found.' },
};

const INTERNAL: Mapped = {
  status: 500,
  code: 'INTERNAL_ERROR',
  message: 'Something went wrong on our side. Please try again.',
};

export function mapException(exception: unknown): Mapped {
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const body = exception.getResponse();
    if (typeof body === 'string') return { status, code: statusCode(status), message: body };
    const { code, message, details } = body as Partial<ErrorBody>;
    return {
      status,
      code: code ?? statusCode(status),
      message: typeof message === 'string' ? message : exception.message,
      ...(details && { details }),
    };
  }
  if (exception instanceof Prisma.PrismaClientKnownRequestError) return PRISMA_ERRORS[exception.code] ?? INTERNAL;
  return INTERNAL;
}

/** Gives every failure the same shape and keeps internals (SQL, stack traces) out of responses. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const { status, ...error } = mapException(exception);

    if (status >= 500) this.logger.error(exception);
    if (res.headersSent) {
      res.end();
      return;
    }
    const requestId = http.getRequest<Request & { id: string }>().id;
    res.status(status).json({ error: { ...error, requestId } } satisfies ErrorResponse);
  }
}
