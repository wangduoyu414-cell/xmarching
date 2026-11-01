import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { Dashboard } from '../../domain/site/dashboard';
import { DashboardDto, DashboardQueryDto } from '../../domain/site/dashboard.dto';
@ApiTags('Dashboard')
@AdminAudience()
@Controller('api/admin/v1/dashboard')
export class DashboardController {
  constructor(private readonly service: Dashboard) {}
  @Get()
  @RequirePermissions('dashboard:view')
  @ApiDataResponse(DashboardDto)
  view(@Query() q: DashboardQueryDto) {
    return this.service.view(q);
  }
}
