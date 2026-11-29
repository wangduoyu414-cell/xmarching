import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiExtension, ApiOperation, ApiParam, ApiTags, ApiResponse } from '@nestjs/swagger';
import { Response } from 'express';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { ApiDataResponse } from '../../common/openapi';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Idempotency } from '../../common/redis-tools';
import { Public } from '../../common/security';
import { Gear } from '../../domain/ecosystem/gear';
import {
  GearCategoryPublicDto,
  GearModelPublicDto,
  GearOrganizationDto,
  GearQueryDto,
  GearRankingDto,
  OrgGearInputDto,
  TeamGearDto,
  TeamGearInputDto,
  TeamGearPatchDto,
} from '../../domain/ecosystem/gear.dto';
import { PlanOkDto } from '../../domain/ecosystem/shared.dto';
@ApiTags('Plan · gear · public')
@Controller('/api/v1')
export class PlanGearPublicController {
  constructor(
    private readonly gear: Gear,
    private readonly idem: Idempotency,
  ) {}
  @Get('gear')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanGearPublicController_getGear', summary: 'GET /gear' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GearModelPublicDto, { page: true })
  getGear(@Req() req: HttpRequest, @Query() query: GearQueryDto) {
    return this.gear.list(req.principal, query);
  }
  @Get('gear/rankings')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanGearPublicController_getGearRankings',
    summary: 'GET /gear/rankings',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GearRankingDto, { page: true })
  getGearRankings(@Req() req: HttpRequest, @Query() query: GearQueryDto) {
    return this.gear.list(req.principal, query, true);
  }
  @Get('gear/:slug')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'slug', type: String })
  @ApiOperation({ operationId: 'PlanGearPublicController_getGearSlug', summary: 'GET /gear/:slug' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GearModelPublicDto)
  @ApiResponse({ status: 308, description: '合并后的型号地址见 Location' })
  async getGearSlug(
    @Req() req: HttpRequest,
    @Param('slug') slug: string,
    @Query() query: GearQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const row = await this.gear.detail(req.principal, slug, query.lang);
    if (row.slug !== slug && row.id !== slug)
      res.status(308).setHeader('Location', '/api/v1/gear/' + row.slug);
    return row;
  }
  @Get('gear/:id/teams')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanGearPublicController_getGearTeams',
    summary: 'GET /gear/:id/teams',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(TeamGearDto, { page: true })
  getGearTeams(@Req() req: HttpRequest, @Param('id') id: string, @Query() query: GearQueryDto) {
    return this.gear.wall(req.principal, { ...query, gearModelId: id });
  }
  @Get('teams/:id/gear')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanGearPublicController_getTeamsGear',
    summary: 'GET /teams/:id/gear',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(TeamGearDto, { page: true })
  getTeamsGear(@Req() req: HttpRequest, @Param('id') id: string, @Query() query: GearQueryDto) {
    return this.gear.wall(req.principal, { ...query, teamId: id });
  }
  @Get('orgs/:id/gear')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanGearPublicController_getOrgGear',
    summary: 'GET /orgs/:id/gear',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GearModelPublicDto, { page: true })
  getOrgGear(@Req() req: HttpRequest, @Param('id') id: string, @Query() query: GearQueryDto) {
    return this.gear.list(req.principal, { ...query, orgId: id });
  }
  @Post('orgs/:id/gear')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanGearPublicController_postOrgGear',
    summary: 'POST /orgs/:id/gear',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GearOrganizationDto)
  postOrgGear(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: OrgGearInputDto) {
    return planWrite(this.idem, req, () =>
      this.gear.linkOrg(
        req.principal!,
        input.gearModelId,
        { orgId: id, role: input.role },
        auditActor(req),
      ),
    );
  }
  @Delete('org-gear/:id')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanGearPublicController_deleteOrgGear',
    summary: 'DELETE /org-gear/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanOkDto)
  deleteOrgGear(@Req() req: HttpRequest, @Param('id') id: string) {
    return planWrite(this.idem, req, () =>
      this.gear.unlinkOrg(req.principal!, id, auditActor(req)),
    );
  }
  @Get('gear-categories')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanGearPublicController_getGearCategories',
    summary: 'GET /gear-categories',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GearCategoryPublicDto, { page: true })
  getGearCategories(@Req() req: HttpRequest, @Query() query: GearQueryDto) {
    return this.gear.categories(req.principal, query);
  }
  @Post('teams/:id/gear')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanGearPublicController_postTeamsIdGear',
    summary: 'POST /teams/:id/gear',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(TeamGearDto)
  postTeamsIdGear(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: TeamGearInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.gear.saveWall(req.principal!, id, input, auditActor(req)),
    );
  }
  @Patch('team-gear/:id')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanGearPublicController_patchTeamGearId',
    summary: 'PATCH /team-gear/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(TeamGearDto)
  patchTeamGearId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: TeamGearPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.gear.saveWall(req.principal!, undefined, input, auditActor(req), id),
    );
  }
  @Delete('team-gear/:id')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanGearPublicController_deleteTeamGearId',
    summary: 'DELETE /team-gear/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanOkDto)
  deleteTeamGearId(@Req() req: HttpRequest, @Param('id') id: string) {
    return planWrite(this.idem, req, () =>
      this.gear.removeWall(req.principal!, id, auditActor(req)),
    );
  }
}
