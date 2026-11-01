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
import { ExpertSpecialties } from '../../domain/content/specialties';
import { ContentSortDto } from '../../domain/content/shared.dto';
import { EnabledCatalogQueryDto } from '../../domain/content/catalog.dto';
import {
  SpecialtyInputDto,
  SpecialtyPatchDto,
  AdminSpecialtyDto,
} from '../../domain/content/specialties.dto';
@ApiTags('Expert specialties')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/expert-specialties')
export class AdminExpertSpecialtiesController {
  constructor(private readonly categories: ExpertSpecialties) {}
  @Get()
  @RequirePermissions('expert:read')
  @ApiDataResponse(AdminSpecialtyDto, { page: true })
  list(@Query() q: EnabledCatalogQueryDto) {
    return this.categories.list(q);
  }
  @Put('sort')
  @HttpCode(204)
  @RequirePermissions('expert:write')
  @ApiEmptyResponse()
  sort(@Body() input: ContentSortDto, @Req() req: HttpRequest) {
    return this.categories.sort(input.items, auditActor(req));
  }
  @Get(':code')
  @RequirePermissions('expert:read')
  @ApiDataResponse(AdminSpecialtyDto)
  detail(@Param('code') code: string) {
    return this.categories.detail(code);
  }
  @Post()
  @RequirePermissions('expert:write')
  @ApiDataResponse(AdminSpecialtyDto, { status: 201 })
  create(@Body() input: SpecialtyInputDto, @Req() req: HttpRequest) {
    return this.categories.save(input, auditActor(req));
  }
  @Patch(':code')
  @RequirePermissions('expert:write')
  @ApiDataResponse(AdminSpecialtyDto)
  update(@Param('code') code: string, @Body() input: SpecialtyPatchDto, @Req() req: HttpRequest) {
    return this.categories.save(input, auditActor(req), code);
  }
  @Delete(':code')
  @HttpCode(204)
  @RequirePermissions('expert:write')
  @ApiEmptyResponse()
  remove(@Param('code') code: string, @Req() req: HttpRequest) {
    return this.categories.remove(code, auditActor(req));
  }
}
