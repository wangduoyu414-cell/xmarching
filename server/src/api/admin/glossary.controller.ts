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
import { Glossary } from '../../domain/content/glossary';
import {
  GlossaryInputDto,
  GlossaryPatchDto,
  GlossaryDto,
  GlossaryQueryDto,
} from '../../domain/content/glossary.dto';
@ApiTags('Glossary')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/glossary-terms')
export class AdminGlossaryController {
  constructor(private readonly glossary: Glossary) {}
  @Get()
  @RequirePermissions('setting:read')
  @ApiDataResponse(GlossaryDto, { page: true })
  list(@Query() q: GlossaryQueryDto) {
    return this.glossary.list(q);
  }
  @Get(':id')
  @RequirePermissions('setting:read')
  @ApiDataResponse(GlossaryDto)
  detail(@Param('id') id: string) {
    return this.glossary.detail(id);
  }
  @Post()
  @RequirePermissions('setting:write')
  @ApiDataResponse(GlossaryDto, { status: 201 })
  create(@Body() input: GlossaryInputDto, @Req() req: HttpRequest) {
    return this.glossary.save(input, auditActor(req));
  }
  @Patch(':id')
  @RequirePermissions('setting:write')
  @ApiDataResponse(GlossaryDto)
  update(@Param('id') id: string, @Body() input: GlossaryPatchDto, @Req() req: HttpRequest) {
    return this.glossary.save(input, auditActor(req), id);
  }
  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('setting:write')
  @ApiEmptyResponse()
  remove(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.glossary.remove(id, auditActor(req));
  }
}
