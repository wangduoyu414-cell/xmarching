import { Req, Header } from '@nestjs/common';
import { HttpRequest } from '../../common/http';
import { Settings } from '../../domain/site/settings';
import { CommunityOverview } from '../../domain/ecosystem/community-overview';
import {
  CommunityOverviewDto,
  CommunityOverviewQueryDto,
} from '../../domain/ecosystem/community-overview.dto';
import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, Patch, Delete, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  SpaceDto,
  CommunityPostInputDto,
  CommunityPostPatchDto,
  CommunityPostDto,
  CommunityAnswerInputDto,
  CommunityCommentInputDto,
  CommunityCommentPatchDto,
  CommunityCommentDto,
  ReactionInputDto,
  ReactionDto,
  CommunityFeedDto,
  ClinicSessionDto,
  ClinicSubmissionInputDto,
  ClinicSubmissionDto,
  ContributionDto,
  LearningCreditDto,
} from '../../domain/ecosystem/community.dto';
import { PlanOkDto, PlanListQueryDto } from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · community · public')
@Controller('/api/v1')
export class PlanCommunityPublicController {
  constructor(
    private readonly overview: CommunityOverview,
    private readonly settings: Settings,
  ) {}
  @Get('community/overview')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getOverview',
    summary: '社区赛季时钟与真实概况',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityOverviewDto)
  async getOverview(@Req() req: HttpRequest, @Query() _query: CommunityOverviewQueryDto) {
    return this.overview.read(await this.settings.language(req));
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

  @Get('comments')
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getComments',
    summary: 'DRAFT · GET /api/v1/comments',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiDataResponse(CommunityCommentDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getComments(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityPublicController_getComments',
    });
  }

  @Post('comments')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_postComments',
    summary: 'DRAFT · POST /api/v1/comments',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(CommunityCommentDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postComments(@Body() _input: CommunityCommentInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityPublicController_postComments',
    });
  }

  @Get('feed')
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getFeed',
    summary: 'DRAFT · GET /api/v1/feed',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(CommunityFeedDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getFeed(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityPublicController_getFeed',
    });
  }

  @Post('posts')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_postPosts',
    summary: 'DRAFT · POST /api/v1/posts',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(CommunityPostDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postPosts(@Body() _input: CommunityPostInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityPublicController_postPosts',
    });
  }

  @Delete('reactions')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_deleteReactions',
    summary: 'DRAFT · DELETE /api/v1/reactions',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(ReactionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  deleteReactions(@Body() _input: ReactionInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityPublicController_deleteReactions',
    });
  }

  @Post('reactions')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_postReactions',
    summary: 'DRAFT · POST /api/v1/reactions',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(ReactionDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postReactions(@Body() _input: ReactionInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityPublicController_postReactions',
    });
  }

  @Get('spaces')
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getSpaces',
    summary: 'DRAFT · GET /api/v1/spaces',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiDataResponse(SpaceDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getSpaces(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityPublicController_getSpaces',
    });
  }

  @Get('me/contributions')
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getMeContributions',
    summary: 'DRAFT · GET /api/v1/me/contributions',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(ContributionDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMeContributions(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityPublicController_getMeContributions',
    });
  }

  @Get('me/learning-credits')
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getMeLearningCredits',
    summary: 'DRAFT · GET /api/v1/me/learning-credits',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(LearningCreditDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMeLearningCredits(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityPublicController_getMeLearningCredits',
    });
  }

  @Get('questions/similar')
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getQuestionsSimilar',
    summary: 'DRAFT · GET /api/v1/questions/similar',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiDataResponse(CommunityPostDto, { array: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getQuestionsSimilar(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityPublicController_getQuestionsSimilar',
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

  @Delete('comments/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_deleteCommentsId',
    summary: 'DRAFT · DELETE /api/v1/comments/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  deleteCommentsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityPublicController_deleteCommentsId',
    });
  }

  @Patch('comments/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_patchCommentsId',
    summary: 'DRAFT · PATCH /api/v1/comments/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CommunityCommentDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchCommentsId(@Body() _input: CommunityCommentPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityPublicController_patchCommentsId',
    });
  }

  @Delete('posts/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_deletePostsId',
    summary: 'DRAFT · DELETE /api/v1/posts/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanOkDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  deletePostsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityPublicController_deletePostsId',
    });
  }

  @Get('posts/:id')
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getPostsId',
    summary: 'DRAFT · GET /api/v1/posts/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CommunityPostDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getPostsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityPublicController_getPostsId',
    });
  }

  @Patch('posts/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_patchPostsId',
    summary: 'DRAFT · PATCH /api/v1/posts/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CommunityPostDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchPostsId(@Body() _input: CommunityPostPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityPublicController_patchPostsId',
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

  @Post('posts/:id/answers')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_postPostsIdAnswers',
    summary: 'DRAFT · POST /api/v1/posts/{id}/answers',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CommunityPostDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postPostsIdAnswers(@Body() _input: CommunityAnswerInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityPublicController_postPostsIdAnswers',
    });
  }

  @Get('spaces/:code/posts')
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_getSpacesCodePosts',
    summary: 'DRAFT · GET /api/v1/spaces/{code}/posts',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiParam({ name: 'code', type: String })
  @ApiDataResponse(CommunityPostDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getSpacesCodePosts(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityPublicController_getSpacesCodePosts',
    });
  }

  @Post('posts/:id/accept/:answerId')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanCommunityPublicController_postPostsIdAcceptAnswerid',
    summary: 'DRAFT · POST /api/v1/posts/{id}/accept/{answerId}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiParam({ name: 'answerId', type: String })
  @ApiDataResponse(CommunityPostDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postPostsIdAcceptAnswerid() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'community',
      operationId: 'PlanCommunityPublicController_postPostsIdAcceptAnswerid',
    });
  }
}
