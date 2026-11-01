import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse, ApiEmptyResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { NotificationTemplates } from '../../domain/notifications/templates';
import {
  AdminTemplateDto,
  TemplateInputDto,
  TemplatePatchDto,
  TemplateQueryDto,
  TemplateTestDto,
  TemplateTestResultDto,
} from '../../domain/notifications/templates.dto';
@ApiTags('Notification templates')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/notification-templates')
export class AdminNotificationTemplatesController {
  constructor(private readonly service: NotificationTemplates) {}
  @Get()
  @RequirePermissions('notification_template:read')
  @ApiDataResponse(AdminTemplateDto, { page: true })
  list(@Query() q: TemplateQueryDto) {
    return this.service.list(q);
  }
  @Get(':id')
  @RequirePermissions('notification_template:read')
  @ApiDataResponse(AdminTemplateDto)
  detail(@Param('id') id: string) {
    return this.service.detail(id);
  }
  @Post()
  @RequirePermissions('notification_template:write')
  @ApiDataResponse(AdminTemplateDto, { status: 201 })
  create(@Body() input: TemplateInputDto, @Req() req: HttpRequest) {
    return this.service.save(input, auditActor(req));
  }
  @Patch(':id')
  @RequirePermissions('notification_template:write')
  @ApiDataResponse(AdminTemplateDto)
  update(@Param('id') id: string, @Body() input: TemplatePatchDto, @Req() req: HttpRequest) {
    return this.service.save(input, auditActor(req), id);
  }
  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('notification_template:write')
  @ApiEmptyResponse()
  remove(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.service.remove(id, auditActor(req));
  }
  @Post(':id/test')
  @HttpCode(200)
  @RequirePermissions('notification_template:write')
  @ApiDataResponse(TemplateTestResultDto)
  test(@Param('id') id: string, @Body() input: TemplateTestDto, @Req() req: HttpRequest) {
    return this.service.test(id, input.to, auditActor(req));
  }
}
