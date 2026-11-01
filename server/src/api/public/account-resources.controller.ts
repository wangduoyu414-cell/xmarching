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
import { ApiDataResponse, ApiEmptyResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { Addresses } from '../../domain/orders/addresses';
import { AddressInputDto, AddressPatchDto, AddressViewDto } from '../../domain/orders/address.dto';
import { Inbox } from '../../domain/notifications/inbox';
import {
  InboxQueryDto,
  MarkNotificationsDto,
  NotificationViewDto,
  UnreadCountDto,
} from '../../domain/notifications/inbox.dto';
@ApiTags('My addresses and notifications')
@Controller('api/v1/me')
export class AccountResourcesController {
  constructor(
    private readonly addresses: Addresses,
    private readonly inbox: Inbox,
  ) {}
  @Get('addresses') @ApiDataResponse(AddressViewDto, { array: true }) addressesList(
    @Req() req: HttpRequest,
  ) {
    return this.addresses.list(req.principal!.id);
  }
  @Post('addresses') @ApiDataResponse(AddressViewDto, { status: 201 }) createAddress(
    @Body() input: AddressInputDto,
    @Req() req: HttpRequest,
  ) {
    return this.addresses.save(req.principal!, input);
  }
  @Patch('addresses/:id') @ApiDataResponse(AddressViewDto) updateAddress(
    @Param('id') id: string,
    @Body() input: AddressPatchDto,
    @Req() req: HttpRequest,
  ) {
    return this.addresses.save(req.principal!, input, id);
  }
  @Delete('addresses/:id') @HttpCode(204) @ApiEmptyResponse() removeAddress(
    @Param('id') id: string,
    @Req() req: HttpRequest,
  ) {
    return this.addresses.remove(req.principal!, id);
  }
  @Get('notifications') @ApiDataResponse(NotificationViewDto, { page: true }) notifications(
    @Query() q: InboxQueryDto,
    @Req() req: HttpRequest,
  ) {
    return this.inbox.list(req.principal!.id, q);
  }
  @Get('notifications/unread-count') @ApiDataResponse(UnreadCountDto) unread(
    @Req() req: HttpRequest,
  ) {
    return this.inbox.unread(req.principal!.id);
  }
  @Post('notifications/read') @HttpCode(204) @ApiEmptyResponse() read(
    @Body() input: MarkNotificationsDto,
    @Req() req: HttpRequest,
  ) {
    return this.inbox.mark(req.principal!, input);
  }
}
