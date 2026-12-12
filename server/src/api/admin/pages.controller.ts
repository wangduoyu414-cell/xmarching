import { BizException } from '../../common/errors/biz.exception';
import { assertPageScope } from '../../domain/content/editor-policy';
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { AdminAudience, RequirePermissions, RequireAnyPermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { PaginationDto } from '../../common/pagination';
import { Pages } from '../../domain/content/pages';
import {
  AdminPageDto,
  PagePatchDto,
  PagePublishDto,
  PageVersionDto,
} from '../../domain/content/page.dto';
class PageQueryDto extends PaginationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  requiresConsent?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) q?: string;
}
@ApiTags('Page administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/pages')
export class AdminPagesController {
  constructor(private readonly pages: Pages) {}
  @Get() @RequirePermissions('page:read') @ApiDataResponse(AdminPageDto, { page: true }) list(
    @Query() q: PageQueryDto,
  ) {
    return this.pages.list(q);
  }
  @Get(':key') @RequirePermissions('page:read') @ApiDataResponse(AdminPageDto) detail(
    @Param('key') key: string,
  ) {
    return this.pages.detail(key);
  }
  @Patch(':key')
  @RequireAnyPermissions('page:write', 'page:ABOUT_INTRO:write')
  @ApiDataResponse(AdminPageDto)
  update(@Param('key') key: string, @Body() input: PagePatchDto, @Req() req: HttpRequest) {
    assertPageScope(req.principal!, key, 'write');
    return this.pages.update(key, input, auditActor(req));
  }
  @Post(':key/publish')
  @HttpCode(200)
  @RequireAnyPermissions('page:publish', 'page:ABOUT_INTRO:publish')
  @ApiDataResponse(AdminPageDto)
  publish(@Param('key') key: string, @Body() input: PagePublishDto, @Req() req: HttpRequest) {
    assertPageScope(req.principal!, key, 'publish');
    if (!req.principal!.permissions.includes('page:publish') && input.requireReconsent)
      throw new BizException('FORBIDDEN');
    return this.pages.publish(key, input, auditActor(req), req.principal!);
  }
  @Get(':key/versions')
  @RequirePermissions('page:read')
  @ApiDataResponse(PageVersionDto, { array: true })
  versions(@Param('key') key: string) {
    return this.pages.versions(key);
  }
}
