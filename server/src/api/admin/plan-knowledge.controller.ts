import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, Patch, Delete, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  KnowledgeCardInputDto,
  KnowledgeCardPatchDto,
  KnowledgeCardDto,
  KnowledgeTopicInputDto,
  KnowledgeTopicPatchDto,
  KnowledgeTopicDto,
} from '../../domain/ecosystem/knowledge.dto';
import { PlanOkDto, PlanVersionDto, PlanListQueryDto } from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · knowledge · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanKnowledgeAdminController {
  @Get('cards')
  @ApiOperation({
    operationId: 'PlanKnowledgeAdminController_getCards',
    summary: 'DRAFT · GET /api/admin/v1/cards',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_knowledge:read')
  @ApiDataResponse(KnowledgeCardDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getCards(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'knowledge',
      operationId: 'PlanKnowledgeAdminController_getCards',
    });
  }

  @Post('cards')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanKnowledgeAdminController_postCards',
    summary: 'DRAFT · POST /api/admin/v1/cards',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_knowledge:write')
  @HttpCode(200)
  @ApiDataResponse(KnowledgeCardDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postCards(@Body() _input: KnowledgeCardInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'knowledge',
      operationId: 'PlanKnowledgeAdminController_postCards',
    });
  }

  @Get('topics')
  @ApiOperation({
    operationId: 'PlanKnowledgeAdminController_getTopics',
    summary: 'DRAFT · GET /api/admin/v1/topics',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_knowledge:read')
  @ApiDataResponse(KnowledgeTopicDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getTopics(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'knowledge',
      operationId: 'PlanKnowledgeAdminController_getTopics',
    });
  }

  @Post('topics')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanKnowledgeAdminController_postTopics',
    summary: 'DRAFT · POST /api/admin/v1/topics',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_knowledge:write')
  @HttpCode(200)
  @ApiDataResponse(KnowledgeTopicDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postTopics(@Body() _input: KnowledgeTopicInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'knowledge',
      operationId: 'PlanKnowledgeAdminController_postTopics',
    });
  }

  @Delete('cards/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanKnowledgeAdminController_deleteCardsId',
    summary: 'DRAFT · DELETE /api/admin/v1/cards/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_knowledge:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  deleteCardsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'knowledge',
      operationId: 'PlanKnowledgeAdminController_deleteCardsId',
    });
  }

  @Get('cards/:id')
  @ApiOperation({
    operationId: 'PlanKnowledgeAdminController_getCardsId',
    summary: 'DRAFT · GET /api/admin/v1/cards/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_knowledge:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(KnowledgeCardDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getCardsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'knowledge',
      operationId: 'PlanKnowledgeAdminController_getCardsId',
    });
  }

  @Patch('cards/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanKnowledgeAdminController_patchCardsId',
    summary: 'DRAFT · PATCH /api/admin/v1/cards/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_knowledge:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(KnowledgeCardDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchCardsId(@Body() _input: KnowledgeCardPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'knowledge',
      operationId: 'PlanKnowledgeAdminController_patchCardsId',
    });
  }

  @Delete('topics/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanKnowledgeAdminController_deleteTopicsId',
    summary: 'DRAFT · DELETE /api/admin/v1/topics/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_knowledge:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  deleteTopicsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'knowledge',
      operationId: 'PlanKnowledgeAdminController_deleteTopicsId',
    });
  }

  @Get('topics/:id')
  @ApiOperation({
    operationId: 'PlanKnowledgeAdminController_getTopicsId',
    summary: 'DRAFT · GET /api/admin/v1/topics/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_knowledge:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(KnowledgeTopicDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getTopicsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'knowledge',
      operationId: 'PlanKnowledgeAdminController_getTopicsId',
    });
  }

  @Patch('topics/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanKnowledgeAdminController_patchTopicsId',
    summary: 'DRAFT · PATCH /api/admin/v1/topics/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_knowledge:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(KnowledgeTopicDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchTopicsId(@Body() _input: KnowledgeTopicPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'knowledge',
      operationId: 'PlanKnowledgeAdminController_patchTopicsId',
    });
  }

  @Post('cards/:id/publish')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanKnowledgeAdminController_postCardsIdPublish',
    summary: 'DRAFT · POST /api/admin/v1/cards/{id}/publish',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_knowledge:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(KnowledgeCardDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postCardsIdPublish(@Body() _input: PlanVersionDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'knowledge',
      operationId: 'PlanKnowledgeAdminController_postCardsIdPublish',
    });
  }

  @Post('topics/:id/publish')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanKnowledgeAdminController_postTopicsIdPublish',
    summary: 'DRAFT · POST /api/admin/v1/topics/{id}/publish',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_knowledge:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(KnowledgeTopicDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postTopicsIdPublish(@Body() _input: PlanVersionDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'knowledge',
      operationId: 'PlanKnowledgeAdminController_postTopicsIdPublish',
    });
  }
}
