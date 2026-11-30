import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { ApiDataResponse } from '../../common/openapi';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { PaginationDto } from '../../common/pagination';
import { CustomerServiceEvents } from '../../domain/content/customer-service-events';
class CustomerServiceEventDto {
  @ApiProperty() id!: string;
  @ApiProperty() serviceId!: string;
  @ApiProperty() kfId!: string;
  @ApiProperty() customerId!: string;
  @ApiProperty() scene!: string;
  @ApiPropertyOptional() targetId?: string;
  @ApiProperty() lang!: string;
  @ApiProperty({ enum: ['SENDING', 'SENT', 'CONTEXT_ONLY', 'FAILED', 'UNCERTAIN'] })
  status!: string;
  @ApiPropertyOptional() errorCode?: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}
@ApiTags('Customer service')
@AdminAudience()
@Controller('/api/admin/v1/customer-service-events')
export class AdminCustomerServiceEventsController {
  constructor(private readonly events: CustomerServiceEvents) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('cs:read')
  @ApiDataResponse(CustomerServiceEventDto, { page: true })
  list(@Query() q: PaginationDto) {
    return this.events.list(q);
  }
}
