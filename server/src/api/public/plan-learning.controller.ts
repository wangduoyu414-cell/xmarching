import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  LearnLessonDto,
  LessonTimelineDto,
  CheckInInputDto,
  CheckInDto,
  CheckInWallDto,
  StampDto,
  LeaveRequestInputDto,
  LeaveRequestDto,
  HomeworkInputDto,
  HomeworkDto,
  HomeworkSubmissionInputDto,
  HomeworkSubmissionDto,
  CampDto,
  CampEnrollmentDto,
  ChallengeDto,
  AssessmentInputDto,
  AssessmentDto,
  EntitlementDto,
  RedeemInputDto,
  RedeemResultDto,
  LearnOrderInputDto,
  LearnOrderDto,
  GroupActivationInputDto,
  GroupActivationDto,
} from '../../domain/ecosystem/learning.dto';
import {
  PlanListQueryDto,
  PlanPayInputDto,
  PlanPaymentDto,
} from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · learning · public')
@Controller('/api/v1')
export class PlanLearningPublicController {
  @Post('assessments')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postAssessments',
    summary: 'DRAFT · POST /api/v1/assessments',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(AssessmentDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postAssessments(@Body() _input: AssessmentInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningPublicController_postAssessments',
    });
  }

  @Get('camps')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getCamps',
    summary: 'DRAFT · GET /api/v1/camps',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiDataResponse(CampDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getCamps(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningPublicController_getCamps',
    });
  }

  @Get('check-in-walls')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getCheckInWalls',
    summary: 'DRAFT · GET /api/v1/check-in-walls',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(CheckInWallDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getCheckInWalls(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningPublicController_getCheckInWalls',
    });
  }

  @Post('check-ins')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postCheckIns',
    summary: 'DRAFT · POST /api/v1/check-ins',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(CheckInDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postCheckIns(@Body() _input: CheckInInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningPublicController_postCheckIns',
    });
  }

  @Post('group-activations')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postGroupActivations',
    summary: 'DRAFT · POST /api/v1/group-activations',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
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
      operationId: 'PlanLearningPublicController_postGroupActivations',
    });
  }

  @Post('homework')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postHomework',
    summary: 'DRAFT · POST /api/v1/homework',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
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
      operationId: 'PlanLearningPublicController_postHomework',
    });
  }

  @Post('learn-orders')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postLearnOrders',
    summary: 'DRAFT · POST /api/v1/learn-orders',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(LearnOrderDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postLearnOrders(@Body() _input: LearnOrderInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningPublicController_postLearnOrders',
    });
  }

  @Post('leave-requests')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postLeaveRequests',
    summary: 'DRAFT · POST /api/v1/leave-requests',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(LeaveRequestDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postLeaveRequests(@Body() _input: LeaveRequestInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningPublicController_postLeaveRequests',
    });
  }

  @Post('redeem')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postRedeem',
    summary: 'DRAFT · POST /api/v1/redeem',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(RedeemResultDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postRedeem(@Body() _input: RedeemInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningPublicController_postRedeem',
    });
  }

  @Get('me/entitlements')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getMeEntitlements',
    summary: 'DRAFT · GET /api/v1/me/entitlements',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(EntitlementDto, { array: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMeEntitlements() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningPublicController_getMeEntitlements',
    });
  }

  @Get('me/stamps')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getMeStamps',
    summary: 'DRAFT · GET /api/v1/me/stamps',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(StampDto, { array: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMeStamps() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningPublicController_getMeStamps',
    });
  }

  @Get('challenges/:id')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getChallengesId',
    summary: 'DRAFT · GET /api/v1/challenges/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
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
      operationId: 'PlanLearningPublicController_getChallengesId',
    });
  }

  @Get('homework-submissions/:id')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getHomeworkSubmissionsId',
    summary: 'DRAFT · GET /api/v1/homework-submissions/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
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
      operationId: 'PlanLearningPublicController_getHomeworkSubmissionsId',
    });
  }

  @Get('homework/:id')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getHomeworkId',
    summary: 'DRAFT · GET /api/v1/homework/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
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
      operationId: 'PlanLearningPublicController_getHomeworkId',
    });
  }

  @Get('learn-orders/:id')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getLearnOrdersId',
    summary: 'DRAFT · GET /api/v1/learn-orders/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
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
      operationId: 'PlanLearningPublicController_getLearnOrdersId',
    });
  }

  @Get('lessons/:id')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getLessonsId',
    summary: 'DRAFT · GET /api/v1/lessons/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LearnLessonDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getLessonsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningPublicController_getLessonsId',
    });
  }

  @Post('camps/:id/enroll')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postCampsIdEnroll',
    summary: 'DRAFT · POST /api/v1/camps/{id}/enroll',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CampEnrollmentDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postCampsIdEnroll() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningPublicController_postCampsIdEnroll',
    });
  }

  @Post('homework/:id/submissions')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postHomeworkIdSubmissions',
    summary: 'DRAFT · POST /api/v1/homework/{id}/submissions',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(HomeworkSubmissionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postHomeworkIdSubmissions(@Body() _input: HomeworkSubmissionInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningPublicController_postHomeworkIdSubmissions',
    });
  }

  @Post('learn-orders/:id/pay')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postLearnOrdersIdPay',
    summary: 'DRAFT · POST /api/v1/learn-orders/{id}/pay',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanPaymentDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postLearnOrdersIdPay(@Body() _input: PlanPayInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningPublicController_postLearnOrdersIdPay',
    });
  }

  @Get('lessons/:id/timeline')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getLessonsIdTimeline',
    summary: 'DRAFT · GET /api/v1/lessons/{id}/timeline',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LessonTimelineDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getLessonsIdTimeline() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'learning',
      operationId: 'PlanLearningPublicController_getLessonsIdTimeline',
    });
  }
}
