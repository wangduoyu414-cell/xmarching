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
import { MembershipLevels } from '../../domain/memberships/levels';
import {
  AdminMemberLevelDto,
  MemberLevelInputDto,
  MemberLevelPatchDto,
  MemberLevelQueryDto,
  MemberLevelSortDto,
} from '../../domain/memberships/levels.dto';
@ApiTags('Membership levels')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/membership-levels')
export class AdminMembershipLevelsController {
  constructor(private readonly levels: MembershipLevels) {}
  @Get()
  @RequirePermissions('membership:read')
  @ApiDataResponse(AdminMemberLevelDto, { page: true })
  list(@Query() q: MemberLevelQueryDto) {
    return this.levels.list(q);
  }
  @Put('sort') @HttpCode(204) @RequirePermissions('membership:review') @ApiEmptyResponse() sort(
    @Body() input: MemberLevelSortDto,
    @Req() req: HttpRequest,
  ) {
    return this.levels.sort(input, auditActor(req));
  }
  @Get(':id') @RequirePermissions('membership:read') @ApiDataResponse(AdminMemberLevelDto) detail(
    @Param('id') id: string,
  ) {
    return this.levels.detail(id);
  }
  @Post()
  @RequirePermissions('membership:review')
  @ApiDataResponse(AdminMemberLevelDto, { status: 201 })
  create(@Body() input: MemberLevelInputDto, @Req() req: HttpRequest) {
    return this.levels.save(input, auditActor(req));
  }
  @Patch(':id')
  @RequirePermissions('membership:review')
  @ApiDataResponse(AdminMemberLevelDto)
  update(@Param('id') id: string, @Body() input: MemberLevelPatchDto, @Req() req: HttpRequest) {
    return this.levels.save(input, auditActor(req), id);
  }
  @Delete(':id') @HttpCode(204) @RequirePermissions('membership:review') @ApiEmptyResponse() remove(
    @Param('id') id: string,
    @Req() req: HttpRequest,
  ) {
    return this.levels.remove(id, auditActor(req));
  }
  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('membership:review')
  @ApiDataResponse(AdminMemberLevelDto)
  restore(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.levels.restore(id, auditActor(req));
  }
}
