import { ShareTargetDto, ShareTargetQueryDto } from '../../domain/ecosystem/graph.dto';
import { GraphSharing } from '../../domain/ecosystem/graph-sharing';
import {
  ShareCardInputDto,
  ShareCardDto,
  ShareCardAdminDto,
  VerifyCodeAdminDto,
  FollowDto,
} from '../../domain/ecosystem/graph.dto';
import { ShowLinksDto, ShowMusicRemoveDto } from '../../domain/ecosystem/graph.dto';
import { GraphCatalog } from '../../domain/ecosystem/graph-catalog';
import { GraphRelations } from '../../domain/ecosystem/graph-relations';
import { HttpRequest } from '../../common/http';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { Idempotency } from '../../common/redis-tools';
import { planWrite } from '../../common/plan-mutation';
import {
  CreditInputDto,
  CreditDto,
  MentorshipInputDto,
  MentorshipDto,
  ShowWorkInputDto,
  ShowMusicInputDto,
  ShowMusicDto,
} from '../../domain/ecosystem/graph.dto';
import { PlanReasonDto } from '../../domain/ecosystem/shared.dto';
import { PlanMutation } from '../../common/plan-mutation';
import {
  Controller,
  Req,
  Param,
  Body,
  Query,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  HttpCode,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  PersonInputDto,
  PersonPatchDto,
  PersonDto,
  ShowInputDto,
  ShowPatchDto,
  ShowDto,
  MusicPieceInputDto,
  MusicPiecePatchDto,
  MusicPieceDto,
  EntityMergeInputDto,
  CompletenessDto,
  BackfillSettingInputDto,
  BackfillSettingDto,
  BackfillInputDto,
  BackfillBatchDto,
  DisclosureInputDto,
  DisclosurePatchDto,
  DisclosureDto,
  SeedEntryInputDto,
  SeedEntryPatchDto,
  SeedEntryDto,
} from '../../domain/ecosystem/graph.dto';
import { PlanOkDto, PlanVersionDto, PlanListQueryDto } from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · graph · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanGraphAdminController {
  constructor(
    private readonly sharing: GraphSharing,
    private readonly catalog: GraphCatalog,
    private readonly relations: GraphRelations,
    private readonly idem: Idempotency,
  ) {}
  @Get('backfill-batches')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_getBackfillBatches',
    summary: 'DRAFT · GET /api/admin/v1/backfill-batches',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:read')
  @ApiDataResponse(BackfillBatchDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getBackfillBatches(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_getBackfillBatches',
    });
  }

  @Post('backfill-batches')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postBackfillBatches',
    summary: 'DRAFT · POST /api/admin/v1/backfill-batches',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiDataResponse(BackfillBatchDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postBackfillBatches(@Body() _input: BackfillInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_postBackfillBatches',
    });
  }

  @Get('backfill-settings')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_getBackfillSettings',
    summary: 'DRAFT · GET /api/admin/v1/backfill-settings',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:read')
  @ApiDataResponse(BackfillSettingDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getBackfillSettings() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_getBackfillSettings',
    });
  }

  @Put('backfill-settings')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_putBackfillSettings',
    summary: 'DRAFT · PUT /api/admin/v1/backfill-settings',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:write')
  @ApiDataResponse(BackfillSettingDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  putBackfillSettings(@Body() _input: BackfillSettingInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_putBackfillSettings',
    });
  }

  @Get('completeness')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_getCompleteness',
    summary: 'DRAFT · GET /api/admin/v1/completeness',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:read')
  @ApiDataResponse(CompletenessDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getCompleteness(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_getCompleteness',
    });
  }

  @Get('disclosures')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_getDisclosures',
    summary: 'DRAFT · GET /api/admin/v1/disclosures',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:read')
  @ApiDataResponse(DisclosureDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getDisclosures(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_getDisclosures',
    });
  }

  @Post('disclosures')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postDisclosures',
    summary: 'DRAFT · POST /api/admin/v1/disclosures',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiDataResponse(DisclosureDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postDisclosures(@Body() _input: DisclosureInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_postDisclosures',
    });
  }

  @Get('music')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_getMusic',
    summary: 'GET /api/admin/v1/music',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:read')
  @ApiDataResponse(MusicPieceDto, { page: true })
  getMusic(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.catalog.list('music', query, req.principal!);
  }

  @Post('music')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postMusic',
    summary: 'POST /api/admin/v1/music',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiDataResponse(MusicPieceDto)
  @TransactionalAudit()
  postMusic(@Req() req: HttpRequest, @Body() input: MusicPieceInputDto) {
    return planWrite(this.idem, req, () =>
      this.catalog.save('music', req.principal!, input, auditActor(req)),
    );
  }

  @Get('people')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_getPeople',
    summary: 'GET /api/admin/v1/people',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:read')
  @ApiDataResponse(PersonDto, { page: true })
  getPeople(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.catalog.list('people', query, req.principal!);
  }

  @Post('people')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postPeople',
    summary: 'POST /api/admin/v1/people',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiDataResponse(PersonDto)
  @TransactionalAudit()
  postPeople(@Req() req: HttpRequest, @Body() input: PersonInputDto) {
    return planWrite(this.idem, req, () =>
      this.catalog.save('people', req.principal!, input, auditActor(req)),
    );
  }

  @Get('seed-entries')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_getSeedEntries',
    summary: 'DRAFT · GET /api/admin/v1/seed-entries',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:read')
  @ApiDataResponse(SeedEntryDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getSeedEntries(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_getSeedEntries',
    });
  }

  @Post('seed-entries')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postSeedEntries',
    summary: 'DRAFT · POST /api/admin/v1/seed-entries',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiDataResponse(SeedEntryDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postSeedEntries(@Body() _input: SeedEntryInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_postSeedEntries',
    });
  }

  @Get('shows')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_getShows',
    summary: 'GET /api/admin/v1/shows',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:read')
  @ApiDataResponse(ShowDto, { page: true })
  getShows(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.catalog.list('shows', query, req.principal!);
  }

  @Post('shows')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postShows',
    summary: 'POST /api/admin/v1/shows',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiDataResponse(ShowDto)
  @TransactionalAudit()
  postShows(@Req() req: HttpRequest, @Body() input: ShowInputDto) {
    return planWrite(this.idem, req, () =>
      this.catalog.save('shows', req.principal!, input, auditActor(req)),
    );
  }

  @Post('entities/merge')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postEntitiesMerge',
    summary: 'DRAFT · POST /api/admin/v1/entities/merge',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiDataResponse(PlanOkDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postEntitiesMerge(@Body() _input: EntityMergeInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_postEntitiesMerge',
    });
  }

  @Get('backfill-batches/:id')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_getBackfillBatchesId',
    summary: 'DRAFT · GET /api/admin/v1/backfill-batches/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(BackfillBatchDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getBackfillBatchesId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_getBackfillBatchesId',
    });
  }

  @Delete('disclosures/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_deleteDisclosuresId',
    summary: 'DRAFT · DELETE /api/admin/v1/disclosures/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  deleteDisclosuresId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_deleteDisclosuresId',
    });
  }

  @Get('disclosures/:id')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_getDisclosuresId',
    summary: 'DRAFT · GET /api/admin/v1/disclosures/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(DisclosureDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getDisclosuresId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_getDisclosuresId',
    });
  }

  @Patch('disclosures/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_patchDisclosuresId',
    summary: 'DRAFT · PATCH /api/admin/v1/disclosures/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(DisclosureDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchDisclosuresId(@Body() _input: DisclosurePatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_patchDisclosuresId',
    });
  }

  @Delete('music/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_deleteMusicId',
    summary: 'DELETE /api/admin/v1/music/{id}',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  @TransactionalAudit()
  deleteMusicId(@Req() req: HttpRequest, @Param('id') id: string) {
    return planWrite(this.idem, req, () =>
      this.catalog.state('music', req.principal!, id, 'delete', undefined, auditActor(req)),
    );
  }

  @Get('music/:id')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_getMusicId',
    summary: 'GET /api/admin/v1/music/{id}',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MusicPieceDto)
  getMusicId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.catalog.detail('music', id, req.principal!);
  }

  @Patch('music/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_patchMusicId',
    summary: 'PATCH /api/admin/v1/music/{id}',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MusicPieceDto)
  @TransactionalAudit()
  patchMusicId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: MusicPiecePatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.catalog.save('music', req.principal!, input, auditActor(req), id),
    );
  }

  @Delete('people/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_deletePeopleId',
    summary: 'DELETE /api/admin/v1/people/{id}',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  @TransactionalAudit()
  deletePeopleId(@Req() req: HttpRequest, @Param('id') id: string) {
    return planWrite(this.idem, req, () =>
      this.catalog.state('people', req.principal!, id, 'delete', undefined, auditActor(req)),
    );
  }

  @Get('people/:id')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_getPeopleId',
    summary: 'GET /api/admin/v1/people/{id}',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PersonDto)
  getPeopleId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.catalog.detail('people', id, req.principal!);
  }

  @Patch('people/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_patchPeopleId',
    summary: 'PATCH /api/admin/v1/people/{id}',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PersonDto)
  @TransactionalAudit()
  patchPeopleId(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: PersonPatchDto) {
    return planWrite(this.idem, req, () =>
      this.catalog.save('people', req.principal!, input, auditActor(req), id),
    );
  }

  @Delete('seed-entries/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_deleteSeedEntriesId',
    summary: 'DRAFT · DELETE /api/admin/v1/seed-entries/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  deleteSeedEntriesId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_deleteSeedEntriesId',
    });
  }

  @Get('seed-entries/:id')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_getSeedEntriesId',
    summary: 'DRAFT · GET /api/admin/v1/seed-entries/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SeedEntryDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getSeedEntriesId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_getSeedEntriesId',
    });
  }

  @Patch('seed-entries/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_patchSeedEntriesId',
    summary: 'DRAFT · PATCH /api/admin/v1/seed-entries/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SeedEntryDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchSeedEntriesId(@Body() _input: SeedEntryPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_patchSeedEntriesId',
    });
  }

  @Delete('shows/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_deleteShowsId',
    summary: 'DELETE /api/admin/v1/shows/{id}',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  @TransactionalAudit()
  deleteShowsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return planWrite(this.idem, req, () =>
      this.catalog.state('shows', req.principal!, id, 'delete', undefined, auditActor(req)),
    );
  }

  @Get('shows/:id')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_getShowsId',
    summary: 'GET /api/admin/v1/shows/{id}',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ShowDto)
  getShowsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.catalog.detail('shows', id, req.principal!);
  }

  @Patch('shows/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_patchShowsId',
    summary: 'PATCH /api/admin/v1/shows/{id}',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ShowDto)
  @TransactionalAudit()
  patchShowsId(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: ShowPatchDto) {
    return planWrite(this.idem, req, () =>
      this.catalog.save('shows', req.principal!, input, auditActor(req), id),
    );
  }

  @Post('backfill-batches/:id/commit')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postBackfillBatchesIdCommit',
    summary: 'DRAFT · POST /api/admin/v1/backfill-batches/{id}/commit',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(BackfillBatchDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postBackfillBatchesIdCommit() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_postBackfillBatchesIdCommit',
    });
  }

  @Post('backfill-batches/:id/preview')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postBackfillBatchesIdPreview',
    summary: 'DRAFT · POST /api/admin/v1/backfill-batches/{id}/preview',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(BackfillBatchDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postBackfillBatchesIdPreview() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_postBackfillBatchesIdPreview',
    });
  }

  @Post('music/:id/offline')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postMusicIdOffline',
    summary: 'POST /api/admin/v1/music/{id}/offline',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MusicPieceDto)
  @TransactionalAudit()
  postMusicIdOffline(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.catalog.state('music', req.principal!, id, 'offline', input.version, auditActor(req)),
    );
  }

  @Post('music/:id/publish')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postMusicIdPublish',
    summary: 'POST /api/admin/v1/music/{id}/publish',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MusicPieceDto)
  @TransactionalAudit()
  postMusicIdPublish(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.catalog.state('music', req.principal!, id, 'publish', input.version, auditActor(req)),
    );
  }

  @Post('people/:id/offline')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postPeopleIdOffline',
    summary: 'POST /api/admin/v1/people/{id}/offline',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PersonDto)
  @TransactionalAudit()
  postPeopleIdOffline(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.catalog.state('people', req.principal!, id, 'offline', input.version, auditActor(req)),
    );
  }

  @Post('people/:id/publish')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postPeopleIdPublish',
    summary: 'POST /api/admin/v1/people/{id}/publish',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PersonDto)
  @TransactionalAudit()
  postPeopleIdPublish(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.catalog.state('people', req.principal!, id, 'publish', input.version, auditActor(req)),
    );
  }

  @Post('shows/:id/offline')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postShowsIdOffline',
    summary: 'POST /api/admin/v1/shows/{id}/offline',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ShowDto)
  @TransactionalAudit()
  postShowsIdOffline(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.catalog.state('shows', req.principal!, id, 'offline', input.version, auditActor(req)),
    );
  }

  @Post('shows/:id/publish')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postShowsIdPublish',
    summary: 'POST /api/admin/v1/shows/{id}/publish',
    description: '范围权限、版本及公开隐私规则由领域服务检查。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ShowDto)
  @TransactionalAudit()
  postShowsIdPublish(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.catalog.state('shows', req.principal!, id, 'publish', input.version, auditActor(req)),
    );
  }

  @Get('credits')
  @RequirePermissions('ecosystem_graph:read')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_getcreditList',
    summary: 'GET /api/admin/v1/credits',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CreditDto, { page: true })
  getcreditList(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.relations.creditList(req.principal!, query);
  }

  @Get('mentorships')
  @RequirePermissions('ecosystem_graph:read')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_getmentorshipList',
    summary: 'GET /api/admin/v1/mentorships',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MentorshipDto, { page: true })
  getmentorshipList(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.relations.mentorshipList(req.principal!, query);
  }

  @Post('mentorships')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_graph:write')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postMentorship',
    summary: 'POST /api/admin/v1/mentorships',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MentorshipDto)
  postMentorship(@Req() req: HttpRequest, @Body() input: MentorshipInputDto) {
    return planWrite(this.idem, req, () =>
      this.relations.mentorship(req.principal!, input, auditActor(req)),
    );
  }

  @Post('shows/:id/credits')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_graph:write')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postcredit',
    summary: 'POST /api/admin/v1/shows/{id}/credits',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CreditDto)
  @ApiParam({ name: 'id', type: String })
  postcredit(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: CreditInputDto) {
    return planWrite(this.idem, req, () =>
      this.relations.credit(req.principal!, id, input, auditActor(req)),
    );
  }

  @Post('shows/:id/music')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_graph:write')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postmusic',
    summary: 'POST /api/admin/v1/shows/{id}/music',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ShowMusicDto)
  @ApiParam({ name: 'id', type: String })
  postmusic(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: ShowMusicInputDto) {
    return planWrite(this.idem, req, () =>
      this.relations.music(req.principal!, id, input, auditActor(req)),
    );
  }

  @Post('shows/:id/works')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_graph:write')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postwork',
    summary: 'POST /api/admin/v1/shows/{id}/works',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ShowDto)
  @ApiParam({ name: 'id', type: String })
  postwork(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: ShowWorkInputDto) {
    return planWrite(this.idem, req, () =>
      this.relations.work(req.principal!, id, input.workId, auditActor(req)),
    );
  }

  @Post('credits/:id/confirm')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_graph:write')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_creditconfirm',
    summary: 'POST /api/admin/v1/credits/{id}/confirm',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CreditDto)
  @ApiParam({ name: 'id', type: String })
  creditconfirm(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: PlanReasonDto) {
    return planWrite(this.idem, req, () =>
      this.relations.creditDecision(req.principal!, id, 'CONFIRM', input.reason, auditActor(req)),
    );
  }

  @Post('credits/:id/reject')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_graph:write')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_creditreject',
    summary: 'POST /api/admin/v1/credits/{id}/reject',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CreditDto)
  @ApiParam({ name: 'id', type: String })
  creditreject(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: PlanReasonDto) {
    return planWrite(this.idem, req, () =>
      this.relations.creditDecision(req.principal!, id, 'REJECT', input.reason, auditActor(req)),
    );
  }

  @Post('credits/:id/dispute')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_graph:write')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_creditdispute',
    summary: 'POST /api/admin/v1/credits/{id}/dispute',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CreditDto)
  @ApiParam({ name: 'id', type: String })
  creditdispute(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: PlanReasonDto) {
    return planWrite(this.idem, req, () =>
      this.relations.creditDecision(req.principal!, id, 'DISPUTE', input.reason, auditActor(req)),
    );
  }

  @Post('mentorships/:id/confirm')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_graph:write')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_mentorshipconfirm',
    summary: 'POST /api/admin/v1/mentorships/{id}/confirm',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MentorshipDto)
  @ApiParam({ name: 'id', type: String })
  mentorshipconfirm(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanReasonDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.relations.mentorshipDecision(req.principal!, id, true, input.reason, auditActor(req)),
    );
  }

  @Post('mentorships/:id/reject')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_graph:write')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_mentorshipreject',
    summary: 'POST /api/admin/v1/mentorships/{id}/reject',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(MentorshipDto)
  @ApiParam({ name: 'id', type: String })
  mentorshipreject(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: PlanReasonDto) {
    return planWrite(this.idem, req, () =>
      this.relations.mentorshipDecision(req.principal!, id, false, input.reason, auditActor(req)),
    );
  }

  @Post('credits')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_graph:write')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_createCredit',
    summary: 'POST /api/admin/v1/credits',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CreditDto)
  createCredit(@Req() req: HttpRequest, @Body() input: CreditInputDto) {
    return planWrite(this.idem, req, () =>
      this.relations.credit(req.principal!, input.showId, input, auditActor(req)),
    );
  }

  @Get('shows/:id/links')
  @RequirePermissions('ecosystem_graph:read')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_getShowLinks',
    summary: 'GET /api/admin/v1/shows/{id}/links',
  })
  @ApiParam({ name: 'id', type: String })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ShowLinksDto)
  getShowLinks(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.relations.links(id, req.principal!);
  }

  @Post('shows/:id/music/remove')
  @RequirePermissions('ecosystem_graph:write')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_removeShowMusic',
    summary: 'POST /api/admin/v1/shows/{id}/music/remove',
  })
  @ApiParam({ name: 'id', type: String })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanOkDto)
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  removeShowMusic(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ShowMusicRemoveDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.relations.removeMusic(req.principal!, id, input.musicId, auditActor(req)),
    );
  }

  @Get('share-cards')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_listShareCards',
    summary: 'GET /api/admin/v1/share-cards',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:read')
  @ApiDataResponse(ShareCardAdminDto, { page: true })
  listShareCards(@Req() req: HttpRequest, @Query() q: PlanListQueryDto) {
    return this.sharing.list(req.principal!, q);
  }

  @Post('share-cards')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_createShareCard',
    summary: 'POST /api/admin/v1/share-cards',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(ShareCardDto)
  createShareCard(@Req() req: HttpRequest, @Body() input: ShareCardInputDto) {
    return planWrite(this.idem, req, () =>
      this.sharing.create(req.principal!, input, auditActor(req)),
    );
  }

  @Get('verify-codes')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_listVerifyCodes',
    summary: 'GET /api/admin/v1/verify-codes',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:read')
  @ApiDataResponse(VerifyCodeAdminDto, { page: true })
  listVerifyCodes(@Req() req: HttpRequest, @Query() q: PlanListQueryDto) {
    return this.sharing.list(req.principal!, q, true);
  }

  @Post('verify-codes/:id/revoke')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_revokeVerifyCode',
    summary: 'POST /api/admin/v1/verify-codes/:id/revoke',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(PlanOkDto)
  revokeVerifyCode(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: PlanReasonDto) {
    return planWrite(this.idem, req, () =>
      this.sharing.revoke(req.principal!, id, input.reason, auditActor(req)),
    );
  }

  @Get('follows')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_listFollows',
    summary: 'GET /api/admin/v1/follows',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:read')
  @ApiDataResponse(FollowDto, { page: true })
  listFollows(@Req() req: HttpRequest, @Query() q: PlanListQueryDto) {
    return this.sharing.follows(req.principal!, q);
  }

  @Get('share-targets')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_listShareTargets',
    summary: 'GET /api/admin/v1/share-targets',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_graph:read')
  @ApiDataResponse(ShareTargetDto, { page: true })
  listShareTargets(@Req() req: HttpRequest, @Query() q: ShareTargetQueryDto) {
    return this.sharing.targets(req.principal!, q);
  }
}
