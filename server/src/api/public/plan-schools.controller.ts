import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, Delete, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import { TeamMemberDto, TeamJoinInputDto } from '../../domain/ecosystem/graph.dto';
import {
  SchoolDto,
  SchoolRequestInputDto,
  SchoolRequestDto,
  SchoolAffiliationInputDto,
  SchoolAffiliationDto,
  TeamInviteInputDto,
  TeamInviteDto,
  TeamInviteLandingDto,
  GuardianChildDto,
  GuardianBindInputDto,
  GuardianRequestDto,
  ChildWeeklyDto,
} from '../../domain/ecosystem/schools.dto';
import { PlanOkDto, PlanReasonDto, PlanListQueryDto } from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · schools · public')
@Controller('/api/v1')
export class PlanSchoolsPublicController {
  @Post('school-requests')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_postSchoolRequests',
    summary: 'DRAFT · POST /api/v1/school-requests',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(SchoolRequestDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postSchoolRequests(@Body() _input: SchoolRequestInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsPublicController_postSchoolRequests',
    });
  }

  @Get('schools')
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_getSchools',
    summary: 'DRAFT · GET /api/v1/schools',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiDataResponse(SchoolDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getSchools(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsPublicController_getSchools',
    });
  }

  @Get('me/children')
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_getMeChildren',
    summary: 'DRAFT · GET /api/v1/me/children',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(GuardianChildDto, { array: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMeChildren() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsPublicController_getMeChildren',
    });
  }

  @Get('me/guardian-requests')
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_getMeGuardianRequests',
    summary: 'DRAFT · GET /api/v1/me/guardian-requests',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(GuardianRequestDto, { array: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMeGuardianRequests() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsPublicController_getMeGuardianRequests',
    });
  }

  @Get('me/school-affiliations')
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_getMeSchoolAffiliations',
    summary: 'DRAFT · GET /api/v1/me/school-affiliations',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(SchoolAffiliationDto, { array: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMeSchoolAffiliations() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsPublicController_getMeSchoolAffiliations',
    });
  }

  @Post('me/school-affiliations')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_postMeSchoolAffiliations',
    summary: 'DRAFT · POST /api/v1/me/school-affiliations',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(SchoolAffiliationDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postMeSchoolAffiliations(@Body() _input: SchoolAffiliationInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsPublicController_postMeSchoolAffiliations',
    });
  }

  @Post('me/children/bind')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_postMeChildrenBind',
    summary: 'DRAFT · POST /api/v1/me/children/bind',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(GuardianRequestDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postMeChildrenBind(@Body() _input: GuardianBindInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsPublicController_postMeChildrenBind',
    });
  }

  @Post('manage/affiliations/:id/approve')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_postManageAffiliationsIdApprove',
    summary: 'DRAFT · POST /api/v1/manage/affiliations/{id}/approve',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SchoolAffiliationDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postManageAffiliationsIdApprove(@Body() _input: PlanReasonDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsPublicController_postManageAffiliationsIdApprove',
    });
  }

  @Post('manage/affiliations/:id/reject')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_postManageAffiliationsIdReject',
    summary: 'DRAFT · POST /api/v1/manage/affiliations/{id}/reject',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SchoolAffiliationDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postManageAffiliationsIdReject(@Body() _input: PlanReasonDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsPublicController_postManageAffiliationsIdReject',
    });
  }

  @Get('manage/schools/:id/affiliations')
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_getManageSchoolsIdAffiliations',
    summary: 'DRAFT · GET /api/v1/manage/schools/{id}/affiliations',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SchoolAffiliationDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getManageSchoolsIdAffiliations(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsPublicController_getManageSchoolsIdAffiliations',
    });
  }

  @Get('me/children/:id/weekly')
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_getMeChildrenIdWeekly',
    summary: 'DRAFT · GET /api/v1/me/children/{id}/weekly',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ChildWeeklyDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMeChildrenIdWeekly() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsPublicController_getMeChildrenIdWeekly',
    });
  }

  @Get('invites/:idOrCode')
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_getInvitesCode',
    summary: 'DRAFT · GET /api/v1/invites/{idOrCode}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiParam({ name: 'idOrCode', type: String })
  @ApiDataResponse(TeamInviteLandingDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getInvitesCode() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsPublicController_getInvitesCode',
    });
  }

  @Delete('invites/:idOrCode')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_deleteInvitesId',
    summary: 'DRAFT · DELETE /api/v1/invites/{idOrCode}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'idOrCode', type: String })
  @ApiDataResponse(PlanOkDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  deleteInvitesId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsPublicController_deleteInvitesId',
    });
  }

  @Post('guardian-requests/:id/approve')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_postGuardianRequestsIdApprove',
    summary: 'DRAFT · POST /api/v1/guardian-requests/{id}/approve',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(GuardianRequestDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postGuardianRequestsIdApprove(@Body() _input: PlanReasonDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsPublicController_postGuardianRequestsIdApprove',
    });
  }

  @Post('guardian-requests/:id/reject')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_postGuardianRequestsIdReject',
    summary: 'DRAFT · POST /api/v1/guardian-requests/{id}/reject',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(GuardianRequestDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postGuardianRequestsIdReject(@Body() _input: PlanReasonDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsPublicController_postGuardianRequestsIdReject',
    });
  }

  @Post('invites/:code/join')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_postInvitesCodeJoin',
    summary: 'DRAFT · POST /api/v1/invites/{code}/join',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'idOrCode', type: String })
  @ApiDataResponse(TeamMemberDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postInvitesCodeJoin(@Body() _input: TeamJoinInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsPublicController_postInvitesCodeJoin',
    });
  }

  @Get('teams/:id/invites')
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_getTeamsIdInvites',
    summary: 'DRAFT · GET /api/v1/teams/{id}/invites',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamInviteDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getTeamsIdInvites(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsPublicController_getTeamsIdInvites',
    });
  }

  @Post('teams/:id/invites')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanSchoolsPublicController_postTeamsIdInvites',
    summary: 'DRAFT · POST /api/v1/teams/{id}/invites',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(TeamInviteDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postTeamsIdInvites(@Body() _input: TeamInviteInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'schools',
      operationId: 'PlanSchoolsPublicController_postTeamsIdInvites',
    });
  }
}
