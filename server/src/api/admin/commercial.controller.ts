import { Controller, Get, Header, Query, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import {
  CommercialRetention,
  CommercialRetentionDto,
  CommercialRetentionQueryDto,
} from '../../domain/ecosystem/commercial-retention';
@ApiTags('Commercial feed')
@AdminAudience()
@Controller('/api/admin/v1/community/commercial')
export class CommercialAdminController {
  constructor(private readonly retention: CommercialRetention) {}
  @Get('retention')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_operations:read')
  @ApiOperation({ operationId: 'CommercialAdminController_retention' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommercialRetentionDto)
  read(@Req() req: HttpRequest, @Query() q: CommercialRetentionQueryDto) {
    return this.retention.read(req.principal!, q);
  }
}
