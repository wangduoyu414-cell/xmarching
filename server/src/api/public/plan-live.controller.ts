import { PlanMutation } from '../../common/plan-mutation';
import { ApiExtraModels, getSchemaPath } from '@nestjs/swagger';
import { Controller, Body, Query, Get, Post, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  LiveSessionInputDto,
  LiveSessionDto,
  LiveJoinDto,
  LiveAttendanceInputDto,
  LiveAttendanceDto,
  CompanionMessageInputDto,
  CompanionEventDto,
  CompanionHandoffInputDto,
  CompanionHandoffDto,
  ImUserSigDto,
  ImChannelDto,
} from '../../domain/ecosystem/live.dto';
import { PlanListQueryDto } from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · live · public')
@Controller('/api/v1')
export class PlanLivePublicController {
  @Get('live')
  @ApiOperation({
    operationId: 'PlanLivePublicController_getLive',
    summary: 'DRAFT · GET /api/v1/live',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(LiveSessionDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getLive(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'live',
      operationId: 'PlanLivePublicController_getLive',
    });
  }

  @Post('live')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLivePublicController_postLive',
    summary: 'DRAFT · POST /api/v1/live',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(LiveSessionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postLive(@Body() _input: LiveSessionInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'live',
      operationId: 'PlanLivePublicController_postLive',
    });
  }

  @Post('companion/handoff')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLivePublicController_postCompanionHandoff',
    summary: 'DRAFT · POST /api/v1/companion/handoff',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(CompanionHandoffDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postCompanionHandoff(@Body() _input: CompanionHandoffInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'live',
      operationId: 'PlanLivePublicController_postCompanionHandoff',
    });
  }

  @Post('companion/messages')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLivePublicController_postCompanionMessages',
    summary: 'DRAFT · POST /api/v1/companion/messages',
    description:
      'SSE event stream: START \u2192 DELTA/CITATIONS \u2192 DONE, or ERROR. All events carry sessionId. Draft returns the standard 501 JSON envelope.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiExtraModels(CompanionEventDto)
  @ApiResponse({
    status: 200,
    description: 'Server-sent events; event payload follows CompanionEventDto.',
    content: { 'text/event-stream': { schema: { type: 'string' } } },
  })
  @ApiExtension('x-sse-payload', { $ref: getSchemaPath(CompanionEventDto) })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postCompanionMessages(@Body() _input: CompanionMessageInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'live',
      operationId: 'PlanLivePublicController_postCompanionMessages',
    });
  }

  @Get('im/usersig')
  @ApiOperation({
    operationId: 'PlanLivePublicController_getImUsersig',
    summary: 'DRAFT · GET /api/v1/im/usersig',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(ImUserSigDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getImUsersig() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'live',
      operationId: 'PlanLivePublicController_getImUsersig',
    });
  }

  @Get('me/channels')
  @ApiOperation({
    operationId: 'PlanLivePublicController_getMeChannels',
    summary: 'DRAFT · GET /api/v1/me/channels',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(ImChannelDto, { array: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMeChannels() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'live',
      operationId: 'PlanLivePublicController_getMeChannels',
    });
  }

  @Get('live/:id')
  @ApiOperation({
    operationId: 'PlanLivePublicController_getLiveId',
    summary: 'DRAFT · GET /api/v1/live/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LiveSessionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getLiveId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'live',
      operationId: 'PlanLivePublicController_getLiveId',
    });
  }

  @Post('live/:id/check-in')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLivePublicController_postLiveIdCheckIn',
    summary: 'DRAFT · POST /api/v1/live/{id}/check-in',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LiveAttendanceDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postLiveIdCheckIn(@Body() _input: LiveAttendanceInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'live',
      operationId: 'PlanLivePublicController_postLiveIdCheckIn',
    });
  }

  @Post('live/:id/join')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLivePublicController_postLiveIdJoin',
    summary: 'DRAFT · POST /api/v1/live/{id}/join',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LiveJoinDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postLiveIdJoin() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'live',
      operationId: 'PlanLivePublicController_postLiveIdJoin',
    });
  }
}
