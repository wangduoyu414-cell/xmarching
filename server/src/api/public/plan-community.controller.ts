import { Sponsored } from '../../common/sponsored';
import { CommercialFeed } from '../../domain/ecosystem/commercial-feed';
import { CommercialFeedbackDto } from '../../domain/ecosystem/community-feed.dto';
import { Response } from 'express';
import { CommunityContentFeed } from '../../domain/ecosystem/community-feed';
import { ContentFeedDto, ContentFeedQueryDto } from '../../domain/ecosystem/community-feed.dto';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiExtension, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { ApiDataResponse } from '../../common/openapi';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Idempotency } from '../../common/redis-tools';
import { Public } from '../../common/security';
import { Clinics } from '../../domain/ecosystem/clinics';
import { Community } from '../../domain/ecosystem/community';
import { CommunityInteractions } from '../../domain/ecosystem/community-interactions';
import { CommunityOverview } from '../../domain/ecosystem/community-overview';
import {
  CommunityOverviewDto,
  CommunityOverviewQueryDto,
} from '../../domain/ecosystem/community-overview.dto';
import { CommunityProgress } from '../../domain/ecosystem/community-progress';
import {
  ClinicSessionDto,
  ClinicQueryDto,
  ClinicDraftDto,
  ClinicPublishDto,
  ClinicPlaybackDto,
  CommunityCommentQueryDto,
  ClinicSubmissionDto,
  ClinicSubmissionInputDto,
  CommunityAnswerInputDto,
  CommunityCommentDto,
  CommunityCommentInputDto,
  CommunityCommentPatchDto,
  CommunityFeedDto,
  CommunityPostDetailDto,
  CommunityPostDto,
  CommunityPostInputDto,
  CommunityPostPatchDto,
  CommunityQueryDto,
  ContributionDto,
  LearningCreditDto,
  ReactionDto,
  ReactionInputDto,
  SpaceDto,
  TrustLevelDto,
} from '../../domain/ecosystem/community.dto';
import { PlanListQueryDto, PlanOkDto, PlanVersionDto } from '../../domain/ecosystem/shared.dto';
import { Settings } from '../../domain/site/settings';
@ApiTags('Plan · community · public')
@Controller('/api/v1')
export class PlanCommunityPublicController {
  constructor(
    private readonly community: Community,
    private readonly clinics: Clinics,
    private readonly interactions: CommunityInteractions,
    private readonly progress: CommunityProgress,
    private readonly idem: Idempotency,
    private readonly overview: CommunityOverview,
    private readonly contentFeed: CommunityContentFeed,
    private readonly commercial: CommercialFeed,
    private readonly settings: Settings,
  ) {}
  @Get('community/feed')
  @Public()
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getContentFeed',
    summary: 'GET /community/feed',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ContentFeedDto)
  async getContentFeed(
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: Response,
    @Query() query: ContentFeedQueryDto,
  ) {
    query.lang = await this.settings.language(req);
    const data = await this.contentFeed.read(req.principal, query);
    res.setHeader('Vary', 'Cookie, Authorization, Accept-Language');
    res.setHeader('Cache-Control', req.principal ? 'private, no-store' : 'public, max-age=15');
    return data;
  }
  @Post('community/commercial/:id/feedback')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanCommunityPublicController_commercialFeedback' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanOkDto)
  commercialFeedback(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: CommercialFeedbackDto,
  ) {
    return this.commercial.feedback(req.principal!, id, input);
  }
  @Get('community/overview')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getOverview',
    summary: 'GET /community/overview',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityOverviewDto)
  getOverview(@Req() req: HttpRequest, @Query() _query: CommunityOverviewQueryDto) {
    return this.settings.language(req).then((lang) => this.overview.read(lang));
  }
  @Get('spaces')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanCommunityPublicController_getSpaces', summary: 'GET /spaces' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SpaceDto, { page: true })
  getSpaces(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.community.spaces(req.principal, query);
  }
  @Get('spaces/:code/posts')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'code', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getSpacesCodePosts',
    summary: 'GET /spaces/:code/posts',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityPostDto, { page: true })
  getSpacesCodePosts(
    @Req() req: HttpRequest,
    @Param('code') code: string,
    @Query() query: CommunityQueryDto,
  ) {
    return this.community.list(req.principal, query, code);
  }
  @Get('questions')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_questions',
    summary: 'GET /questions',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityPostDto, { page: true })
  questions(@Req() req: HttpRequest, @Query() query: CommunityQueryDto) {
    return this.community.list(req.principal, { ...query, type: 'QUESTION' });
  }
  @Get('questions/similar')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getQuestionsSimilar',
    summary: 'GET /questions/similar',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityPostDto, { page: true })
  getQuestionsSimilar(@Req() req: HttpRequest, @Query() query: CommunityQueryDto) {
    return this.community.similar(req.principal, query);
  }
  @Get('comments')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getComments',
    summary: 'GET /comments',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityCommentDto, { page: true })
  getComments(@Req() req: HttpRequest, @Query() query: CommunityCommentQueryDto) {
    return this.interactions.comments(req.principal, query);
  }
  @Get('posts/:id/answers')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getPostsIdAnswers',
    summary: 'GET /posts/:id/answers',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityPostDto, { page: true })
  getPostsIdAnswers(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() query: CommunityQueryDto,
  ) {
    return this.community.answers(req.principal, id, query);
  }
  @Get('posts/:id')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getPostsId',
    summary: 'GET /posts/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityPostDetailDto)
  getPostsId(@Req() req: HttpRequest, @Param('id') id: string, @Query() query: CommunityQueryDto) {
    return this.community.detail(req.principal, id, query.lang);
  }
  @Get('feed')
  @ApiOperation({ operationId: 'PlanCommunityPublicController_getFeed', summary: 'GET /feed' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityFeedDto)
  getFeed(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.community.feed(req.principal!, query);
  }
  @Get('me/contributions')
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getMeContributions',
    summary: 'GET /me/contributions',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ContributionDto, { page: true })
  getMeContributions(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.progress.contributions(req.principal!, query);
  }
  @Get('me/learning-credits')
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getMeLearningCredits',
    summary: 'GET /me/learning-credits',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LearningCreditDto, { page: true })
  getMeLearningCredits(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.progress.contributions(req.principal!, query, true);
  }
  @Get('me/trust-level')
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getMeTrustLevel',
    summary: 'GET /me/trust-level',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(TrustLevelDto)
  getMeTrustLevel(@Req() req: HttpRequest) {
    return this.progress.getTrust(req.principal!);
  }
  @Post('posts')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanCommunityPublicController_postPosts', summary: 'POST /posts' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityPostDto)
  postPosts(@Req() req: HttpRequest, @Body() input: CommunityPostInputDto) {
    return planWrite(this.idem, req, () =>
      this.community.save(req.principal!, input, auditActor(req)),
    );
  }
  @Patch('posts/:id')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_patchPostsId',
    summary: 'PATCH /posts/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityPostDto)
  patchPostsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: CommunityPostPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.community.save(req.principal!, input, auditActor(req), id),
    );
  }
  @Delete('posts/:id')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_deletePostsId',
    summary: 'DELETE /posts/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanOkDto)
  deletePostsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return planWrite(this.idem, req, () =>
      this.community.remove(req.principal!, id, auditActor(req)),
    );
  }
  @Post('posts/:id/answers')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_postPostsIdAnswers',
    summary: 'POST /posts/:id/answers',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityPostDto)
  postPostsIdAnswers(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: CommunityAnswerInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.community.answer(req.principal!, id, input, auditActor(req)),
    );
  }
  @Post('posts/:id/accept/:answerId')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiParam({ name: 'answerId', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_postPostsIdAcceptAnswerid',
    summary: 'POST /posts/:id/accept/:answerId',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityPostDto)
  postPostsIdAcceptAnswerid(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Param('answerId') answerId: string,
  ) {
    return planWrite(this.idem, req, () =>
      this.community.accept(req.principal!, id, answerId, auditActor(req)),
    );
  }
  @Post('comments')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_postComments',
    summary: 'POST /comments',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityCommentDto)
  postComments(@Req() req: HttpRequest, @Body() input: CommunityCommentInputDto) {
    return planWrite(this.idem, req, () =>
      this.interactions.comment(req.principal!, input, auditActor(req)),
    );
  }
  @Patch('comments/:id')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_patchCommentsId',
    summary: 'PATCH /comments/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityCommentDto)
  patchCommentsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: CommunityCommentPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.interactions.comment(req.principal!, input, auditActor(req), id),
    );
  }
  @Delete('comments/:id')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_deleteCommentsId',
    summary: 'DELETE /comments/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanOkDto)
  deleteCommentsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return planWrite(this.idem, req, () =>
      this.interactions.removeComment(req.principal!, id, auditActor(req)),
    );
  }
  @Post('reactions')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_postReactions',
    summary: 'POST /reactions',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ReactionDto)
  postReactions(@Req() req: HttpRequest, @Body() input: ReactionInputDto) {
    return planWrite(this.idem, req, () =>
      this.interactions.react(req.principal!, input, false, auditActor(req)),
    );
  }
  @Delete('reactions')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_deleteReactions',
    summary: 'DELETE /reactions',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ReactionDto)
  deleteReactions(@Req() req: HttpRequest, @Body() input: ReactionInputDto) {
    return planWrite(this.idem, req, () =>
      this.interactions.react(req.principal!, input, true, auditActor(req)),
    );
  }
  @Sponsored('CLINIC')
  @Get('clinics')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getClinics',
    summary: 'GET /clinics',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ClinicSessionDto, { page: true })
  getClinics(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.clinics.sessions(req.principal, query);
  }

  @Sponsored('CLINIC')
  @Get('clinics/:id')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getClinicsId',
    summary: 'GET /clinics/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ClinicSessionDto)
  getClinicsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.clinics.session(req.principal, id);
  }

  @Post('clinics/:id/submissions')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_postClinicsIdSubmissions',
    summary: 'POST /clinics/:id/submissions',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ClinicSubmissionDto)
  postClinicsIdSubmissions(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ClinicSubmissionInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.clinics.submit(req.principal!, id, input, auditActor(req)),
    );
  }

  @Get('clinic-submissions')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getClinicSubmissions',
    summary: 'GET /clinic-submissions',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ClinicSubmissionDto, { page: true })
  getClinicSubmissions(@Req() req: HttpRequest, @Query() query: ClinicQueryDto) {
    return this.clinics.submissions(req.principal, query);
  }

  @Get('clinic-submissions/:id')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getClinicSubmissionsId',
    summary: 'GET /clinic-submissions/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ClinicSubmissionDto)
  getClinicSubmissionsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.clinics.submission(req.principal, id);
  }

  @Get('clinic-submissions/:id/play')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_playClinicSubmission',
    summary: 'GET /clinic-submissions/:id/play',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ClinicPlaybackDto)
  playClinicSubmission(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.clinics.playback(req.principal, id);
  }

  @Get('clinic-submissions/:id/ai-draft')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getClinicDraft',
    summary: 'GET /clinic-submissions/:id/ai-draft',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ClinicDraftDto)
  getClinicDraft(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.clinics.draft(req.principal!, id);
  }

  @Post('clinic-submissions/:id/ai-draft')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_createClinicDraft',
    summary: 'POST /clinic-submissions/:id/ai-draft',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ClinicDraftDto)
  async createClinicDraft(@Req() req: HttpRequest, @Param('id') id: string) {
    await planWrite(this.idem, req, async () => {
      await this.clinics.draft(req.principal!, id, auditActor(req));
      return { ok: true };
    });
    // Never cache private AI output; recheck current expert authority even on a retry.
    return this.clinics.draft(req.principal!, id);
  }

  @Post('clinic-submissions/:id/complete')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_completeClinicSubmission',
    summary: 'POST /clinic-submissions/:id/complete',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ClinicSubmissionDto)
  completeClinicSubmission(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.clinics.complete(req.principal!, id, input, auditActor(req)),
    );
  }

  @Post('clinic-submissions/:id/publish')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_publishClinicSubmission',
    summary: 'POST /clinic-submissions/:id/publish',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ClinicSubmissionDto)
  publishClinicSubmission(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ClinicPublishDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.clinics.publish(req.principal!, id, input, auditActor(req)),
    );
  }
}
