import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ERROR_STATUS, ErrorCode } from './errors/codes';
export class ErrorDetailDto {
  @ApiProperty({ enum: Object.keys(ERROR_STATUS) }) code!: ErrorCode;
  @ApiProperty() message!: string;
  @ApiPropertyOptional({
    oneOf: [
      { type: 'object', additionalProperties: true },
      { type: 'array', items: { type: 'object', additionalProperties: true } },
    ],
    description: 'Error-specific object or validation field list',
  })
  details?: unknown;
}
export class ErrorResponseDto {
  @ApiProperty({ type: ErrorDetailDto }) error!: ErrorDetailDto;
  @ApiProperty() requestId!: string;
}
export class OkDto {
  @ApiProperty({ enum: [true] }) ok!: true;
}
export class PageMetaDto {
  @ApiProperty({ type: 'integer', minimum: 0 }) total!: number;
  @ApiProperty({ type: 'integer', minimum: 1 }) page!: number;
  @ApiProperty({ type: 'integer', minimum: 1 }) pageSize!: number;
}
