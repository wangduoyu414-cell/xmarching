import { Injectable } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { IsIn, Matches } from 'class-validator';
import { createHash } from 'node:crypto';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { Env } from '../../config/env';
import { token, sha256 } from '../../common/crypto';
import type { NewsGrant, Prisma } from '../../generated/prisma/client';
import type { Principal } from '../auth/sessions';
import { NewsSelectionDto } from './news-revisions.dto';
import { assertDraftArticle, readArticleDraft } from './article-draft';
import { currentNewsEditor } from './news-editor';
import type { NewsAccess } from './news-revisions';

export const newsClient = 'xmarching-news-desktop';
export const newsScope = 'news.revise';
export const newsPath = '/api/admin/v1/news-agent';
export class NewsConsentDto extends NewsSelectionDto {
  @ApiProperty() @IsIn([newsClient]) client_id!: string;
  @ApiProperty() @IsIn(['code']) response_type!: string;
  @ApiProperty() @IsIn([newsScope]) scope!: string;
  @ApiProperty() @IsIn(['S256']) code_challenge_method!: string;
  @ApiProperty() @Matches(/^[a-zA-Z0-9_-]{43}$/) code_challenge!: string;
  @ApiProperty()
  @Matches(/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}\/xmarching$/)
  redirect_uri!: string;
  @ApiProperty() @Matches(/^[a-zA-Z0-9_-]{22,128}$/) state!: string;
  @ApiProperty() @Matches(/^https?:\/\/\S{1,260}$/) resource!: string;
}
export class NewsCodeDto {
  @ApiProperty() id!: string;
  @ApiProperty() code!: string;
  @ApiProperty() state!: string;
}
export class NewsGrantDto {
  @ApiProperty() id!: string;
  @ApiProperty() clientId!: string;
  @ApiProperty({ type: [String] }) articleIds!: string[];
  @ApiProperty() expiresAt!: Date;
}
export class NewsAccessListDto {
  @ApiProperty() enabled!: boolean;
  @ApiProperty({ type: [NewsGrantDto] }) items!: NewsGrantDto[];
}
@Injectable()
export class NewsGrants {
  constructor(
    private readonly db: Db,
    private readonly env: Env,
    private readonly audit: Audit,
  ) {}
  get enabled() {
    return this.env.get('NEWS_AGENT_ENABLED') === 'true';
  }
  get origin() {
    return this.env.get('ADMIN_ORIGIN');
  }
  get resource() {
    return this.origin + newsPath + '/mcp';
  }
  async approve(p: Principal, input: NewsConsentDto, actor: AuditActor) {
    if (!this.enabled) throw new BizException('FEATURE_DISABLED');
    if (
      input.resource !== this.resource ||
      Number(input.redirect_uri.split(':')[2].split('/')[0]) > 65535
    )
      throw new BizException('VALIDATION_FAILED');
    const code = token(),
      id = ulid();
    await this.db.client.$transaction(
      async (tx) => {
        await currentNewsEditor(tx, p.id, p.sessionId);
        const session = await tx.adminSession.findUniqueOrThrow({ where: { id: p.sessionId } });
        for (const articleId of [...input.ids].sort()) {
          await tx.$queryRaw`SELECT id FROM articles WHERE id=${articleId} FOR SHARE`;
          await assertDraftArticle(tx, await tx.article.findUnique({ where: { id: articleId } }));
        }
        await tx.newsGrant.create({
          data: {
            id,
            adminId: p.id,
            familyId: session.familyId,
            articleIds: input.ids,
            clientId: newsClient,
            codeHash: sha256(code),
            verifierChallenge: input.code_challenge,
            redirectUri: input.redirect_uri,
            expiresAt: new Date(Date.now() + 90000),
          },
        });
        await this.audit.write(
          {
            ...actor,
            action: 'news.authorize',
            resourceType: 'news-grant',
            resourceId: id,
            after: { clientId: newsClient, articleIds: input.ids },
          },
          tx,
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );
    return { id, code, state: input.state };
  }
  async list(adminId: string) {
    const items = await this.db.client.newsGrant.findMany({
      where: { adminId, expiresAt: { gt: new Date() }, revokedAt: null },
      select: { id: true, clientId: true, articleIds: true, expiresAt: true },
      orderBy: { createdAt: 'desc' },
    });
    return { enabled: this.enabled, items };
  }
  async revoke(id: string, actor: AuditActor) {
    await this.db.client.$transaction(async (tx) => {
      const result = await tx.newsGrant.updateMany({
        where: { id, adminId: actor.adminId, revokedAt: null },
        data: {
          revokedAt: new Date(),
          codeHash: null,
          verifierChallenge: null,
          accessHash: null,
          redirectUri: null,
        },
      });
      if (!result.count) throw new BizException('NOT_FOUND');
      await this.audit.write(
        { ...actor, action: 'news.revoke', resourceType: 'news-grant', resourceId: id },
        tx,
      );
    });
  }
  private async editor(tx: Prisma.TransactionClient, grant: NewsGrant) {
    const session = await tx.adminSession.findFirst({
      where: {
        familyId: grant.familyId,
        adminId: grant.adminId,
        expiresAt: { gt: new Date() },
        revokedAt: null,
      },
    });
    if (!session) throw new BizException('UNAUTHENTICATED');
    return currentNewsEditor(tx, grant.adminId, session.id);
  }
  async exchange(input: Record<string, unknown>) {
    const { client_id, code, redirect_uri, code_verifier, resource, grant_type } = input;
    if (
      !this.enabled ||
      client_id !== newsClient ||
      grant_type !== 'authorization_code' ||
      resource !== this.resource ||
      typeof code !== 'string' ||
      typeof code_verifier !== 'string' ||
      !/^[-A-Za-z0-9._~]{43,128}$/.test(code_verifier)
    )
      throw new BizException('VALIDATION_FAILED');
    const codeHash = sha256(code);
    const access = token();
    await this.db.client.$transaction(
      async (tx) => {
        const grant = await tx.newsGrant.findUnique({ where: { codeHash } });
        if (
          !grant ||
          grant.clientId !== client_id ||
          grant.redirectUri !== redirect_uri ||
          grant.verifierChallenge !== createHash('sha256').update(code_verifier).digest('base64url')
        )
          throw new BizException('UNAUTHENTICATED');
        await this.editor(tx, grant);
        const result = await tx.newsGrant.updateMany({
          where: { id: grant.id, codeHash, expiresAt: { gt: new Date() }, revokedAt: null },
          data: {
            accessHash: sha256(access),
            codeHash: null,
            verifierChallenge: null,
            redirectUri: null,
            expiresAt: new Date(Date.now() + 1800000),
          },
        });
        if (result.count !== 1) throw new BizException('UNAUTHENTICATED');
      },
      { isolationLevel: 'ReadCommitted' },
    );
    return { access_token: access, token_type: 'Bearer', scope: newsScope, expires_in: 1800 };
  }
  async connect(access: string) {
    const accessHash = sha256(access);
    const grant = await this.db.client.newsGrant.findUnique({ where: { accessHash } });
    if (
      !this.enabled ||
      !grant ||
      grant.revokedAt ||
      grant.expiresAt <= new Date() ||
      grant.clientId !== newsClient
    )
      throw new BizException('UNAUTHENTICATED');
    const auth: NewsAccess = {
      adminId: grant.adminId,
      grantId: grant.id,
      authorize: async (tx, ids) => {
        await tx.$queryRaw`SELECT id FROM news_grants WHERE id=${grant.id} FOR SHARE`;
        const current = await tx.newsGrant.findUnique({ where: { id: grant.id } });
        if (
          !this.enabled ||
          !current ||
          current.revokedAt ||
          current.accessHash !== accessHash ||
          current.expiresAt <= new Date()
        )
          throw new BizException('UNAUTHENTICATED');
        if (ids.some((id) => !(current.articleIds as string[]).includes(id)))
          throw new BizException('FORBIDDEN');
        return this.editor(tx, current);
      },
    };
    await this.db.client.$transaction((tx) => auth.authorize(tx, []));
    return { auth, ids: grant.articleIds as string[] };
  }
  async selected(access: NewsAccess, ids: string[]) {
    return this.db.client.$transaction(async (tx) => {
      await access.authorize(tx, ids);
      const rows = await tx.article.findMany({
        where: { id: { in: ids }, deletedAt: null, status: 'PUBLISHED' },
      });
      const result = [];
      for (const row of rows) {
        await assertDraftArticle(tx, row);
        result.push({
          id: row.id,
          title: row.title,
          summary: row.summary,
          version: row.version,
          hasDraft: !!readArticleDraft(row).fields,
        });
      }
      return result;
    });
  }
}
