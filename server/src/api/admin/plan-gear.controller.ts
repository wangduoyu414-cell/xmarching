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
} from '@nestjs/common';
import { ApiExtension, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { ApiDataResponse } from '../../common/openapi';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Idempotency } from '../../common/redis-tools';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { Gear } from '../../domain/ecosystem/gear';
import {
  GearCategoryDto,
  GearCategoryInputDto,
  GearCategoryPatchDto,
  GearModelDto,
  GearModelInputDto,
  GearModelPatchDto,
  GearOrganizationDto,
  GearOrganizationInputDto,
  GearQueryDto,
  TeamGearDto,
  TeamGearInputDto,
  TeamGearPatchDto,
} from '../../domain/ecosystem/gear.dto';
import { PlanOkDto, PlanVersionDto } from '../../domain/ecosystem/shared.dto';
import { EntityMergeInputDto } from '../../domain/ecosystem/graph.dto';
@ApiTags('Plan · gear · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanGearAdminController {
  constructor(
    private readonly gear: Gear,
    private readonly idem: Idempotency,
  ) {}
  @Get('teams/:id/gear')
  @RequirePermissions('ecosystem_gear:read')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({ operationId: 'PlanGearAdminController_getTeamsIdGear', summary: '乐团装备墙' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(TeamGearDto, { page: true })
  getTeamsIdGear(@Req() req: HttpRequest, @Param('id') id: string, @Query() query: GearQueryDto) {
    return this.gear.wall(req.principal!, { ...query, teamId: id });
  }
  @Get('gear-models')
  @RequirePermissions('ecosystem_gear:read')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanGearAdminController_getGearModels',
    summary: 'GET /gear-models',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GearModelDto, { page: true })
  getGearModels(@Req() req: HttpRequest, @Query() query: GearQueryDto) {
    return this.gear.list(req.principal!, query);
  }
  @Get('gear-models/:id')
  @RequirePermissions('ecosystem_gear:read')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanGearAdminController_getGearModelsId',
    summary: 'GET /gear-models/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GearModelDto)
  getGearModelsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.gear.detail(req.principal!, id);
  }
  @Post('gear-models')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_gear:write')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanGearAdminController_postGearModels',
    summary: 'POST /gear-models',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GearModelDto)
  postGearModels(@Req() req: HttpRequest, @Body() input: GearModelInputDto) {
    return planWrite(this.idem, req, () => this.gear.save(req.principal!, input, auditActor(req)));
  }
  @Patch('gear-models/:id')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_gear:write')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanGearAdminController_patchGearModelsId',
    summary: 'PATCH /gear-models/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GearModelDto)
  patchGearModelsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: GearModelPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.gear.save(req.principal!, input, auditActor(req), id),
    );
  }
  @Delete('gear-models/:id')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_gear:write')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanGearAdminController_deleteGearModelsId',
    summary: 'DELETE /gear-models/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanOkDto)
  deleteGearModelsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return planWrite(this.idem, req, () =>
      this.gear
        .status(req.principal!, id, 'DELETED', undefined, auditActor(req))
        .then(() => ({ ok: true })),
    );
  }
  @Post('gear-models/:id/publish')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_gear:write')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanGearAdminController_postGearModelsIdPublish',
    summary: 'POST /gear-models/:id/publish',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GearModelDto)
  postGearModelsIdPublish(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.gear.status(req.principal!, id, 'PUBLISHED', input, auditActor(req)),
    );
  }
  @Post('gear-models/:id/offline')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_gear:write')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanGearAdminController_postGearModelsIdOffline',
    summary: 'POST /gear-models/:id/offline',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GearModelDto)
  postGearModelsIdOffline(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.gear.status(req.principal!, id, 'HIDDEN', input, auditActor(req)),
    );
  }
  @Post('gear-models/:id/merge')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_gear:write')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanGearAdminController_mergeGearModel',
    summary: 'POST /gear-models/:id/merge',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanOkDto)
  mergeGearModel(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: EntityMergeInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.gear.merge(
        req.principal!,
        { ...input, entityType: 'GEAR', targetId: id },
        auditActor(req),
      ),
    );
  }
  @Get('gear-models/:id/organizations')
  @RequirePermissions('ecosystem_gear:read')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanGearAdminController_getGearOrganizations',
    summary: 'GET /gear-models/:id/organizations',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GearOrganizationDto, { page: true })
  getGearOrganizations(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() query: GearQueryDto,
  ) {
    return this.gear.relations(req.principal!, id, query);
  }
  @Post('gear-models/:id/organizations')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_gear:write')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanGearAdminController_linkGearOrganization',
    summary: 'POST /gear-models/:id/organizations',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GearOrganizationDto)
  linkGearOrganization(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: GearOrganizationInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.gear.linkOrg(req.principal!, id, input, auditActor(req)),
    );
  }
  @Get('team-gear')
  @RequirePermissions('ecosystem_gear:read')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanGearAdminController_getTeamGear', summary: 'GET /team-gear' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(TeamGearDto, { page: true })
  getTeamGear(@Req() req: HttpRequest, @Query() query: GearQueryDto) {
    return this.gear.wall(req.principal!, query);
  }
  @Delete('org-gear/:id')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_gear:write')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanGearAdminController_deleteOrgGear',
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
  @RequirePermissions('ecosystem_gear:read')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanGearAdminController_getGearCategories',
    summary: 'GET /gear-categories',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GearCategoryDto, { page: true })
  getGearCategories(@Req() req: HttpRequest, @Query() query: GearQueryDto) {
    return this.gear.categories(req.principal!, query);
  }
  @Get('gear-categories/:id')
  @RequirePermissions('ecosystem_gear:read')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanGearAdminController_getGearCategoriesId',
    summary: 'GET /gear-categories/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GearCategoryDto)
  getGearCategoriesId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() query: GearQueryDto,
  ) {
    return this.gear.categories(req.principal!, query, id);
  }
  @Post('gear-categories')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_gear:write')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanGearAdminController_postGearCategories',
    summary: 'POST /gear-categories',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GearCategoryDto)
  postGearCategories(@Req() req: HttpRequest, @Body() input: GearCategoryInputDto) {
    return planWrite(this.idem, req, () =>
      this.gear.saveCategory(req.principal!, input, auditActor(req)),
    );
  }
  @Patch('gear-categories/:id')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_gear:write')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanGearAdminController_patchGearCategoriesId',
    summary: 'PATCH /gear-categories/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(GearCategoryDto)
  patchGearCategoriesId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: GearCategoryPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.gear.saveCategory(req.principal!, input, auditActor(req), id),
    );
  }
  @Post('teams/:id/gear')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @RequirePermissions('ecosystem_gear:write')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanGearAdminController_postTeamsIdGear',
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
  @RequirePermissions('ecosystem_gear:write')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanGearAdminController_patchTeamGearId',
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
  @RequirePermissions('ecosystem_gear:write')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanGearAdminController_deleteTeamGearId',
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
