import { Controller, Get, Header, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../common/security';
import { ApiDataResponse } from '../common/openapi';
import { HttpRequest } from '../common/http';
import { PaginationDto } from '../common/pagination';
import { WechatNotifications } from '../domain/notifications/wechat-notifications';
import {
  WechatSubscriptionDto,
  WechatNoticeDto,
  WechatReceiptDto,
} from '../domain/notifications/wechat.dto';
@ApiTags('My notifications')
@Controller('api/v1/me/wechat-subscriptions')
export class WechatSubscriptionController {
  constructor(private readonly service: WechatNotifications) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(WechatSubscriptionDto, { array: true })
  list(@Req() req: HttpRequest) {
    return this.service.subscriptions(req.principal!.id);
  }
}
@ApiTags('Notification templates')
@AdminAudience()
@Controller('api/admin/v1/wechat-notices')
export class AdminWechatNoticesController {
  constructor(private readonly service: WechatNotifications) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('notification_template:read')
  @ApiDataResponse(WechatNoticeDto, { page: true })
  list(@Query() q: PaginationDto) {
    return this.service.list(q);
  }
  @Get('receipts')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('notification_template:read')
  @ApiDataResponse(WechatReceiptDto, { page: true })
  events(@Query() q: PaginationDto) {
    return this.service.events(q);
  }
}
