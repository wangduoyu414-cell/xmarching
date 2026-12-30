import { HttpException, HttpStatus } from '@nestjs/common';
import { ERROR_STATUS, ErrorCode } from './codes';
export class BizException extends HttpException {
  constructor(
    readonly code: ErrorCode,
    httpStatus: HttpStatus = ERROR_STATUS[code],
    readonly details?: unknown,
    readonly retryAfter?: number,
  ) {
    super(code, httpStatus);
  }
}
