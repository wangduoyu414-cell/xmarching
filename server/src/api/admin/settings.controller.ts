import { Body, Controller, Get, Param, Put, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { SettingsManagement } from '../../domain/site/settings-management';
import { AdminSettingDto, SettingWriteDto } from '../../domain/site/settings.dto';
@ApiTags('Settings')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/settings')
export class AdminSettingsController {
  constructor(private readonly service: SettingsManagement) {}
  @Get()
  @RequirePermissions('setting:read')
  @ApiDataResponse(AdminSettingDto, { array: true })
  list() {
    return this.service.list();
  }
  @Get(':key')
  @RequirePermissions('setting:read')
  @ApiDataResponse(AdminSettingDto)
  detail(@Param('key') key: string) {
    return this.service.detail(key);
  }
  @Put(':key')
  @RequirePermissions('setting:write')
  @ApiDataResponse(AdminSettingDto)
  save(@Param('key') key: string, @Body() input: SettingWriteDto, @Req() req: HttpRequest) {
    return this.service.save(key, input, auditActor(req));
  }
}
