import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, Patch, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  LessonTimelineInputDto,
  LessonTimelinePatchDto,
  LessonTimelineDto,
  LeaveRequestDto,
  HomeworkInputDto,
  HomeworkPatchDto,
  HomeworkDto,
  HomeworkSubmissionDto,
  HomeworkGradeInputDto,
  CampInputDto,
  CampPatchDto,
  CampDto,
  ChallengeInputDto,
  ChallengePatchDto,
  ChallengeDto,
  LearnOrderDto,
  GroupActivationInputDto,
  GroupActivationPatchDto,
  GroupActivationDto,
  RedeemCodeBatchInputDto,
  RedeemCodeBatchPatchDto,
  RedeemCodeBatchDto,
  RedeemCodeDto,
  LearnPackageInputDto,
  LearnPackagePatchDto,
  LearnPackageDto,
  CourseStageInputDto,
  CourseStagePatchDto,
  CourseStageDto,
  SkillNodeInputDto,
  SkillNodePatchDto,
  SkillNodeDto,
  StampDefinitionInputDto,
  StampDefinitionPatchDto,
  StampDefinitionDto,
} from '../../domain/ecosystem/learning.dto';
import {
  PlanVersionDto,
  PlanDecisionDto,
  PlanListQueryDto,
  ConfirmOfflineInputDto,
} from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · learning · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanLearningAdminController {
  @Get('camps')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getCamps',
    summary: 'DRAFT · GET /api/admin/v1/camps',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(CampDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getCamps(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getCamps',
    });
  }

  @Post('camps')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postCamps',
    summary: 'DRAFT · POST /api/admin/v1/camps',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @HttpCode(200)
  @ApiDataResponse(CampDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postCamps(@Body() _input: CampInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_postCamps',
    });
  }

  @Get('challenges')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getChallenges',
    summary: 'DRAFT · GET /api/admin/v1/challenges',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(ChallengeDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getChallenges(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getChallenges',
    });
  }

  @Post('challenges')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postChallenges',
    summary: 'DRAFT · POST /api/admin/v1/challenges',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @HttpCode(200)
  @ApiDataResponse(ChallengeDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postChallenges(@Body() _input: ChallengeInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_postChallenges',
    });
  }

  @Get('course-stages')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getCourseStages',
    summary: 'DRAFT · GET /api/admin/v1/course-stages',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(CourseStageDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getCourseStages(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getCourseStages',
    });
  }

  @Post('course-stages')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postCourseStages',
    summary: 'DRAFT · POST /api/admin/v1/course-stages',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @HttpCode(200)
  @ApiDataResponse(CourseStageDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postCourseStages(@Body() _input: CourseStageInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_postCourseStages',
    });
  }

  @Get('group-activations')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getGroupActivations',
    summary: 'DRAFT · GET /api/admin/v1/group-activations',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(GroupActivationDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getGroupActivations(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getGroupActivations',
    });
  }

  @Post('group-activations')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postGroupActivations',
    summary: 'DRAFT · POST /api/admin/v1/group-activations',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @HttpCode(200)
  @ApiDataResponse(GroupActivationDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postGroupActivations(@Body() _input: GroupActivationInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_postGroupActivations',
    });
  }

  @Get('homework')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getHomework',
    summary: 'DRAFT · GET /api/admin/v1/homework',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(HomeworkDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getHomework(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getHomework',
    });
  }

  @Post('homework')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postHomework',
    summary: 'DRAFT · POST /api/admin/v1/homework',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @HttpCode(200)
  @ApiDataResponse(HomeworkDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postHomework(@Body() _input: HomeworkInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_postHomework',
    });
  }

  @Get('homework-submissions')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getHomeworkSubmissions',
    summary: 'DRAFT · GET /api/admin/v1/homework-submissions',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(HomeworkSubmissionDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getHomeworkSubmissions(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getHomeworkSubmissions',
    });
  }

  @Get('learn-orders')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getLearnOrders',
    summary: 'DRAFT · GET /api/admin/v1/learn-orders',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(LearnOrderDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getLearnOrders(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getLearnOrders',
    });
  }

  @Get('learn-packages')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getLearnPackages',
    summary: 'DRAFT · GET /api/admin/v1/learn-packages',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(LearnPackageDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getLearnPackages(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getLearnPackages',
    });
  }

  @Post('learn-packages')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postLearnPackages',
    summary: 'DRAFT · POST /api/admin/v1/learn-packages',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @HttpCode(200)
  @ApiDataResponse(LearnPackageDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postLearnPackages(@Body() _input: LearnPackageInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_postLearnPackages',
    });
  }

  @Get('leave-requests')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getLeaveRequests',
    summary: 'DRAFT · GET /api/admin/v1/leave-requests',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(LeaveRequestDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getLeaveRequests(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getLeaveRequests',
    });
  }

  @Get('redeem-code-batches')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getRedeemCodeBatches',
    summary: 'DRAFT · GET /api/admin/v1/redeem-code-batches',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(RedeemCodeBatchDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getRedeemCodeBatches(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getRedeemCodeBatches',
    });
  }

  @Post('redeem-code-batches')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postRedeemCodeBatches',
    summary: 'DRAFT · POST /api/admin/v1/redeem-code-batches',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @HttpCode(200)
  @ApiDataResponse(RedeemCodeBatchDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postRedeemCodeBatches(@Body() _input: RedeemCodeBatchInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_postRedeemCodeBatches',
    });
  }

  @Get('skill-nodes')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getSkillNodes',
    summary: 'DRAFT · GET /api/admin/v1/skill-nodes',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(SkillNodeDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getSkillNodes(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getSkillNodes',
    });
  }

  @Post('skill-nodes')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postSkillNodes',
    summary: 'DRAFT · POST /api/admin/v1/skill-nodes',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @HttpCode(200)
  @ApiDataResponse(SkillNodeDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postSkillNodes(@Body() _input: SkillNodeInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_postSkillNodes',
    });
  }

  @Get('stamp-definitions')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getStampDefinitions',
    summary: 'DRAFT · GET /api/admin/v1/stamp-definitions',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(StampDefinitionDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getStampDefinitions(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getStampDefinitions',
    });
  }

  @Post('stamp-definitions')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postStampDefinitions',
    summary: 'DRAFT · POST /api/admin/v1/stamp-definitions',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @HttpCode(200)
  @ApiDataResponse(StampDefinitionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postStampDefinitions(@Body() _input: StampDefinitionInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_postStampDefinitions',
    });
  }

  @Get('timelines')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getTimelines',
    summary: 'DRAFT · GET /api/admin/v1/timelines',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(LessonTimelineDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getTimelines(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getTimelines',
    });
  }

  @Post('timelines')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postTimelines',
    summary: 'DRAFT · POST /api/admin/v1/timelines',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @HttpCode(200)
  @ApiDataResponse(LessonTimelineDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postTimelines(@Body() _input: LessonTimelineInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_postTimelines',
    });
  }

  @Get('camps/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getCampsId',
    summary: 'DRAFT · GET /api/admin/v1/camps/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CampDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getCampsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getCampsId',
    });
  }

  @Patch('camps/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_patchCampsId',
    summary: 'DRAFT · PATCH /api/admin/v1/camps/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CampDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchCampsId(@Body() _input: CampPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_patchCampsId',
    });
  }

  @Get('challenges/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getChallengesId',
    summary: 'DRAFT · GET /api/admin/v1/challenges/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ChallengeDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getChallengesId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getChallengesId',
    });
  }

  @Patch('challenges/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_patchChallengesId',
    summary: 'DRAFT · PATCH /api/admin/v1/challenges/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ChallengeDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchChallengesId(@Body() _input: ChallengePatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_patchChallengesId',
    });
  }

  @Get('course-stages/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getCourseStagesId',
    summary: 'DRAFT · GET /api/admin/v1/course-stages/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CourseStageDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getCourseStagesId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getCourseStagesId',
    });
  }

  @Patch('course-stages/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_patchCourseStagesId',
    summary: 'DRAFT · PATCH /api/admin/v1/course-stages/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CourseStageDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchCourseStagesId(@Body() _input: CourseStagePatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_patchCourseStagesId',
    });
  }

  @Get('group-activations/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getGroupActivationsId',
    summary: 'DRAFT · GET /api/admin/v1/group-activations/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(GroupActivationDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getGroupActivationsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getGroupActivationsId',
    });
  }

  @Patch('group-activations/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_patchGroupActivationsId',
    summary: 'DRAFT · PATCH /api/admin/v1/group-activations/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(GroupActivationDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchGroupActivationsId(@Body() _input: GroupActivationPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_patchGroupActivationsId',
    });
  }

  @Get('homework-submissions/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getHomeworkSubmissionsId',
    summary: 'DRAFT · GET /api/admin/v1/homework-submissions/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(HomeworkSubmissionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getHomeworkSubmissionsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getHomeworkSubmissionsId',
    });
  }

  @Get('homework/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getHomeworkId',
    summary: 'DRAFT · GET /api/admin/v1/homework/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(HomeworkDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getHomeworkId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getHomeworkId',
    });
  }

  @Patch('homework/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_patchHomeworkId',
    summary: 'DRAFT · PATCH /api/admin/v1/homework/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(HomeworkDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchHomeworkId(@Body() _input: HomeworkPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_patchHomeworkId',
    });
  }

  @Get('learn-orders/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getLearnOrdersId',
    summary: 'DRAFT · GET /api/admin/v1/learn-orders/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LearnOrderDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getLearnOrdersId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getLearnOrdersId',
    });
  }

  @Get('learn-packages/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getLearnPackagesId',
    summary: 'DRAFT · GET /api/admin/v1/learn-packages/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LearnPackageDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getLearnPackagesId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getLearnPackagesId',
    });
  }

  @Patch('learn-packages/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_patchLearnPackagesId',
    summary: 'DRAFT · PATCH /api/admin/v1/learn-packages/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LearnPackageDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchLearnPackagesId(@Body() _input: LearnPackagePatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_patchLearnPackagesId',
    });
  }

  @Get('leave-requests/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getLeaveRequestsId',
    summary: 'DRAFT · GET /api/admin/v1/leave-requests/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LeaveRequestDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getLeaveRequestsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getLeaveRequestsId',
    });
  }

  @Get('redeem-code-batches/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getRedeemCodeBatchesId',
    summary: 'DRAFT · GET /api/admin/v1/redeem-code-batches/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(RedeemCodeBatchDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getRedeemCodeBatchesId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getRedeemCodeBatchesId',
    });
  }

  @Patch('redeem-code-batches/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_patchRedeemCodeBatchesId',
    summary: 'DRAFT · PATCH /api/admin/v1/redeem-code-batches/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(RedeemCodeBatchDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchRedeemCodeBatchesId(@Body() _input: RedeemCodeBatchPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_patchRedeemCodeBatchesId',
    });
  }

  @Get('skill-nodes/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getSkillNodesId',
    summary: 'DRAFT · GET /api/admin/v1/skill-nodes/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SkillNodeDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getSkillNodesId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getSkillNodesId',
    });
  }

  @Patch('skill-nodes/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_patchSkillNodesId',
    summary: 'DRAFT · PATCH /api/admin/v1/skill-nodes/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SkillNodeDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchSkillNodesId(@Body() _input: SkillNodePatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_patchSkillNodesId',
    });
  }

  @Get('stamp-definitions/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getStampDefinitionsId',
    summary: 'DRAFT · GET /api/admin/v1/stamp-definitions/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(StampDefinitionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getStampDefinitionsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getStampDefinitionsId',
    });
  }

  @Patch('stamp-definitions/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_patchStampDefinitionsId',
    summary: 'DRAFT · PATCH /api/admin/v1/stamp-definitions/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(StampDefinitionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchStampDefinitionsId(@Body() _input: StampDefinitionPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_patchStampDefinitionsId',
    });
  }

  @Get('timelines/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getTimelinesId',
    summary: 'DRAFT · GET /api/admin/v1/timelines/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LessonTimelineDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getTimelinesId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getTimelinesId',
    });
  }

  @Patch('timelines/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_patchTimelinesId',
    summary: 'DRAFT · PATCH /api/admin/v1/timelines/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LessonTimelineDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchTimelinesId(@Body() _input: LessonTimelinePatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_patchTimelinesId',
    });
  }

  @Post('homework-submissions/:id/grade')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postHomeworkSubmissionsIdGrade',
    summary: 'DRAFT · POST /api/admin/v1/homework-submissions/{id}/grade',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(HomeworkSubmissionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postHomeworkSubmissionsIdGrade(@Body() _input: HomeworkGradeInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_postHomeworkSubmissionsIdGrade',
    });
  }

  @Post('learn-orders/:id/confirm-offline')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postLearnOrdersIdConfirmOffline',
    summary: 'DRAFT · POST /api/admin/v1/learn-orders/{id}/confirm-offline',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LearnOrderDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postLearnOrdersIdConfirmOffline(@Body() _input: ConfirmOfflineInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_postLearnOrdersIdConfirmOffline',
    });
  }

  @Post('leave-requests/:id/review')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postLeaveRequestsIdReview',
    summary: 'DRAFT · POST /api/admin/v1/leave-requests/{id}/review',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LeaveRequestDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postLeaveRequestsIdReview(@Body() _input: PlanDecisionDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_postLeaveRequestsIdReview',
    });
  }

  @Get('redeem-code-batches/:id/codes')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getRedeemCodeBatchesIdCodes',
    summary: 'DRAFT · GET /api/admin/v1/redeem-code-batches/{id}/codes',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(RedeemCodeDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getRedeemCodeBatchesIdCodes(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_getRedeemCodeBatchesIdCodes',
    });
  }

  @Post('timelines/:id/publish')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postTimelinesIdPublish',
    summary: 'DRAFT · POST /api/admin/v1/timelines/{id}/publish',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_learning:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LessonTimelineDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postTimelinesIdPublish(@Body() _input: PlanVersionDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningAdminController_postTimelinesIdPublish',
    });
  }
}
