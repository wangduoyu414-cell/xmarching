import { CheckInWallQueryDto } from '../../domain/courses/checkins.dto';
import { Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiXlsxResponse, sendWorkbook } from '../../common/exports';
import { LearningOrders } from '../../domain/courses/learning-orders';
import { LearningCommerce } from '../../domain/courses/learning-commerce';
import {
  LearnPackageQueryDto,
  LearningAdminQueryDto,
  LearnOfflineRefundDto,
} from '../../domain/courses/learning-commerce.dto';
import { Payments } from '../../domain/payments/payments';
import {
  PaymentViewDto,
  AdminPaymentRecordDto,
  OnlineRefundDto,
} from '../../domain/payments/payment.dto';
import { ScopeAssigneeDto } from '../../domain/ecosystem/identity.dto';
import { CampEnrollmentDto } from '../../domain/ecosystem/learning.dto';
import { Camps } from '../../domain/courses/camps';
import {
  CampQueryDto,
  ChallengeQueryDto,
  CampEnrollmentPatchDto,
  CampHeadQueryDto,
} from '../../domain/courses/camps.dto';
import { HomeworkService } from '../../domain/courses/homework';
import {
  HomeworkQueryDto,
  HomeworkAudienceDto,
  HomeworkAudienceQueryDto,
  HomeworkReturnInputDto,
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
import { ApiTags, ApiOperation, ApiExtension, ApiParam } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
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
    private readonly commerce: LearningCommerce,
    private readonly learningOrders: LearningOrders,
    private readonly payments: Payments,
    private readonly camps: Camps,
    private readonly homework: HomeworkService,
    private readonly checkins: CheckIns,
    private readonly curriculum: Curriculum,
    private readonly idem: Idempotency,
  ) {}
  @Get('camps')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getCamps',
    summary: 'GET /api/admin/v1/camps',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(CampDto, { page: true })
  getCamps(@Req() req: HttpRequest, @Query() query: CampQueryDto) {
    return this.camps.list(req.principal, query);
  }

  @Post('camps')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postCamps',
    summary: 'POST /api/admin/v1/camps',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(CampDto)
  postCamps(@Req() req: HttpRequest, @Body() input: CampInputDto) {
    return planWrite(this.idem, req, () => this.camps.save(req.principal!, input, auditActor(req)));
  }

  @Get('challenges')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getChallenges',
    summary: 'GET /api/admin/v1/challenges',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(ChallengeDto, { page: true })
  getChallenges(@Req() req: HttpRequest, @Query() query: ChallengeQueryDto) {
    return this.camps.challenges(req.principal, query);
  }

  @Post('challenges')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postChallenges',
    summary: 'POST /api/admin/v1/challenges',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(ChallengeDto)
  postChallenges(@Req() req: HttpRequest, @Body() input: ChallengeInputDto) {
    return planWrite(this.idem, req, () =>
      this.camps.saveChallenge(req.principal!, input, auditActor(req)),
    );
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
    summary: 'GET /api/admin/v1/group-activations',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(GroupActivationDto, { page: true })
  async getGroupActivations(@Req() req: HttpRequest, @Query() query: LearningAdminQueryDto) {
    return this.commerce.groups(req.principal!, query);
  }

  @Post('group-activations')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postGroupActivations',
    summary: 'POST /api/admin/v1/group-activations',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(GroupActivationDto)
  async postGroupActivations(@Req() req: HttpRequest, @Body() input: GroupActivationInputDto) {
    return planWrite(this.idem, req, async () =>
      this.commerce.saveGroup(req.principal!, input, auditActor(req)),
    );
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

  @Get('homework-audience')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getHomeworkAudience',
    summary: 'GET /api/admin/v1/homework-audience',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @ApiDataResponse(HomeworkAudienceDto)
  getHomeworkAudience(@Req() req: HttpRequest, @Query() query: HomeworkAudienceQueryDto) {
    return this.homework.audience(req.principal!, query);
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
    summary: 'GET /api/admin/v1/learn-orders',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(LearnOrderDto, { page: true })
  async getLearnOrders(@Req() req: HttpRequest, @Query() query: PaginationDto) {
    return this.learningOrders.list(req.principal!, query);
  }

  @Get('learn-packages')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getLearnPackages',
    summary: 'GET /api/admin/v1/learn-packages',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(LearnPackageDto, { page: true })
  async getLearnPackages(@Req() req: HttpRequest, @Query() query: LearnPackageQueryDto) {
    return this.commerce.packages(req.principal!, query);
  }

  @Post('learn-packages')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postLearnPackages',
    summary: 'POST /api/admin/v1/learn-packages',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(LearnPackageDto)
  async postLearnPackages(@Req() req: HttpRequest, @Body() input: LearnPackageInputDto) {
    return planWrite(this.idem, req, async () =>
      this.commerce.savePackage(req.principal!, input, auditActor(req)),
    );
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
    summary: 'GET /api/admin/v1/redeem-code-batches',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(RedeemCodeBatchDto, { page: true })
  async getRedeemCodeBatches(@Req() req: HttpRequest, @Query() query: LearningAdminQueryDto) {
    return this.commerce.batches(req.principal!, query);
  }

  @Post('redeem-code-batches')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postRedeemCodeBatches',
    summary: 'POST /api/admin/v1/redeem-code-batches',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(RedeemCodeBatchDto)
  async postRedeemCodeBatches(@Req() req: HttpRequest, @Body() input: RedeemCodeBatchInputDto) {
    return planWrite(this.idem, req, async () =>
      this.commerce.saveBatch(req.principal!, input, auditActor(req)),
    );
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
    summary: 'GET /api/admin/v1/camps/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CampDto)
  getCampsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.camps.get(req.principal!, id);
  }

  @Patch('camps/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_patchCampsId',
    summary: 'PATCH /api/admin/v1/camps/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(CampDto)
  patchCampsId(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: CampPatchDto) {
    return planWrite(this.idem, req, () =>
      this.camps.save(req.principal!, input, auditActor(req), id),
    );
  }

  @Get('challenges/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getChallengesId',
    summary: 'GET /api/admin/v1/challenges/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ChallengeDto)
  getChallengesId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.camps.challenge(req.principal, id);
  }

  @Patch('challenges/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_patchChallengesId',
    summary: 'PATCH /api/admin/v1/challenges/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(ChallengeDto)
  patchChallengesId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ChallengePatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.camps.saveChallenge(req.principal!, input, auditActor(req), id),
    );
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
    summary: 'GET /api/admin/v1/group-activations/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(GroupActivationDto)
  async getGroupActivationsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.commerce.group(req.principal!, id);
  }

  @Patch('group-activations/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_patchGroupActivationsId',
    summary: 'PATCH /api/admin/v1/group-activations/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(GroupActivationDto)
  async patchGroupActivationsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: GroupActivationPatchDto,
  ) {
    return planWrite(this.idem, req, async () =>
      this.commerce.saveGroup(req.principal!, input, auditActor(req), '', id),
    );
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
    summary: 'GET /api/admin/v1/learn-orders/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LearnOrderDto)
  async getLearnOrdersId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.learningOrders.get(req.principal!, id);
  }

  @Get('learn-packages/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getLearnPackagesId',
    summary: 'GET /api/admin/v1/learn-packages/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LearnPackageDto)
  async getLearnPackagesId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.commerce.package(req.principal!, id);
  }

  @Patch('learn-packages/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_patchLearnPackagesId',
    summary: 'PATCH /api/admin/v1/learn-packages/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(LearnPackageDto)
  async patchLearnPackagesId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: LearnPackagePatchDto,
  ) {
    return planWrite(this.idem, req, async () =>
      this.commerce.savePackage(req.principal!, input, auditActor(req), id),
    );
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
    summary: 'GET /api/admin/v1/redeem-code-batches/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(RedeemCodeBatchDto)
  async getRedeemCodeBatchesId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.commerce.batch(req.principal!, id);
  }

  @Patch('redeem-code-batches/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_patchRedeemCodeBatchesId',
    summary: 'PATCH /api/admin/v1/redeem-code-batches/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(RedeemCodeBatchDto)
  async patchRedeemCodeBatchesId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: RedeemCodeBatchPatchDto,
  ) {
    return planWrite(this.idem, req, async () =>
      this.commerce.saveBatch(req.principal!, input, auditActor(req), id),
    );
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

  @Post('homework-submissions/:id/return')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postHomeworkSubmissionsIdReturn',
    summary: 'POST /api/admin/v1/homework-submissions/{id}/return',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(HomeworkSubmissionDto)
  postHomeworkSubmissionsIdReturn(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: HomeworkReturnInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.homework.returnSubmission(req.principal!, id, input, auditActor(req)),
    );
  }

  @Post('learn-orders/:id/confirm-offline')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postLearnOrdersIdConfirmOffline',
    summary: 'POST /api/admin/v1/learn-orders/{id}/confirm-offline',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(LearnOrderDto)
  async postLearnOrdersIdConfirmOffline(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ConfirmOfflineInputDto,
  ) {
    return planWrite(this.idem, req, async () =>
      this.learningOrders.offline(req.principal!, id, input, auditActor(req)),
    );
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
    summary: 'GET /api/admin/v1/redeem-code-batches/{id}/codes',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(RedeemCodeDto, { page: true })
  async getRedeemCodeBatchesIdCodes(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() query: PaginationDto,
  ) {
    return this.commerce.codes(req.principal!, id, query, auditActor(req));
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
  getCheckInWalls(@Req() req: HttpRequest, @Query() query: CheckInWallQueryDto) {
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
  @Get('camps/:id/enrollments')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getCampsIdEnrollments',
    summary: 'GET /api/admin/v1/camps/{id}/enrollments',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CampEnrollmentDto, { page: true })
  getCampsIdEnrollments(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() query: PaginationDto,
  ) {
    return this.camps.enrollments(req.principal!, query, id);
  }
  @Patch('camp-enrollments/:id')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_patchCampEnrollmentsId',
    summary: 'PATCH /api/admin/v1/camp-enrollments/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(CampEnrollmentDto)
  patchCampEnrollmentsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: CampEnrollmentPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.camps.changeEnrollment(req.principal!, id, input, auditActor(req)),
    );
  }

  @Get('camp-heads')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getCampHeads',
    summary: '营负责人候选（成年有效用户，仅昵称与 ID）',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiDataResponse(ScopeAssigneeDto, { page: true })
  getCampHeads(@Req() req: HttpRequest, @Query() query: CampHeadQueryDto) {
    return this.camps.heads(req.principal!, query);
  }
  @Post('learn-orders/:id/refund-offline')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postLearnOrdersIdRefundOffline',
    summary: 'POST /api/admin/v1/learn-orders/{id}/refund-offline',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(LearnOrderDto)
  async postLearnOrdersIdRefundOffline(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: LearnOfflineRefundDto,
  ) {
    return planWrite(this.idem, req, async () =>
      this.learningOrders.offlineRefund(req.principal!, id, input, auditActor(req)),
    );
  }
  @Get('learn-orders/:id/payments')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getLearnOrdersIdPayments',
    summary: 'GET /api/admin/v1/learn-orders/{id}/payments',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(AdminPaymentRecordDto, { array: true })
  async getLearnOrdersIdPayments(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.payments.history('LEARN_ORDER', id);
  }
  @Post('learn-orders/:id/payment/refund')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postLearnOrdersIdPaymentRefund',
    summary: 'POST /api/admin/v1/learn-orders/{id}/payment/refund',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(PaymentViewDto)
  async postLearnOrdersIdPaymentRefund(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: OnlineRefundDto,
  ) {
    return planWrite(this.idem, req, async () =>
      this.payments.refund('LEARN_ORDER', id, input, auditActor(req)),
    );
  }
  @Post('learn-orders/:id/payments/:paymentId/refresh')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postLearnOrdersIdPaymentsPaymentIdRefresh',
    summary: 'POST /api/admin/v1/learn-orders/{id}/payments/{paymentId}/refresh',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @ApiParam({ name: 'paymentId', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(PaymentViewDto)
  async postLearnOrdersIdPaymentsPaymentIdRefresh(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Param('paymentId') paymentId: string,
  ) {
    return planWrite(this.idem, req, async () =>
      this.payments.refresh('LEARN_ORDER', id, paymentId),
    );
  }
  @Post('learn-orders/:id/cancel')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_postLearnOrdersIdCancel',
    summary: 'POST /api/admin/v1/learn-orders/{id}/cancel',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(LearnOrderDto)
  async postLearnOrdersIdCancel(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, async () =>
      this.learningOrders.cancel(req.principal!, id, input.version, auditActor(req)),
    );
  }
  @Get('redeem-code-batches/:id/codes/export')
  @ApiOperation({
    operationId: 'PlanLearningAdminController_getRedeemCodeBatchesIdCodesExport',
    summary: '导出本批次兑换码（含未使用的凭证）',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_learning:write')
  @ApiParam({ name: 'id', type: String })
  @ApiXlsxResponse()
  async getRedeemCodeBatchesIdCodesExport(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    sendWorkbook(
      res,
      'redeem-codes',
      await this.commerce.exportCodes(req.principal!, id, auditActor(req)),
    );
  }
}
