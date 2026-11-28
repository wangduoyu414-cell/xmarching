import { HomeworkService } from '../../domain/courses/homework';
import {
  HomeworkQueryDto,
  HomeworkSubmissionQueryDto,
  HomeworkReviewInputDto,
  HomeworkReviewDto,
  HomeworkMediaDto,
} from '../../domain/courses/homework.dto';
import { PaginationDto } from '../../common/pagination';
import { CheckInWallDto } from '../../domain/ecosystem/learning.dto';
import { Header } from '@nestjs/common';
import { CheckIns } from '../../domain/courses/checkins';
import { CheckInQueryDto, TeamAttendanceDto } from '../../domain/courses/checkins.dto';
import { Curriculum } from '../../domain/courses/curriculum';
import { LessonLearningDto, LessonLearningInputDto } from '../../domain/courses/curriculum.dto';
import { HttpRequest } from '../../common/http';
import { Idempotency } from '../../common/redis-tools';
import { planWrite } from '../../common/plan-mutation';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { StageUnlockInputDto } from '../../domain/ecosystem/learning.dto';
import { PlanOkDto } from '../../domain/ecosystem/shared.dto';
import { PlanMutation } from '../../common/plan-mutation';
import {
  Controller,
  Body,
  Query,
  Get,
  Post,
  Patch,
  HttpCode,
  Put,
  Param,
  Req,
} from '@nestjs/common';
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
  constructor(
    private readonly homework: HomeworkService,
    private readonly checkins: CheckIns,
    private readonly curriculum: Curriculum,
    private readonly idem: Idempotency,
  ) {}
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
    summary: 'GET /api/admin/v1/course-stages',
    description: '课程框架、阶段与时间轴按版本管理。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(CourseStageDto, { page: true })
  getCourseStages(@Req() req: HttpRequest, @Query() q: PlanListQueryDto) {
    return this.curriculum.list(req.principal!, 'stages', q);
  }

  @Post('course-stages')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postCourseStages',
    summary: 'POST /api/admin/v1/course-stages',
    description: '课程框架、阶段与时间轴按版本管理。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_learning:write')
  @HttpCode(200)
  @ApiDataResponse(CourseStageDto)
  @TransactionalAudit()
  postCourseStages(@Req() req: HttpRequest, @Body() input: CourseStageInputDto) {
    return planWrite(this.idem, req, () =>
      this.curriculum.stage(req.principal!, input, auditActor(req)),
    );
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
    summary: 'GET /api/admin/v1/homework',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(HomeworkDto, { page: true })
  getHomework(@Req() req: HttpRequest, @Query() query: HomeworkQueryDto) {
    return this.homework.list(req.principal!, query, true);
  }

  @Post('homework')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postHomework',
    summary: 'POST /api/admin/v1/homework',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(HomeworkDto)
  postHomework(@Req() req: HttpRequest, @Body() input: HomeworkInputDto) {
    return planWrite(this.idem, req, () =>
      this.homework.create(req.principal!, input, auditActor(req)),
    );
  }

  @Get('homework-submissions')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getHomeworkSubmissions',
    summary: 'GET /api/admin/v1/homework-submissions',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(HomeworkSubmissionDto, { page: true })
  getHomeworkSubmissions(@Req() req: HttpRequest, @Query() query: HomeworkSubmissionQueryDto) {
    return this.homework.submissions(req.principal!, query);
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
    summary: 'GET /api/admin/v1/leave-requests',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_learning:read')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(LeaveRequestDto, { page: true })
  getLeaveRequests(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.checkins.leaves(req.principal!, query);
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
    summary: 'GET /api/admin/v1/skill-nodes',
    description: '课程框架、阶段与时间轴按版本管理。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(SkillNodeDto, { page: true })
  getSkillNodes(@Req() req: HttpRequest, @Query() q: PlanListQueryDto) {
    return this.curriculum.list(req.principal!, 'skills', q);
  }

  @Post('skill-nodes')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postSkillNodes',
    summary: 'POST /api/admin/v1/skill-nodes',
    description: '课程框架、阶段与时间轴按版本管理。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_learning:write')
  @HttpCode(200)
  @ApiDataResponse(SkillNodeDto)
  @TransactionalAudit()
  postSkillNodes(@Req() req: HttpRequest, @Body() input: SkillNodeInputDto) {
    return planWrite(this.idem, req, () =>
      this.curriculum.skill(req.principal!, input, auditActor(req)),
    );
  }

  @Get('stamp-definitions')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getStampDefinitions',
    summary: 'GET /api/admin/v1/stamp-definitions',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_learning:read')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(StampDefinitionDto, { page: true })
  getStampDefinitions(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.checkins.definitions(req.principal!, query);
  }

  @Post('stamp-definitions')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postStampDefinitions',
    summary: 'POST /api/admin/v1/stamp-definitions',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_learning:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(StampDefinitionDto)
  postStampDefinitions(@Req() req: HttpRequest, @Body() input: StampDefinitionInputDto) {
    return planWrite(this.idem, req, () =>
      this.checkins.saveDefinition(req.principal!, input, auditActor(req)),
    );
  }

  @Get('timelines')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getTimelines',
    summary: 'GET /api/admin/v1/timelines',
    description: '课程框架、阶段与时间轴按版本管理。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(LessonTimelineDto, { page: true })
  getTimelines(@Req() req: HttpRequest, @Query() q: PlanListQueryDto) {
    return this.curriculum.list(req.principal!, 'timelines', q);
  }

  @Post('timelines')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postTimelines',
    summary: 'POST /api/admin/v1/timelines',
    description: '课程框架、阶段与时间轴按版本管理。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_learning:write')
  @HttpCode(200)
  @ApiDataResponse(LessonTimelineDto)
  @TransactionalAudit()
  postTimelines(@Req() req: HttpRequest, @Body() input: LessonTimelineInputDto) {
    return planWrite(this.idem, req, () =>
      this.curriculum.timeline(req.principal!, input, auditActor(req)),
    );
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
    summary: 'GET /api/admin/v1/course-stages/{id}',
    description: '课程框架、阶段与时间轴按版本管理。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CourseStageDto)
  getCourseStagesId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.curriculum.detail(req.principal!, 'stages', id);
  }

  @Patch('course-stages/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_patchCourseStagesId',
    summary: 'PATCH /api/admin/v1/course-stages/{id}',
    description: '课程框架、阶段与时间轴按版本管理。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CourseStageDto)
  @TransactionalAudit()
  patchCourseStagesId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: CourseStagePatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.curriculum.stage(req.principal!, input, auditActor(req), id),
    );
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
    summary: 'GET /api/admin/v1/homework-submissions/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(HomeworkSubmissionDto)
  getHomeworkSubmissionsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.homework.getSubmission(req.principal!, id);
  }

  @Get('homework/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getHomeworkId',
    summary: 'GET /api/admin/v1/homework/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(HomeworkDto)
  getHomeworkId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.homework.get(req.principal!, id);
  }

  @Patch('homework/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_patchHomeworkId',
    summary: 'PATCH /api/admin/v1/homework/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(HomeworkDto)
  patchHomeworkId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: HomeworkPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.homework.update(req.principal!, id, input, auditActor(req)),
    );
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
    summary: 'GET /api/admin/v1/leave-requests/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', required: true })
  @RequirePermissions('ecosystem_learning:read')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(LeaveRequestDto)
  getLeaveRequestsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() query: PlanListQueryDto,
  ) {
    return this.checkins.leaves(req.principal!, query, id);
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
    summary: 'GET /api/admin/v1/skill-nodes/{id}',
    description: '课程框架、阶段与时间轴按版本管理。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SkillNodeDto)
  getSkillNodesId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.curriculum.detail(req.principal!, 'skills', id);
  }

  @Patch('skill-nodes/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_patchSkillNodesId',
    summary: 'PATCH /api/admin/v1/skill-nodes/{id}',
    description: '课程框架、阶段与时间轴按版本管理。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SkillNodeDto)
  @TransactionalAudit()
  patchSkillNodesId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: SkillNodePatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.curriculum.skill(req.principal!, input, auditActor(req), id),
    );
  }

  @Get('stamp-definitions/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getStampDefinitionsId',
    summary: 'GET /api/admin/v1/stamp-definitions/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', required: true })
  @RequirePermissions('ecosystem_learning:read')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(StampDefinitionDto)
  getStampDefinitionsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() query: PlanListQueryDto,
  ) {
    return this.checkins.definitions(req.principal!, query, id);
  }

  @Patch('stamp-definitions/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_patchStampDefinitionsId',
    summary: 'PATCH /api/admin/v1/stamp-definitions/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', required: true })
  @RequirePermissions('ecosystem_learning:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(StampDefinitionDto)
  patchStampDefinitionsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: StampDefinitionPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.checkins.saveDefinition(req.principal!, input, auditActor(req), id),
    );
  }

  @Get('timelines/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getTimelinesId',
    summary: 'GET /api/admin/v1/timelines/{id}',
    description: '课程框架、阶段与时间轴按版本管理。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LessonTimelineDto)
  getTimelinesId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.curriculum.detail(req.principal!, 'timelines', id);
  }

  @Patch('timelines/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLearningAdminController_patchTimelinesId',
    summary: 'PATCH /api/admin/v1/timelines/{id}',
    description: '课程框架、阶段与时间轴按版本管理。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LessonTimelineDto)
  @TransactionalAudit()
  patchTimelinesId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: LessonTimelinePatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.curriculum.timeline(req.principal!, input, auditActor(req), id),
    );
  }

  @Post('homework-submissions/:id/grade')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postHomeworkSubmissionsIdGrade',
    summary: 'POST /api/admin/v1/homework-submissions/{id}/grade',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(HomeworkSubmissionDto)
  postHomeworkSubmissionsIdGrade(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: HomeworkGradeInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.homework.grade(req.principal!, id, input, auditActor(req)),
    );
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
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postLeaveRequestsIdReview',
    summary: 'POST /api/admin/v1/leave-requests/{id}/review',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', required: true })
  @RequirePermissions('ecosystem_learning:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(LeaveRequestDto)
  postLeaveRequestsIdReview(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanDecisionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.checkins.review(req.principal!, id, input, auditActor(req)),
    );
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
    summary: 'POST /api/admin/v1/timelines/{id}/publish',
    description: '审核当前版本后发布。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_learning:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LessonTimelineDto)
  @TransactionalAudit()
  postTimelinesIdPublish(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.curriculum.publishTimeline(req.principal!, id, input.version, auditActor(req)),
    );
  }

  @Get('lessons/:id/learn-config')
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(LessonLearningDto)
  lessonConfig(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.curriculum.lessonConfig(req.principal!, id);
  }

  @Put('lessons/:id/learn-config')
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_learning:write')
  @PlanMutation()
  @TransactionalAudit()
  @ApiDataResponse(LessonLearningDto)
  configureLesson(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: LessonLearningInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.curriculum.configureLesson(req.principal!, id, input, auditActor(req)),
    );
  }

  @Post('course-stages/:id/unlock')
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_learning:write')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @ApiDataResponse(PlanOkDto)
  unlock(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: StageUnlockInputDto) {
    return planWrite(this.idem, req, () =>
      this.curriculum.unlock(req.principal!, id, input, auditActor(req)),
    );
  }

  @Get('teams/:id/attendance')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getTeamsIdAttendance',
    summary: 'GET /api/admin/v1/teams/{id}/attendance',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', required: true })
  @RequirePermissions('ecosystem_learning:read')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(TeamAttendanceDto)
  getTeamsIdAttendance(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() query: CheckInQueryDto,
  ) {
    return this.checkins.attendance(req.principal!, id, query);
  }

  @Get('check-in-walls')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getCheckInWalls',
    summary: 'GET /api/admin/v1/check-in-walls',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_learning:read')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(CheckInWallDto)
  getCheckInWalls(@Req() req: HttpRequest, @Query() query: CheckInQueryDto) {
    return this.checkins.wall(req.principal!, query);
  }

  @Get('homework-submissions/:id/comments')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getHomeworkComments',
    summary: 'GET /api/admin/v1/homework-submissions/{id}/comments',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(HomeworkReviewDto, { page: true })
  getHomeworkComments(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() query: PaginationDto,
  ) {
    return this.homework.reviews(req.principal!, id, query);
  }

  @Post('homework-submissions/:id/comments')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postHomeworkComments',
    summary: 'POST /api/admin/v1/homework-submissions/{id}/comments',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(HomeworkReviewDto)
  postHomeworkComments(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: HomeworkReviewInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.homework.review(req.principal!, id, input, auditActor(req)),
    );
  }

  @Get('homework-submissions/:id/media')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getHomeworkMedia',
    summary: 'GET /api/admin/v1/homework-submissions/{id}/media',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(HomeworkMediaDto)
  getHomeworkMedia(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.homework.media(req.principal!, id);
  }
}
