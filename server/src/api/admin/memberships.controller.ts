import { Body, Controller, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { Audit, auditActor, TransactionalAudit } from '../../common/audit';
import { ApiXlsxResponse, exportTime, sendWorkbook, workbook } from '../../common/exports';
import { HttpRequest } from '../../common/http';
import { Idempotency } from '../../common/redis-tools';
import { Db } from '../../infra/prisma';
import { BizException } from '../../common/errors/biz.exception';
import { Settings } from '../../domain/site/settings';
import { Memberships } from '../../domain/memberships/memberships';
import {
  AdminMembershipDto,
  IdentityNumberDto,
  MembershipQueryDto,
  MembershipRevealDto,
  MembershipReviewDto,
  MembershipRevokeDto,
} from '../../domain/memberships/dto';
@ApiTags('Membership administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/memberships')
export class AdminMembershipsController {
  constructor(
    private readonly members: Memberships,
    private readonly settings: Settings,
    private readonly db: Db,
    private readonly audit: Audit,
    private readonly idem: Idempotency,
  ) {}
  @Get()
  @RequirePermissions('membership:read')
  @ApiDataResponse(AdminMembershipDto, { page: true })
  async list(@Query() query: MembershipQueryDto, @Req() req: HttpRequest) {
    return this.members.list(query, await this.settings.language(req));
  }
  @Get('export') @RequirePermissions('membership:export') @ApiXlsxResponse() async export(
    @Query() query: MembershipQueryDto,
    @Req() req: HttpRequest,
    @Res() res: Response,
  ) {
    const lang = req.query.lang === 'en' ? 'en' : 'zh-CN',
      where = await this.members.filter(query);
    // Fetch at most limit+1 in one statement, avoiding a count/read race over the cap.
    const rows = await this.db.client.membership.findMany({
      where,
      orderBy: { submittedAt: 'desc' },
      take: 50001,
    });
    if (rows.length > 50000) throw new BizException('EXPORT_TOO_LARGE');
    const values = await this.members.exportViews(rows, lang);
    const headers =
      lang === 'en'
        ? [
            'Member number',
            'Status',
            'Level',
            'Type',
            'Role',
            'Name',
            'Document type',
            'Document (masked)',
            'Phone',
            'Email',
            'Country',
            'Region',
            'Occupation',
            'Organization',
            'Submitted',
            'Reviewed',
            'Valid until',
          ]
        : [
            '会员编号',
            '状态',
            '等级',
            '类型',
            '身份',
            '姓名',
            '证件类型',
            '证件号（脱敏）',
            '手机',
            '邮箱',
            '国家/地区',
            '地区',
            '职业',
            '单位',
            '提交时间',
            '审核时间',
            '有效期至',
          ];
    const output = await workbook(
      headers,
      values.map((r) => [
        r.memberNo,
        r.status,
        r.level.name,
        r.type,
        r.role,
        r.realName,
        r.idType,
        r.idNumberMasked,
        r.phone ? r.phone.countryCode + r.phone.number : '',
        r.email,
        r.country.name,
        r.region,
        r.occupation,
        r.organizationName,
        exportTime(r.submittedAt),
        exportTime(r.reviewedAt),
        exportTime(r.validTo),
      ]),
    );
    await this.audit.write({
      ...auditActor(req),
      action: 'membership.export',
      resourceType: 'memberships',
      after: { filters: query, rows: rows.length },
    });
    sendWorkbook(res, 'memberships', output);
  }
  @Get(':id')
  @RequirePermissions('membership:read')
  @ApiDataResponse(AdminMembershipDto)
  async detail(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.members.detail(id, await this.settings.language(req));
  }
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'UUID v4; replay a completed review safely',
  })
  @Post(':id/review')
  @HttpCode(200)
  @RequirePermissions('membership:review')
  @ApiDataResponse(AdminMembershipDto)
  async review(
    @Param('id') id: string,
    @Body() input: MembershipReviewDto,
    @Req() req: HttpRequest,
  ) {
    const lang = await this.settings.language(req),
      key = req.get('idempotency-key');
    const run = () => this.members.review(id, input, auditActor(req), lang);
    return key
      ? (
          await this.idem.execute(
            `membership-review:${req.principal!.id}:${id}`,
            key,
            input,
            async () => ({ httpStatus: 200, body: await run() }),
          )
        ).body
      : run();
  }
  @Post(':id/revoke')
  @HttpCode(200)
  @RequirePermissions('membership:review')
  @ApiDataResponse(AdminMembershipDto)
  async revoke(
    @Param('id') id: string,
    @Body() input: MembershipRevokeDto,
    @Req() req: HttpRequest,
  ) {
    return this.members.revoke(
      id,
      input.reason,
      auditActor(req),
      await this.settings.language(req),
    );
  }
  @Post(':id/reveal-id-number')
  @HttpCode(200)
  @RequirePermissions('membership:reveal_id')
  @ApiDataResponse(IdentityNumberDto)
  reveal(@Param('id') id: string, @Body() input: MembershipRevealDto, @Req() req: HttpRequest) {
    return this.members.reveal(id, input.reason, auditActor(req));
  }
}
