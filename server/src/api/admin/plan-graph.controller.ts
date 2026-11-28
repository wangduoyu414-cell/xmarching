import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, Put, Patch, Delete, HttpCode } from '@nestjs/common';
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
    summary: 'DRAFT · GET /api/admin/v1/music',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:read')
  @ApiDataResponse(MusicPieceDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMusic(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_getMusic',
    });
  }

  @Post('music')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postMusic',
    summary: 'DRAFT · POST /api/admin/v1/music',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiDataResponse(MusicPieceDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postMusic(@Body() _input: MusicPieceInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_postMusic',
    });
  }

  @Get('people')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_getPeople',
    summary: 'DRAFT · GET /api/admin/v1/people',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:read')
  @ApiDataResponse(PersonDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getPeople(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_getPeople',
    });
  }

  @Post('people')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postPeople',
    summary: 'DRAFT · POST /api/admin/v1/people',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiDataResponse(PersonDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postPeople(@Body() _input: PersonInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_postPeople',
    });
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
    summary: 'DRAFT · GET /api/admin/v1/shows',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:read')
  @ApiDataResponse(ShowDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getShows(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_getShows',
    });
  }

  @Post('shows')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postShows',
    summary: 'DRAFT · POST /api/admin/v1/shows',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiDataResponse(ShowDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postShows(@Body() _input: ShowInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_postShows',
    });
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
    summary: 'DRAFT · DELETE /api/admin/v1/music/{id}',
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
  deleteMusicId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_deleteMusicId',
    });
  }

  @Get('music/:id')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_getMusicId',
    summary: 'DRAFT · GET /api/admin/v1/music/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MusicPieceDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMusicId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_getMusicId',
    });
  }

  @Patch('music/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_patchMusicId',
    summary: 'DRAFT · PATCH /api/admin/v1/music/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MusicPieceDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchMusicId(@Body() _input: MusicPiecePatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_patchMusicId',
    });
  }

  @Delete('people/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_deletePeopleId',
    summary: 'DRAFT · DELETE /api/admin/v1/people/{id}',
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
  deletePeopleId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_deletePeopleId',
    });
  }

  @Get('people/:id')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_getPeopleId',
    summary: 'DRAFT · GET /api/admin/v1/people/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PersonDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getPeopleId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_getPeopleId',
    });
  }

  @Patch('people/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_patchPeopleId',
    summary: 'DRAFT · PATCH /api/admin/v1/people/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PersonDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchPeopleId(@Body() _input: PersonPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_patchPeopleId',
    });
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
    summary: 'DRAFT · DELETE /api/admin/v1/shows/{id}',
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
  deleteShowsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_deleteShowsId',
    });
  }

  @Get('shows/:id')
  @ApiOperation({
    operationId: 'PlanGraphAdminController_getShowsId',
    summary: 'DRAFT · GET /api/admin/v1/shows/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ShowDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getShowsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_getShowsId',
    });
  }

  @Patch('shows/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_patchShowsId',
    summary: 'DRAFT · PATCH /api/admin/v1/shows/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ShowDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchShowsId(@Body() _input: ShowPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_patchShowsId',
    });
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
    summary: 'DRAFT · POST /api/admin/v1/music/{id}/offline',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MusicPieceDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postMusicIdOffline(@Body() _input: PlanVersionDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_postMusicIdOffline',
    });
  }

  @Post('music/:id/publish')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postMusicIdPublish',
    summary: 'DRAFT · POST /api/admin/v1/music/{id}/publish',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MusicPieceDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postMusicIdPublish(@Body() _input: PlanVersionDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_postMusicIdPublish',
    });
  }

  @Post('people/:id/offline')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postPeopleIdOffline',
    summary: 'DRAFT · POST /api/admin/v1/people/{id}/offline',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PersonDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postPeopleIdOffline(@Body() _input: PlanVersionDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_postPeopleIdOffline',
    });
  }

  @Post('people/:id/publish')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postPeopleIdPublish',
    summary: 'DRAFT · POST /api/admin/v1/people/{id}/publish',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PersonDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postPeopleIdPublish(@Body() _input: PlanVersionDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_postPeopleIdPublish',
    });
  }

  @Post('shows/:id/offline')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postShowsIdOffline',
    summary: 'DRAFT · POST /api/admin/v1/shows/{id}/offline',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ShowDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postShowsIdOffline(@Body() _input: PlanVersionDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_postShowsIdOffline',
    });
  }

  @Post('shows/:id/publish')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphAdminController_postShowsIdPublish',
    summary: 'DRAFT · POST /api/admin/v1/shows/{id}/publish',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_graph:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ShowDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postShowsIdPublish(@Body() _input: PlanVersionDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphAdminController_postShowsIdPublish',
    });
  }
}
