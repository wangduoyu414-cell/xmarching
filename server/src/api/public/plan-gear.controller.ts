import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, Patch, Delete, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  GearModelDto,
  TeamGearInputDto,
  TeamGearPatchDto,
  TeamGearDto,
  GearRankingDto,
} from '../../domain/ecosystem/gear.dto';
import { PlanOkDto, PlanListQueryDto } from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · gear · public')
@Controller('/api/v1')
export class PlanGearPublicController {
  @Get('gear')
  @ApiOperation({
    operationId: 'PlanGearPublicController_getGear',
    summary: 'DRAFT · GET /api/v1/gear',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiDataResponse(GearModelDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getGear(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'gear',
      operationId: 'PlanGearPublicController_getGear',
    });
  }

  @Get('gear/rankings')
  @ApiOperation({
    operationId: 'PlanGearPublicController_getGearRankings',
    summary: 'DRAFT · GET /api/v1/gear/rankings',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiDataResponse(GearRankingDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getGearRankings(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'gear',
      operationId: 'PlanGearPublicController_getGearRankings',
    });
  }

  @Get('gear/:slug')
  @ApiOperation({
    operationId: 'PlanGearPublicController_getGearSlug',
    summary: 'DRAFT · GET /api/v1/gear/{slug}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiParam({ name: 'slug', type: String })
  @ApiDataResponse(GearModelDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getGearSlug() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'gear',
      operationId: 'PlanGearPublicController_getGearSlug',
    });
  }

  @Delete('team-gear/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGearPublicController_deleteTeamGearId',
    summary: 'DRAFT · DELETE /api/v1/team-gear/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  deleteTeamGearId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'gear',
      operationId: 'PlanGearPublicController_deleteTeamGearId',
    });
  }

  @Patch('team-gear/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGearPublicController_patchTeamGearId',
    summary: 'DRAFT · PATCH /api/v1/team-gear/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamGearDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchTeamGearId(@Body() _input: TeamGearPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'gear',
      operationId: 'PlanGearPublicController_patchTeamGearId',
    });
  }

  @Post('teams/:id/gear')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGearPublicController_postTeamsIdGear',
    summary: 'DRAFT · POST /api/v1/teams/{id}/gear',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamGearDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postTeamsIdGear(@Body() _input: TeamGearInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'gear',
      operationId: 'PlanGearPublicController_postTeamsIdGear',
    });
  }
}
