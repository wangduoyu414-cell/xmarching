import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import { KnowledgeCardDto, KnowledgeTopicDto } from '../../domain/ecosystem/knowledge.dto';

@ApiTags('Plan · knowledge · public')
@Controller('/api/v1')
export class PlanKnowledgePublicController {
  @Get('cards/:slug')
  @ApiOperation({
    operationId: 'PlanKnowledgePublicController_getCardsSlug',
    summary: 'DRAFT · GET /api/v1/cards/{slug}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiParam({ name: 'slug', type: String })
  @ApiDataResponse(KnowledgeCardDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getCardsSlug() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'knowledge',
      operationId: 'PlanKnowledgePublicController_getCardsSlug',
    });
  }

  @Get('topics/:slug')
  @ApiOperation({
    operationId: 'PlanKnowledgePublicController_getTopicsSlug',
    summary: 'DRAFT · GET /api/v1/topics/{slug}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiParam({ name: 'slug', type: String })
  @ApiDataResponse(KnowledgeTopicDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getTopicsSlug() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'knowledge',
      operationId: 'PlanKnowledgePublicController_getTopicsSlug',
    });
  }
}
