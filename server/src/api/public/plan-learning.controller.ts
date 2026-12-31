import { Sponsored } from '../../common/sponsored';
import { Assessments } from '../../domain/courses/assessments';
import { CheckInWallQueryDto, TeamRankingQueryDto } from '../../domain/courses/checkins.dto';
import { PlanVersionDto } from '../../domain/ecosystem/shared.dto';
import { LearningOrders } from '../../domain/courses/learning-orders';
import { LearningCommerce } from '../../domain/courses/learning-commerce';
import {
  LearnPackageQueryDto,
  LearnPackagePublicDto,
} from '../../domain/courses/learning-commerce.dto';
import { Payments } from '../../domain/payments/payments';
import { learningPayInput, learningPaymentView } from '../../domain/courses/learning-payment';
import { Env } from '../../config/env';
import { Camps } from '../../domain/courses/camps';
import {
  CampQueryDto,
  ChallengeQueryDto,
  CampEnrollmentPatchDto,
} from '../../domain/courses/camps.dto';
import { Patch } from '@nestjs/common';
import { HomeworkPatchDto, HomeworkGradeInputDto } from '../../domain/ecosystem/learning.dto';
import { HomeworkService } from '../../domain/courses/homework';
import {
  HomeworkQueryDto,
  HomeworkAudienceDto,
  HomeworkAudienceQueryDto,
  HomeworkLessonQueryDto,
  HomeworkLessonOptionsDto,
  HomeworkConfirmOfflineInputDto,
  HomeworkReturnInputDto,
  HomeworkComparisonDto,
  HomeworkRecheckInputDto,
  HomeworkFollowUpInputDto,
  HomeworkSubmissionQueryDto,
  HomeworkReviewInputDto,
  HomeworkReviewDto,
  HomeworkMediaDto,
} from '../../domain/courses/homework.dto';
import { PaginationDto } from '../../common/pagination';
import { TeamAttendanceRankDto } from '../../domain/courses/checkins.dto';
import { PlanDecisionDto } from '../../domain/ecosystem/shared.dto';
import { CheckIns } from '../../domain/courses/checkins';
import {
  CheckInQueryDto,
  MyCheckInQueryDto,
  TeamAttendanceDto,
} from '../../domain/courses/checkins.dto';
import { Curriculum } from '../../domain/courses/curriculum';
import { LearnCourseStageDto } from '../../domain/courses/curriculum.dto';
import { Settings } from '../../domain/site/settings';
import { HttpRequest } from '../../common/http';
import { Idempotency } from '../../common/redis-tools';
import { planWrite } from '../../common/plan-mutation';
import { auditActor, TransactionalAudit } from '../../common/audit';
import {
  StageUnlockInputDto,
  SkillNodeDto,
  SkillProgressDto,
} from '../../domain/ecosystem/learning.dto';
import { PlanOkDto } from '../../domain/ecosystem/shared.dto';
import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, HttpCode, Param, Req, Header } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam } from '@nestjs/swagger';
import { Public, ClassroomTraffic } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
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
  constructor(
    private readonly assessments: Assessments,
    private readonly commerce: LearningCommerce,
    private readonly learningOrders: LearningOrders,
    private readonly payments: Payments,
    private readonly env: Env,
    private readonly camps: Camps,
    private readonly homework: HomeworkService,
    private readonly checkins: CheckIns,
    private readonly curriculum: Curriculum,
    private readonly idem: Idempotency,
    private readonly settings: Settings,
  ) {}
  @Post('assessments')
  @PlanMutation()
  @TransactionalAudit()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postAssessments',
    summary: 'Save client-reported practice results',
  })
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @ApiDataResponse(AssessmentDto)
  async postAssessments(@Req() req: HttpRequest, @Body() input: AssessmentInputDto) {
    await this.assessments.authorize(req.principal!, input);
    return planWrite(this.idem, req, () =>
      this.assessments.create(req.principal!, input, auditActor(req)),
    );
  }

  @Get('camps')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getCamps',
    summary: 'GET /api/v1/camps',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiDataResponse(CampDto, { page: true })
  getCamps(@Req() req: HttpRequest, @Query() query: CampQueryDto) {
    return this.camps.list(req.principal, query);
  }

  @Get('check-in-walls')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getCheckInWalls',
    summary: 'GET /api/v1/check-in-walls',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(CheckInWallDto)
  getCheckInWalls(@Req() req: HttpRequest, @Query() query: CheckInWallQueryDto) {
    return this.checkins.wall(req.principal!, query);
  }

  @Post('check-ins')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postCheckIns',
    summary: 'POST /api/v1/check-ins',
  })
  @ApiExtension('x-implementation', 'implemented')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(CheckInDto)
  postCheckIns(@Req() req: HttpRequest, @Body() input: CheckInInputDto) {
    return planWrite(this.idem, req, () =>
      this.checkins.create(req.principal!, input, auditActor(req)),
    );
  }

  @Post('group-activations')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postGroupActivations',
    summary: 'POST /api/v1/group-activations',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(GroupActivationDto)
  async postGroupActivations(@Req() req: HttpRequest, @Body() input: GroupActivationInputDto) {
    return planWrite(this.idem, req, async () =>
      this.commerce.saveGroup(req.principal!, input, auditActor(req), req.get('user-agent') ?? ''),
    );
  }

  @Post('homework')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postHomework',
    summary: 'POST /api/v1/homework',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(HomeworkDto)
  postHomework(@Req() req: HttpRequest, @Body() input: HomeworkInputDto) {
    return planWrite(this.idem, req, () =>
      this.homework.create(req.principal!, input, auditActor(req)),
    );
  }

  @Post('learn-orders')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postLearnOrders',
    summary: 'POST /api/v1/learn-orders',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(LearnOrderDto)
  async postLearnOrders(@Req() req: HttpRequest, @Body() input: LearnOrderInputDto) {
    const result = await planWrite(this.idem, req, async () =>
      this.learningOrders.create(
        req.principal!,
        input,
        req.get('user-agent') ?? '',
        auditActor(req),
      ),
    );
    return this.learningOrders.get(req.principal!, result.id, req.get('user-agent') ?? '');
  }

  @Post('leave-requests')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postLeaveRequests',
    summary: 'POST /api/v1/leave-requests',
  })
  @ApiExtension('x-implementation', 'implemented')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(LeaveRequestDto)
  postLeaveRequests(@Req() req: HttpRequest, @Body() input: LeaveRequestInputDto) {
    return planWrite(this.idem, req, () =>
      this.checkins.leave(req.principal!, input, auditActor(req)),
    );
  }

  @Post('redeem')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postRedeem',
    summary: 'POST /api/v1/redeem',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(RedeemResultDto)
  async postRedeem(@Req() req: HttpRequest, @Body() input: RedeemInputDto) {
    return planWrite(this.idem, req, async () =>
      this.commerce.redeem(req.principal!, input.code, auditActor(req)),
    );
  }

  @Get('me/entitlements')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getMeEntitlements',
    summary: 'GET /api/v1/me/entitlements',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(EntitlementDto, { array: true })
  async getMeEntitlements(@Req() req: HttpRequest) {
    return this.commerce.entitlements(req.principal!);
  }

  @Get('me/stamps')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getMeStamps',
    summary: 'GET /api/v1/me/stamps',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(StampDto, { array: true })
  async getMeStamps(@Req() req: HttpRequest) {
    return this.checkins.stamps(req.principal!, await this.settings.language(req));
  }

  @Sponsored('CHALLENGE')
  @Get('challenges/:id')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getChallengesId',
    summary: 'GET /api/v1/challenges/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ChallengeDto)
  getChallengesId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.camps.challenge(req.principal, id);
  }

  @Get('homework-submissions/:id')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getHomeworkSubmissionsId',
    summary: 'GET /api/v1/homework-submissions/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(HomeworkSubmissionDto)
  async getHomeworkSubmissionsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.homework.getSubmission(req.principal!, id);
  }

  @Get('homework/:id')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getHomeworkId',
    summary: 'GET /api/v1/homework/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(HomeworkDto)
  async getHomeworkId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.homework.get(req.principal!, id, await this.settings.language(req));
  }

  @Get('learn-orders/:id')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getLearnOrdersId',
    summary: 'GET /api/v1/learn-orders/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LearnOrderDto)
  async getLearnOrdersId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.learningOrders.get(req.principal!, id, req.get('user-agent') ?? '');
  }

  @Get('lessons/:id')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getLessonsId',
    summary: 'GET /api/v1/lessons/{id}',
    description: '课程按当前开关、开通和阶段权限读取。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LearnLessonDto)
  @Public()
  @Header('Cache-Control', 'no-store')
  async getLessonsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.curriculum.publicLesson(
      id,
      req.principal?.typ === 'user' ? req.principal.id : undefined,
      await this.settings.language(req),
      false,
    );
  }

  @Post('camps/:id/enroll')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postCampsIdEnroll',
    summary: 'POST /api/v1/camps/{id}/enroll',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(CampEnrollmentDto)
  postCampsIdEnroll(@Req() req: HttpRequest, @Param('id') id: string) {
    return planWrite(this.idem, req, () => this.camps.enroll(req.principal!, id, auditActor(req)));
  }

  @Post('homework/:id/request-offline')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postHomeworkRequestOffline',
    summary: 'POST /api/v1/homework/{id}/request-offline',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  postHomeworkRequestOffline(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.homework.requestOffline(req.principal!, id, input, auditActor(req)),
    );
  }

  @Post('manage/homework/:id/confirm-offline')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postHomeworkConfirmOffline',
    summary: 'POST /api/v1/manage/homework/{id}/confirm-offline',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  postHomeworkConfirmOffline(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: HomeworkConfirmOfflineInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.homework.confirmOffline(req.principal!, id, input, auditActor(req)),
    );
  }

  @Post('homework/:id/submissions')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postHomeworkIdSubmissions',
    summary: 'POST /api/v1/homework/{id}/submissions',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(HomeworkSubmissionDto)
  postHomeworkIdSubmissions(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: HomeworkSubmissionInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.homework.submit(req.principal!, id, input, auditActor(req)),
    );
  }

  @Post('learn-orders/:id/pay')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postLearnOrdersIdPay',
    summary: 'POST /api/v1/learn-orders/{id}/pay',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(PlanPaymentDto)
  async postLearnOrdersIdPay(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanPayInputDto,
  ) {
    if (
      (await this.learningOrders.get(req.principal!, id, req.get('user-agent') ?? '')).priceHidden
    )
      throw new BizException('POLICY_DENIED', 403, { key: 'pay.iosWechatHidePrice' });
    return planWrite(this.idem, req, async () =>
      learningPaymentView(
        await this.payments.pay('LEARN_ORDER', id, learningPayInput(input, this.env), req),
      ),
    );
  }

  @Get('lessons/:id/timeline')
  @ClassroomTraffic()
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getLessonsIdTimeline',
    summary: 'GET /api/v1/lessons/{id}/timeline',
    description: '课程按当前开关、开通和阶段权限读取。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(LessonTimelineDto)
  @Public()
  @Header('Cache-Control', 'no-store')
  async getLessonsIdTimeline(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.curriculum.publicLesson(
      id,
      req.principal?.typ === 'user' ? req.principal.id : undefined,
      await this.settings.language(req),
      true,
    );
  }

  @Get('courses/:id/stages')
  @Public()
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(LearnCourseStageDto, { array: true })
  stages(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.curriculum.publicStages(
      id,
      req.principal?.typ === 'user' ? req.principal.id : undefined,
    );
  }

  @Get('skill-nodes')
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SkillNodeDto, { array: true })
  skills(@Req() req: HttpRequest) {
    return this.curriculum.publicSkills(req.principal!);
  }

  @Get('me/skills')
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(SkillProgressDto, { array: true })
  skillProgress(@Req() req: HttpRequest) {
    return this.curriculum.publicSkills(req.principal!, true);
  }

  @Post('course-stages/:id/unlock')
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @ApiDataResponse(PlanOkDto)
  unlock(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: StageUnlockInputDto) {
    return planWrite(this.idem, req, () =>
      this.curriculum.unlock(req.principal!, id, input, auditActor(req)),
    );
  }

  @Get('me/check-ins')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getMeCheckIns',
    summary: 'GET /api/v1/me/check-ins',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(CheckInDto, { page: true })
  getMeCheckIns(@Req() req: HttpRequest, @Query() query: MyCheckInQueryDto) {
    return this.checkins.mine(req.principal!, query);
  }

  @Get('me/leave-requests')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getMeLeaveRequests',
    summary: 'GET /api/v1/me/leave-requests',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(LeaveRequestDto, { page: true })
  async getMeLeaveRequests(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.checkins.leaves(
      req.principal!,
      query,
      undefined,
      await this.settings.language(req),
    );
  }

  @Get('teams/:id/attendance')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getTeamsIdAttendance',
    summary: 'GET /api/v1/teams/{id}/attendance',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', required: true })
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(TeamAttendanceDto)
  getTeamsIdAttendance(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() query: CheckInQueryDto,
  ) {
    return this.checkins.attendance(req.principal!, id, query);
  }

  @Post('leave-requests/:id/review')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postLeaveRequestsIdReview',
    summary: 'POST /api/v1/leave-requests/{id}/review',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiParam({ name: 'id', required: true })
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

  @Get('learning/team-rankings')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getTeamRankings',
    summary: '乐团周出勤榜（仅集体数据）',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(TeamAttendanceRankDto, { page: true })
  async getTeamRankings(@Req() req: HttpRequest, @Query() query: TeamRankingQueryDto) {
    return this.checkins.teamRanking(query, await this.settings.language(req));
  }

  @Get('me/homework')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getMeHomework',
    summary: 'GET /api/v1/me/homework',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(HomeworkDto, { page: true })
  async getMeHomework(@Req() req: HttpRequest, @Query() query: HomeworkQueryDto) {
    return this.homework.list(req.principal!, query, false, await this.settings.language(req));
  }

  @Get('manage/homework')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getManageHomework',
    summary: 'GET /api/v1/manage/homework',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(HomeworkDto, { page: true })
  async getManageHomework(@Req() req: HttpRequest, @Query() query: HomeworkQueryDto) {
    return this.homework.list(req.principal!, query, true, await this.settings.language(req));
  }

  @Get('manage/homework-audience')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getHomeworkAudience',
    summary: 'GET /api/v1/manage/homework-audience',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(HomeworkAudienceDto)
  getHomeworkAudience(@Req() req: HttpRequest, @Query() query: HomeworkAudienceQueryDto) {
    return this.homework.audience(req.principal!, query);
  }

  @Get('manage/homework/lesson-options')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getHomeworkLessonOptions',
    summary: 'GET /api/v1/manage/homework/lesson-options',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(HomeworkLessonOptionsDto)
  getHomeworkLessonOptions(@Req() req: HttpRequest, @Query() query: HomeworkLessonQueryDto) {
    return this.homework.lessonOptions(req.principal!, query);
  }

  @Get('manage/homework-submissions')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getManageHomeworkSubmissions',
    summary: 'GET /api/v1/manage/homework-submissions',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(HomeworkSubmissionDto, { page: true })
  getManageHomeworkSubmissions(
    @Req() req: HttpRequest,
    @Query() query: HomeworkSubmissionQueryDto,
  ) {
    return this.homework.submissions(req.principal!, query);
  }

  @Patch('homework/:id')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_patchHomeworkId',
    summary: 'PATCH /api/v1/homework/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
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

  @Post('homework-submissions/:id/grade')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postHomeworkSubmissionsIdGrade',
    summary: 'POST /api/v1/homework-submissions/{id}/grade',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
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
    operationId: 'PlanLearningPublicController_postHomeworkSubmissionsIdReturn',
    summary: 'POST /api/v1/homework-submissions/{id}/return',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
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

  @Get('homework-submissions/:id/comparison')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getHomeworkComparison',
    summary: 'GET /api/v1/homework-submissions/{id}/comparison',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(HomeworkComparisonDto)
  getHomeworkComparison(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.homework.comparison(req.principal!, id);
  }

  @Post('homework-submissions/:id/recheck')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postHomeworkRecheck',
    summary: 'POST /api/v1/homework-submissions/{id}/recheck',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(HomeworkSubmissionDto)
  postHomeworkRecheck(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: HomeworkRecheckInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.homework.recheck(req.principal!, id, input, auditActor(req)),
    );
  }

  @Post('homework-submissions/:id/resolve-follow-up')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postHomeworkResolveFollowUp',
    summary: 'POST /api/v1/homework-submissions/{id}/resolve-follow-up',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(HomeworkSubmissionDto)
  postHomeworkResolveFollowUp(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: HomeworkFollowUpInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.homework.resolveFollowUp(req.principal!, id, input, auditActor(req)),
    );
  }

  @Get('homework-submissions/:id/comments')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getHomeworkComments',
    summary: 'GET /api/v1/homework-submissions/{id}/comments',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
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
    operationId: 'PlanLearningPublicController_postHomeworkComments',
    summary: 'POST /api/v1/homework-submissions/{id}/comments',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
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
    operationId: 'PlanLearningPublicController_getHomeworkMedia',
    summary: 'GET /api/v1/homework-submissions/{id}/media',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(HomeworkMediaDto)
  getHomeworkMedia(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.homework.media(req.principal!, id);
  }
  @Get('camps/:id')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getCampsId',
    summary: 'GET /api/v1/camps/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CampDto)
  getCampsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.camps.get(req.principal, id);
  }
  @Get('me/camps')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getMeCamps',
    summary: 'GET /api/v1/me/camps',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(CampEnrollmentDto, { page: true })
  getMeCamps(@Req() req: HttpRequest, @Query() query: PaginationDto) {
    return this.camps.enrollments(req.principal!, query);
  }
  @Sponsored('CHALLENGE')
  @Get('challenges')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getChallenges',
    summary: 'GET /api/v1/challenges',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiDataResponse(ChallengeDto, { page: true })
  getChallenges(@Req() req: HttpRequest, @Query() query: ChallengeQueryDto) {
    return this.camps.challenges(req.principal, query);
  }
  @Get('camps/:id/enrollments')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getCampsIdEnrollments',
    summary: 'GET /api/v1/camps/{id}/enrollments',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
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
    operationId: 'PlanLearningPublicController_patchCampEnrollmentsId',
    summary: 'PATCH /api/v1/camp-enrollments/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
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
  @Get('learn-packages')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getLearnPackages',
    summary: 'GET /api/v1/learn-packages',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiDataResponse(LearnPackagePublicDto, { page: true })
  async getLearnPackages(@Req() req: HttpRequest, @Query() query: LearnPackageQueryDto) {
    return this.commerce.packages(req.principal, query, req.get('user-agent') ?? '');
  }
  @Get('me/learn-orders')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getMeLearnOrders',
    summary: 'GET /api/v1/me/learn-orders',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(LearnOrderDto, { page: true })
  async getMeLearnOrders(@Req() req: HttpRequest, @Query() query: PaginationDto) {
    return this.learningOrders.list(req.principal!, query, req.get('user-agent') ?? '');
  }
  @Get('learn-orders/:id/payment-status')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getLearnOrdersIdPaymentStatus',
    summary: 'GET /api/v1/learn-orders/{id}/payment-status',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanPaymentDto, { nullable: true })
  async getLearnOrdersIdPaymentStatus(@Req() req: HttpRequest, @Param('id') id: string) {
    if (
      (await this.learningOrders.get(req.principal!, id, req.get('user-agent') ?? '')).priceHidden
    )
      throw new BizException('POLICY_DENIED', 403, { key: 'pay.iosWechatHidePrice' });
    return learningPaymentView(await this.payments.status('LEARN_ORDER', id, req.principal!.id));
  }
  @Post('learn-orders/:id/payment/close')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postLearnOrdersIdPaymentClose',
    summary: 'POST /api/v1/learn-orders/{id}/payment/close',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiDataResponse(PlanOkDto)
  async postLearnOrdersIdPaymentClose(@Req() req: HttpRequest, @Param('id') id: string) {
    await this.learningOrders.get(req.principal!, id, req.get('user-agent') ?? '');
    return planWrite(this.idem, req, async () => {
      await this.payments.close('LEARN_ORDER', id, req.principal!.id);
      return { ok: true };
    });
  }
  @Get('group-activations/:id')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_getGroupActivationsId',
    summary: 'GET /api/v1/group-activations/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(GroupActivationDto)
  async getGroupActivationsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.commerce.group(req.principal!, id);
  }
  @Post('learn-orders/:id/cancel')
  @ApiOperation({
    operationId: 'PlanLearningPublicController_postLearnOrdersIdCancel',
    summary: 'POST /api/v1/learn-orders/{id}/cancel',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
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
    await planWrite(this.idem, req, async () =>
      this.learningOrders.cancel(
        req.principal!,
        id,
        input.version,
        auditActor(req),
        req.get('user-agent') ?? '',
      ),
    );
    return this.learningOrders.get(req.principal!, id, req.get('user-agent') ?? '');
  }
}
