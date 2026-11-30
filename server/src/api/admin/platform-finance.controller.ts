import { Body, Controller, Get, Header, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { PaginationDto } from '../../common/pagination';
import { Idempotency } from '../../common/redis-tools';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { PlatformFinance } from '../../infra/platform-finance';
import {
  PlatformPayoutAccountInputDto,
  PlatformPayoutAccountDto,
  PlatformPayoutAccountActionDto,
  PlatformSettlementDto,
} from '../../domain/ecosystem/platform-finance.dto';

@ApiTags('Platform finance admin')
@AdminAudience()
@Controller('/api/admin/v1/platform-finance')
export class PlatformFinanceAdminController {
  constructor(
    private readonly finance: PlatformFinance,
    private readonly idem: Idempotency,
  ) {}
  @Get('accounts')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_matching:read')
  @ApiOperation({ operationId: 'PlatformFinanceAdminController_accounts' })
  @ApiDataResponse(PlatformPayoutAccountDto, { page: true })
  accounts(@Query() q: PaginationDto) {
    return this.finance.accounts(q);
  }

  @Post('accounts')
  @HttpCode(200)
  @TransactionalAudit()
  @PlanMutation()
  @RequirePermissions('ecosystem_matching:write')
  @ApiOperation({ operationId: 'PlatformFinanceAdminController_registerAccount' })
  @ApiDataResponse(PlatformPayoutAccountDto)
  save(@Body() input: PlatformPayoutAccountInputDto, @Req() req: HttpRequest) {
    return planWrite(this.idem, req, () => this.finance.saveAccount(input, auditActor(req)));
  }

  @Post('accounts/:id/check')
  @HttpCode(200)
  @TransactionalAudit()
  @PlanMutation()
  @RequirePermissions('ecosystem_matching:write')
  @ApiOperation({ operationId: 'PlatformFinanceAdminController_checkAccount' })
  @ApiDataResponse(PlatformPayoutAccountDto)
  check(
    @Param('id') id: string,
    @Body() input: PlatformPayoutAccountActionDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () =>
      this.finance.checkAccount(id, input.version, input.action === 'SUSPEND', auditActor(req)),
    );
  }

  @Get('settlements')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_matching:read')
  @ApiOperation({ operationId: 'PlatformFinanceAdminController_settlements' })
  @ApiDataResponse(PlatformSettlementDto, { page: true })
  settlements(@Query() q: PaginationDto) {
    return this.finance.transactions(q);
  }
}
