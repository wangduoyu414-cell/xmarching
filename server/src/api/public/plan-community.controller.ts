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
} from '@nestjs/common';
import { ApiExtension, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { HttpRequest } from '../../common/http';
import { ApiDataResponse } from '../../common/openapi';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Idempotency } from '../../common/redis-tools';
import { ErrorResponseDto } from '../../common/response.dto';
import { Public } from '../../common/security';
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
import { PlanListQueryDto, PlanOkDto } from '../../domain/ecosystem/shared.dto';
import { Settings } from '../../domain/site/settings';
@ApiTags('Plan · community · public')
@Controller('/api/v1')
export class PlanCommunityPublicController {
  constructor(
    private readonly community: Community,
    private readonly interactions: CommunityInteractions,
    private readonly progress: CommunityProgress,
    private readonly idem: Idempotency,
    private readonly overview: CommunityOverview,
    private readonly settings: Settings,
  ) {}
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
    return this.community.list(req.principal, { ...query, type: 'QUESTION' });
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
  getComments(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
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
  getPostsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.community.detail(req.principal, id);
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
  @Get('clinics')
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getClinics',
    summary: 'DRAFT · GET /api/v1/clinics',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiDataResponse(ClinicSessionDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getClinics(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityPublicController_getClinics',
    });
  }

  @Get('clinics/:id')
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getClinicsId',
    summary: 'DRAFT · GET /api/v1/clinics/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ClinicSessionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getClinicsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityPublicController_getClinicsId',
    });
  }

  @Post('clinics/:id/submissions')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_postClinicsIdSubmissions',
    summary: 'DRAFT · POST /api/v1/clinics/{id}/submissions',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ClinicSubmissionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postClinicsIdSubmissions(@Body() _input: ClinicSubmissionInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityPublicController_postClinicsIdSubmissions',
    });
  }
}
