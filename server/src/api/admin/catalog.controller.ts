import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse, ApiEmptyResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { ContentCatalog } from '../../domain/content/catalog';
import { ContentSortDto } from '../../domain/content/shared.dto';
import {
  AboutStatInputDto,
  AboutStatPatchDto,
  AdminAboutStatDto,
  AdminBannerDto,
  AdminBaseDto,
  AdminCustomerServiceDto,
  AdminExpertDto,
  AdminLeaderDto,
  AdminPartnerDto,
  BannerInputDto,
  BannerPatchDto,
  BannerQueryDto,
  BaseInputDto,
  BasePatchDto,
  CustomerServiceAdminQueryDto,
  CustomerServiceInputDto,
  CustomerServicePatchDto,
  EnabledCatalogQueryDto,
  ExpertInputDto,
  ExpertPatchDto,
  ExpertQueryDto,
  LeaderInputDto,
  LeaderPatchDto,
  LeaderQueryDto,
  PartnerInputDto,
  PartnerPatchDto,
  PublishedCatalogQueryDto,
} from '../../domain/content/catalog.dto';

@ApiTags('Banner administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/banners')
export class AdminBannerController {
  constructor(private readonly catalog: ContentCatalog) {}
  @Get()
  @RequirePermissions('banner:read')
  @ApiDataResponse(AdminBannerDto, { page: true })
  list(@Query() q: BannerQueryDto) {
    return this.catalog.list('BANNER', q);
  }
  @Put('sort')
  @HttpCode(204)
  @RequirePermissions('banner:write')
  @ApiEmptyResponse()
  sort(@Body() input: ContentSortDto, @Req() req: HttpRequest) {
    return this.catalog.sort('BANNER', input.items, auditActor(req));
  }
  @Get(':id')
  @RequirePermissions('banner:read')
  @ApiDataResponse(AdminBannerDto)
  detail(@Param('id') id: string) {
    return this.catalog.detail('BANNER', id);
  }
  @Post()
  @RequirePermissions('banner:write')
  @ApiDataResponse(AdminBannerDto, { status: 201 })
  create(@Body() input: BannerInputDto, @Req() req: HttpRequest) {
    return this.catalog.save('BANNER', input, req.principal!, auditActor(req));
  }
  @Patch(':id')
  @RequirePermissions('banner:write')
  @ApiDataResponse(AdminBannerDto)
  update(@Param('id') id: string, @Body() input: BannerPatchDto, @Req() req: HttpRequest) {
    return this.catalog.save('BANNER', input, req.principal!, auditActor(req), id);
  }
  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('banner:write')
  @ApiEmptyResponse()
  async remove(@Param('id') id: string, @Req() req: HttpRequest) {
    await this.catalog.action('BANNER', id, 'delete', req.principal!, auditActor(req));
  }
  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('banner:write')
  @ApiDataResponse(AdminBannerDto)
  restore(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('BANNER', id, 'restore', req.principal!, auditActor(req));
  }
}

@ApiTags('Partner administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/partners')
export class AdminPartnerController {
  constructor(private readonly catalog: ContentCatalog) {}
  @Get()
  @RequirePermissions('partner:read')
  @ApiDataResponse(AdminPartnerDto, { page: true })
  list(@Query() q: EnabledCatalogQueryDto) {
    return this.catalog.list('PARTNER', q);
  }
  @Put('sort')
  @HttpCode(204)
  @RequirePermissions('partner:write')
  @ApiEmptyResponse()
  sort(@Body() input: ContentSortDto, @Req() req: HttpRequest) {
    return this.catalog.sort('PARTNER', input.items, auditActor(req));
  }
  @Get(':id')
  @RequirePermissions('partner:read')
  @ApiDataResponse(AdminPartnerDto)
  detail(@Param('id') id: string) {
    return this.catalog.detail('PARTNER', id);
  }
  @Post()
  @RequirePermissions('partner:write')
  @ApiDataResponse(AdminPartnerDto, { status: 201 })
  create(@Body() input: PartnerInputDto, @Req() req: HttpRequest) {
    return this.catalog.save('PARTNER', input, req.principal!, auditActor(req));
  }
  @Patch(':id')
  @RequirePermissions('partner:write')
  @ApiDataResponse(AdminPartnerDto)
  update(@Param('id') id: string, @Body() input: PartnerPatchDto, @Req() req: HttpRequest) {
    return this.catalog.save('PARTNER', input, req.principal!, auditActor(req), id);
  }
  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('partner:write')
  @ApiEmptyResponse()
  async remove(@Param('id') id: string, @Req() req: HttpRequest) {
    await this.catalog.action('PARTNER', id, 'delete', req.principal!, auditActor(req));
  }
  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('partner:write')
  @ApiDataResponse(AdminPartnerDto)
  restore(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('PARTNER', id, 'restore', req.principal!, auditActor(req));
  }
}

@ApiTags('AboutStat administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/about-stats')
export class AdminAboutStatController {
  constructor(private readonly catalog: ContentCatalog) {}
  @Get()
  @RequirePermissions('about:read')
  @ApiDataResponse(AdminAboutStatDto, { page: true })
  list(@Query() q: EnabledCatalogQueryDto) {
    return this.catalog.list('ABOUT_STAT', q);
  }
  @Put('sort')
  @HttpCode(204)
  @RequirePermissions('about:write')
  @ApiEmptyResponse()
  sort(@Body() input: ContentSortDto, @Req() req: HttpRequest) {
    return this.catalog.sort('ABOUT_STAT', input.items, auditActor(req));
  }
  @Get(':id')
  @RequirePermissions('about:read')
  @ApiDataResponse(AdminAboutStatDto)
  detail(@Param('id') id: string) {
    return this.catalog.detail('ABOUT_STAT', id);
  }
  @Post()
  @RequirePermissions('about:write')
  @ApiDataResponse(AdminAboutStatDto, { status: 201 })
  create(@Body() input: AboutStatInputDto, @Req() req: HttpRequest) {
    return this.catalog.save('ABOUT_STAT', input, req.principal!, auditActor(req));
  }
  @Patch(':id')
  @RequirePermissions('about:write')
  @ApiDataResponse(AdminAboutStatDto)
  update(@Param('id') id: string, @Body() input: AboutStatPatchDto, @Req() req: HttpRequest) {
    return this.catalog.save('ABOUT_STAT', input, req.principal!, auditActor(req), id);
  }
  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('about:write')
  @ApiEmptyResponse()
  async remove(@Param('id') id: string, @Req() req: HttpRequest) {
    await this.catalog.action('ABOUT_STAT', id, 'delete', req.principal!, auditActor(req));
  }
  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('about:write')
  @ApiDataResponse(AdminAboutStatDto)
  restore(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('ABOUT_STAT', id, 'restore', req.principal!, auditActor(req));
  }
}

@ApiTags('Base administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/bases')
export class AdminBaseController {
  constructor(private readonly catalog: ContentCatalog) {}
  @Get()
  @RequirePermissions('about:read')
  @ApiDataResponse(AdminBaseDto, { page: true })
  list(@Query() q: PublishedCatalogQueryDto) {
    return this.catalog.list('BASE', q);
  }
  @Put('sort')
  @HttpCode(204)
  @RequirePermissions('about:write')
  @ApiEmptyResponse()
  sort(@Body() input: ContentSortDto, @Req() req: HttpRequest) {
    return this.catalog.sort('BASE', input.items, auditActor(req));
  }
  @Get(':id')
  @RequirePermissions('about:read')
  @ApiDataResponse(AdminBaseDto)
  detail(@Param('id') id: string) {
    return this.catalog.detail('BASE', id);
  }
  @Post()
  @RequirePermissions('about:write')
  @ApiDataResponse(AdminBaseDto, { status: 201 })
  create(@Body() input: BaseInputDto, @Req() req: HttpRequest) {
    return this.catalog.save('BASE', input, req.principal!, auditActor(req));
  }
  @Patch(':id')
  @RequirePermissions('about:write')
  @ApiDataResponse(AdminBaseDto)
  update(@Param('id') id: string, @Body() input: BasePatchDto, @Req() req: HttpRequest) {
    return this.catalog.save('BASE', input, req.principal!, auditActor(req), id);
  }
  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('about:write')
  @ApiEmptyResponse()
  async remove(@Param('id') id: string, @Req() req: HttpRequest) {
    await this.catalog.action('BASE', id, 'delete', req.principal!, auditActor(req));
  }
  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('about:write')
  @ApiDataResponse(AdminBaseDto)
  restore(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('BASE', id, 'restore', req.principal!, auditActor(req));
  }
  @Post(':id/publish')
  @HttpCode(200)
  @RequirePermissions('about:write')
  @ApiDataResponse(AdminBaseDto)
  publish(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('BASE', id, 'publish', req.principal!, auditActor(req));
  }
  @Post(':id/offline')
  @HttpCode(200)
  @RequirePermissions('about:write')
  @ApiDataResponse(AdminBaseDto)
  offline(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('BASE', id, 'offline', req.principal!, auditActor(req));
  }
}

@ApiTags('Leader administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/leaders')
export class AdminLeaderController {
  constructor(private readonly catalog: ContentCatalog) {}
  @Get()
  @RequirePermissions('about:read')
  @ApiDataResponse(AdminLeaderDto, { page: true })
  list(@Query() q: LeaderQueryDto) {
    return this.catalog.list('LEADER', q);
  }
  @Put('sort')
  @HttpCode(204)
  @RequirePermissions('about:write')
  @ApiEmptyResponse()
  sort(@Body() input: ContentSortDto, @Req() req: HttpRequest) {
    return this.catalog.sort('LEADER', input.items, auditActor(req));
  }
  @Get(':id')
  @RequirePermissions('about:read')
  @ApiDataResponse(AdminLeaderDto)
  detail(@Param('id') id: string) {
    return this.catalog.detail('LEADER', id);
  }
  @Post()
  @RequirePermissions('about:write')
  @ApiDataResponse(AdminLeaderDto, { status: 201 })
  create(@Body() input: LeaderInputDto, @Req() req: HttpRequest) {
    return this.catalog.save('LEADER', input, req.principal!, auditActor(req));
  }
  @Patch(':id')
  @RequirePermissions('about:write')
  @ApiDataResponse(AdminLeaderDto)
  update(@Param('id') id: string, @Body() input: LeaderPatchDto, @Req() req: HttpRequest) {
    return this.catalog.save('LEADER', input, req.principal!, auditActor(req), id);
  }
  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('about:write')
  @ApiEmptyResponse()
  async remove(@Param('id') id: string, @Req() req: HttpRequest) {
    await this.catalog.action('LEADER', id, 'delete', req.principal!, auditActor(req));
  }
  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('about:write')
  @ApiDataResponse(AdminLeaderDto)
  restore(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('LEADER', id, 'restore', req.principal!, auditActor(req));
  }
}

@ApiTags('Expert administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/experts')
export class AdminExpertController {
  constructor(private readonly catalog: ContentCatalog) {}
  @Get()
  @RequirePermissions('expert:read')
  @ApiDataResponse(AdminExpertDto, { page: true })
  list(@Query() q: ExpertQueryDto) {
    return this.catalog.list('EXPERT', q);
  }
  @Put('sort')
  @HttpCode(204)
  @RequirePermissions('expert:write')
  @ApiEmptyResponse()
  sort(@Body() input: ContentSortDto, @Req() req: HttpRequest) {
    return this.catalog.sort('EXPERT', input.items, auditActor(req));
  }
  @Get(':id')
  @RequirePermissions('expert:read')
  @ApiDataResponse(AdminExpertDto)
  detail(@Param('id') id: string) {
    return this.catalog.detail('EXPERT', id);
  }
  @Post()
  @RequirePermissions('expert:write')
  @ApiDataResponse(AdminExpertDto, { status: 201 })
  create(@Body() input: ExpertInputDto, @Req() req: HttpRequest) {
    return this.catalog.save('EXPERT', input, req.principal!, auditActor(req));
  }
  @Patch(':id')
  @RequirePermissions('expert:write')
  @ApiDataResponse(AdminExpertDto)
  update(@Param('id') id: string, @Body() input: ExpertPatchDto, @Req() req: HttpRequest) {
    return this.catalog.save('EXPERT', input, req.principal!, auditActor(req), id);
  }
  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('expert:write')
  @ApiEmptyResponse()
  async remove(@Param('id') id: string, @Req() req: HttpRequest) {
    await this.catalog.action('EXPERT', id, 'delete', req.principal!, auditActor(req));
  }
  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('expert:write')
  @ApiDataResponse(AdminExpertDto)
  restore(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('EXPERT', id, 'restore', req.principal!, auditActor(req));
  }
  @Post(':id/publish')
  @HttpCode(200)
  @RequirePermissions('expert:write')
  @ApiDataResponse(AdminExpertDto)
  publish(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('EXPERT', id, 'publish', req.principal!, auditActor(req));
  }
  @Post(':id/offline')
  @HttpCode(200)
  @RequirePermissions('expert:write')
  @ApiDataResponse(AdminExpertDto)
  offline(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('EXPERT', id, 'offline', req.principal!, auditActor(req));
  }
}

@ApiTags('CustomerService administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/customer-services')
export class AdminCustomerServiceController {
  constructor(private readonly catalog: ContentCatalog) {}
  @Get()
  @RequirePermissions('cs:read')
  @ApiDataResponse(AdminCustomerServiceDto, { page: true })
  list(@Query() q: CustomerServiceAdminQueryDto) {
    return this.catalog.list('CUSTOMER_SERVICE', q);
  }
  @Put('sort')
  @HttpCode(204)
  @RequirePermissions('cs:write')
  @ApiEmptyResponse()
  sort(@Body() input: ContentSortDto, @Req() req: HttpRequest) {
    return this.catalog.sort('CUSTOMER_SERVICE', input.items, auditActor(req));
  }
  @Get(':id')
  @RequirePermissions('cs:read')
  @ApiDataResponse(AdminCustomerServiceDto)
  detail(@Param('id') id: string) {
    return this.catalog.detail('CUSTOMER_SERVICE', id);
  }
  @Post()
  @RequirePermissions('cs:write')
  @ApiDataResponse(AdminCustomerServiceDto, { status: 201 })
  create(@Body() input: CustomerServiceInputDto, @Req() req: HttpRequest) {
    return this.catalog.save('CUSTOMER_SERVICE', input, req.principal!, auditActor(req));
  }
  @Patch(':id')
  @RequirePermissions('cs:write')
  @ApiDataResponse(AdminCustomerServiceDto)
  update(@Param('id') id: string, @Body() input: CustomerServicePatchDto, @Req() req: HttpRequest) {
    return this.catalog.save('CUSTOMER_SERVICE', input, req.principal!, auditActor(req), id);
  }
  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('cs:write')
  @ApiEmptyResponse()
  async remove(@Param('id') id: string, @Req() req: HttpRequest) {
    await this.catalog.action('CUSTOMER_SERVICE', id, 'delete', req.principal!, auditActor(req));
  }
  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('cs:write')
  @ApiDataResponse(AdminCustomerServiceDto)
  restore(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.catalog.action('CUSTOMER_SERVICE', id, 'restore', req.principal!, auditActor(req));
  }
}
