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
import { Dictionaries } from '../../domain/site/dictionaries';
import { EnabledCatalogQueryDto } from '../../domain/content/catalog.dto';
import { ContentSortDto } from '../../domain/content/shared.dto';
import {
  LocaleInputDto,
  LocalePatchDto,
  AdminLocaleDto,
  CurrencyInputDto,
  CurrencyPatchDto,
  AdminCurrencyDto,
  CountryInputDto,
  CountryPatchDto,
  AdminCountryDto,
} from '../../domain/site/dictionaries.dto';

@ApiTags('locales')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/locales')
export class AdminLocalesController {
  constructor(private readonly service: Dictionaries) {}
  @Get()
  @RequirePermissions('setting:read')
  @ApiDataResponse(AdminLocaleDto, { page: true })
  list(@Query() q: EnabledCatalogQueryDto) {
    return this.service.list('locales', q);
  }
  @Put('sort')
  @HttpCode(204)
  @RequirePermissions('setting:write')
  @ApiEmptyResponse()
  sort(@Body() input: ContentSortDto, @Req() req: HttpRequest) {
    return this.service.sort('locales', input.items, auditActor(req));
  }
  @Get(':code')
  @RequirePermissions('setting:read')
  @ApiDataResponse(AdminLocaleDto)
  detail(@Param('code') code: string) {
    return this.service.detail('locales', code);
  }
  @Post()
  @RequirePermissions('setting:write')
  @ApiDataResponse(AdminLocaleDto, { status: 201 })
  create(@Body() input: LocaleInputDto, @Req() req: HttpRequest) {
    return this.service.save('locales', input, auditActor(req));
  }
  @Patch(':code')
  @RequirePermissions('setting:write')
  @ApiDataResponse(AdminLocaleDto)
  update(@Param('code') code: string, @Body() input: LocalePatchDto, @Req() req: HttpRequest) {
    return this.service.save('locales', input, auditActor(req), code);
  }

  @Delete(':code')
  @HttpCode(204)
  @RequirePermissions('setting:write')
  @ApiEmptyResponse()
  remove(@Param('code') code: string, @Req() req: HttpRequest) {
    return this.service.remove('locales', code, auditActor(req));
  }
}

@ApiTags('currencies')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/currencies')
export class AdminCurrenciesController {
  constructor(private readonly service: Dictionaries) {}
  @Get()
  @RequirePermissions('setting:read')
  @ApiDataResponse(AdminCurrencyDto, { page: true })
  list(@Query() q: EnabledCatalogQueryDto) {
    return this.service.list('currencies', q);
  }
  @Put('sort')
  @HttpCode(204)
  @RequirePermissions('setting:write')
  @ApiEmptyResponse()
  sort(@Body() input: ContentSortDto, @Req() req: HttpRequest) {
    return this.service.sort('currencies', input.items, auditActor(req));
  }
  @Get(':code')
  @RequirePermissions('setting:read')
  @ApiDataResponse(AdminCurrencyDto)
  detail(@Param('code') code: string) {
    return this.service.detail('currencies', code);
  }
  @Post()
  @RequirePermissions('setting:write')
  @ApiDataResponse(AdminCurrencyDto, { status: 201 })
  create(@Body() input: CurrencyInputDto, @Req() req: HttpRequest) {
    return this.service.save('currencies', input, auditActor(req));
  }
  @Patch(':code')
  @RequirePermissions('setting:write')
  @ApiDataResponse(AdminCurrencyDto)
  update(@Param('code') code: string, @Body() input: CurrencyPatchDto, @Req() req: HttpRequest) {
    return this.service.save('currencies', input, auditActor(req), code);
  }

  @Delete(':code')
  @HttpCode(204)
  @RequirePermissions('setting:write')
  @ApiEmptyResponse()
  remove(@Param('code') code: string, @Req() req: HttpRequest) {
    return this.service.remove('currencies', code, auditActor(req));
  }
}

@ApiTags('countries')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/countries')
export class AdminCountriesController {
  constructor(private readonly service: Dictionaries) {}
  @Get()
  @RequirePermissions('setting:read')
  @ApiDataResponse(AdminCountryDto, { page: true })
  list(@Query() q: EnabledCatalogQueryDto) {
    return this.service.list('countries', q);
  }
  @Put('sort')
  @HttpCode(204)
  @RequirePermissions('setting:write')
  @ApiEmptyResponse()
  sort(@Body() input: ContentSortDto, @Req() req: HttpRequest) {
    return this.service.sort('countries', input.items, auditActor(req));
  }
  @Get(':code')
  @RequirePermissions('setting:read')
  @ApiDataResponse(AdminCountryDto)
  detail(@Param('code') code: string) {
    return this.service.detail('countries', code);
  }
  @Post()
  @RequirePermissions('setting:write')
  @ApiDataResponse(AdminCountryDto, { status: 201 })
  create(@Body() input: CountryInputDto, @Req() req: HttpRequest) {
    return this.service.save('countries', input, auditActor(req));
  }
  @Patch(':code')
  @RequirePermissions('setting:write')
  @ApiDataResponse(AdminCountryDto)
  update(@Param('code') code: string, @Body() input: CountryPatchDto, @Req() req: HttpRequest) {
    return this.service.save('countries', input, auditActor(req), code);
  }
}
