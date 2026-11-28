import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, Patch, Delete, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  PersonPatchDto,
  PersonDto,
  TeamMemberInputDto,
  TeamMemberPatchDto,
  TeamMemberDto,
  TeamRosterMemberDto,
  TeamJoinInputDto,
  ShowInputDto,
  ShowPatchDto,
  ShowDto,
  ShowWorkInputDto,
  CreditInputDto,
  CreditDto,
  MusicPieceDto,
  MentorshipInputDto,
  MentorshipDto,
  FollowInputDto,
  FollowDto,
  FollowDeleteInputDto,
  VerifyResultDto,
  ShareCardInputDto,
  ShareCardDto,
  PersonResumeDto,
  DisclosureDto,
} from '../../domain/ecosystem/graph.dto';
import { PlanOkDto, PlanReasonDto, PlanListQueryDto } from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · graph · public')
@Controller('/api/v1')
export class PlanGraphPublicController {
  @Get('disclosures')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getDisclosures',
    summary: 'DRAFT · GET /api/v1/disclosures',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiDataResponse(DisclosureDto, { array: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getDisclosures(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_getDisclosures',
    });
  }

  @Delete('follows')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_deleteFollows',
    summary: 'DRAFT · DELETE /api/v1/follows',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(PlanOkDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  deleteFollows(@Body() _input: FollowDeleteInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_deleteFollows',
    });
  }

  @Post('follows')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postFollows',
    summary: 'DRAFT · POST /api/v1/follows',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(FollowDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postFollows(@Body() _input: FollowInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_postFollows',
    });
  }

  @Post('mentorships')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postMentorships',
    summary: 'DRAFT · POST /api/v1/mentorships',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(MentorshipDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postMentorships(@Body() _input: MentorshipInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_postMentorships',
    });
  }

  @Post('share-cards')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postShareCards',
    summary: 'DRAFT · POST /api/v1/share-cards',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(ShareCardDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postShareCards(@Body() _input: ShareCardInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_postShareCards',
    });
  }

  @Get('me/follows')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getMeFollows',
    summary: 'DRAFT · GET /api/v1/me/follows',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(FollowDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMeFollows(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_getMeFollows',
    });
  }

  @Patch('me/person')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_patchMePerson',
    summary: 'DRAFT · PATCH /api/v1/me/person',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(PersonDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchMePerson(@Body() _input: PersonPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_patchMePerson',
    });
  }

  @Get('music/:id')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getMusicId',
    summary: 'DRAFT · GET /api/v1/music/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MusicPieceDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMusicId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_getMusicId',
    });
  }

  @Get('people/:id')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getPeopleId',
    summary: 'DRAFT · GET /api/v1/people/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PersonDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getPeopleId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_getPeopleId',
    });
  }

  @Get('shows/:id')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getShowsId',
    summary: 'DRAFT · GET /api/v1/shows/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ShowDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getShowsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_getShowsId',
    });
  }

  @Patch('shows/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_patchShowsId',
    summary: 'DRAFT · PATCH /api/v1/shows/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ShowDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchShowsId(@Body() _input: ShowPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_patchShowsId',
    });
  }

  @Patch('team-members/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_patchTeamMembersId',
    summary: 'DRAFT · PATCH /api/v1/team-members/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamMemberDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchTeamMembersId(@Body() _input: TeamMemberPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_patchTeamMembersId',
    });
  }

  @Get('verify/:code')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getVerifyCode',
    summary: 'DRAFT · GET /api/v1/verify/{code}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiParam({ name: 'code', type: String })
  @ApiDataResponse(VerifyResultDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getVerifyCode() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_getVerifyCode',
    });
  }

  @Post('credits/:id/confirm')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postCreditsIdConfirm',
    summary: 'DRAFT · POST /api/v1/credits/{id}/confirm',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CreditDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postCreditsIdConfirm(@Body() _input: PlanReasonDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_postCreditsIdConfirm',
    });
  }

  @Post('credits/:id/dispute')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postCreditsIdDispute',
    summary: 'DRAFT · POST /api/v1/credits/{id}/dispute',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CreditDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postCreditsIdDispute(@Body() _input: PlanReasonDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_postCreditsIdDispute',
    });
  }

  @Post('credits/:id/reject')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postCreditsIdReject',
    summary: 'DRAFT · POST /api/v1/credits/{id}/reject',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CreditDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postCreditsIdReject(@Body() _input: PlanReasonDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_postCreditsIdReject',
    });
  }

  @Post('mentorships/:id/confirm')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postMentorshipsIdConfirm',
    summary: 'DRAFT · POST /api/v1/mentorships/{id}/confirm',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MentorshipDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postMentorshipsIdConfirm(@Body() _input: PlanReasonDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_postMentorshipsIdConfirm',
    });
  }

  @Post('mentorships/:id/reject')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postMentorshipsIdReject',
    summary: 'DRAFT · POST /api/v1/mentorships/{id}/reject',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MentorshipDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postMentorshipsIdReject(@Body() _input: PlanReasonDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_postMentorshipsIdReject',
    });
  }

  @Get('people/:id/resume')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getPeopleIdResume',
    summary: 'DRAFT · GET /api/v1/people/{id}/resume',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PersonResumeDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getPeopleIdResume() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_getPeopleIdResume',
    });
  }

  @Get('shows/:id/credits')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getShowsIdCredits',
    summary: 'DRAFT · GET /api/v1/shows/{id}/credits',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CreditDto, { array: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getShowsIdCredits() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_getShowsIdCredits',
    });
  }

  @Post('shows/:id/credits')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postShowsIdCredits',
    summary: 'DRAFT · POST /api/v1/shows/{id}/credits',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(CreditDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postShowsIdCredits(@Body() _input: CreditInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_postShowsIdCredits',
    });
  }

  @Post('shows/:id/works')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postShowsIdWorks',
    summary: 'DRAFT · POST /api/v1/shows/{id}/works',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ShowDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postShowsIdWorks(@Body() _input: ShowWorkInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_postShowsIdWorks',
    });
  }

  @Post('team-members/:id/confirm')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postTeamMembersIdConfirm',
    summary: 'DRAFT · POST /api/v1/team-members/{id}/confirm',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamMemberDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postTeamMembersIdConfirm(@Body() _input: PlanReasonDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_postTeamMembersIdConfirm',
    });
  }

  @Post('team-members/:id/leave')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postTeamMembersIdLeave',
    summary: 'DRAFT · POST /api/v1/team-members/{id}/leave',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamMemberDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postTeamMembersIdLeave(@Body() _input: PlanReasonDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_postTeamMembersIdLeave',
    });
  }

  @Post('team-members/:id/reject')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postTeamMembersIdReject',
    summary: 'DRAFT · POST /api/v1/team-members/{id}/reject',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamMemberDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postTeamMembersIdReject(@Body() _input: PlanReasonDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_postTeamMembersIdReject',
    });
  }

  @Post('teams/:id/join-requests')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postTeamsIdJoinRequests',
    summary: 'DRAFT · POST /api/v1/teams/{id}/join-requests',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamMemberDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postTeamsIdJoinRequests(@Body() _input: TeamJoinInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_postTeamsIdJoinRequests',
    });
  }

  @Post('teams/:id/members')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postTeamsIdMembers',
    summary: 'DRAFT · POST /api/v1/teams/{id}/members',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamMemberDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postTeamsIdMembers(@Body() _input: TeamMemberInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_postTeamsIdMembers',
    });
  }

  @Get('teams/:id/roster')
  @ApiOperation({
    operationId: 'PlanGraphPublicController_getTeamsIdRoster',
    summary: 'DRAFT · GET /api/v1/teams/{id}/roster',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamRosterMemberDto, { array: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getTeamsIdRoster() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_getTeamsIdRoster',
    });
  }

  @Post('teams/:id/shows')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanGraphPublicController_postTeamsIdShows',
    summary: 'DRAFT · POST /api/v1/teams/{id}/shows',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ShowDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postTeamsIdShows(@Body() _input: ShowInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'graph',
      operationId: 'PlanGraphPublicController_postTeamsIdShows',
    });
  }
}
