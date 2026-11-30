import { Injectable } from '@nestjs/common';
import { Env } from '../config/env';
import { BizException } from '../common/errors/biz.exception';
import { DashscopeCompanion } from './dashscope-companion';
export const CONTENT_PACK_LANGUAGES = [
  'zh-CN',
  'zh-TW',
  'en',
  'ja',
  'ko',
  'es',
  'fr',
  'de',
] as const;
export interface ContentPackDraftProvider {
  draft(input: {
    eventId: string;
    eventNames: Record<string, string>;
    results: number;
    works: number;
    facts: { id: string; type: string; title: string; place?: number; score?: string }[];
  }): Promise<{ provider: string; newsDrafts: Record<string, string> }>;
}
@Injectable()
export class ContentPackProviders {
  readonly enabled: boolean;
  constructor(env: Env) {
    this.enabled = env.get('CONTENT_PACK_AI_MODE') !== 'OFF';
    if (env.get('CONTENT_PACK_AI_MODE') === 'DASHSCOPE') {
      const model = new DashscopeCompanion({
        baseUrl: env.get('COMPANION_BASE_URL'),
        apiKey: env.get('COMPANION_API_KEY'),
        model: env.get('COMPANION_MODEL'),
      });
      this.news = { draft: (input) => model.news(input, CONTENT_PACK_LANGUAGES) };
    } else if (env.get('CONTENT_PACK_AI_MODE') === 'OFF')
      this.news = {
        draft: async () => {
          throw new BizException('UPSTREAM_UNAVAILABLE');
        },
      };
  }
  readonly news: ContentPackDraftProvider = {
    draft: async ({ eventNames, results, works }) => {
      const lines: Record<string, string> = {
        'zh-CN': `模拟 AI 草稿，待人工核对：已整理 ${results} 条成绩和 ${works} 个作品。请补充现场事实后发布。`,
        'zh-TW': `模擬 AI 草稿，待人工核對：已整理 ${results} 筆成績和 ${works} 個作品。請補充現場事實後發布。`,
        en: `Mock AI draft for human review: ${results} results and ${works} works collected. Add verified event details before publishing.`,
        ja: `AI 模擬下書き・要確認：結果 ${results} 件、作品 ${works} 件。公開前に大会の事実を確認してください。`,
        ko: `AI 모의 초안, 검토 필요: 결과 ${results}건, 작품 ${works}건. 게시 전에 대회 사실을 확인하세요.`,
        es: `Borrador de IA simulado: ${results} resultados y ${works} obras. Verifique los hechos antes de publicar.`,
        fr: `Brouillon IA simulé : ${results} résultats et ${works} œuvres. Vérifiez les faits avant publication.`,
        de: `Simulierter KI-Entwurf: ${results} Ergebnisse und ${works} Werke. Fakten vor Veröffentlichung prüfen.`,
      };
      return {
        provider: 'MOCK',
        newsDrafts: Object.fromEntries(
          CONTENT_PACK_LANGUAGES.map((lang) => [
            lang,
            `${eventNames[lang] ?? eventNames.en ?? eventNames['zh-CN'] ?? ''}\n${lines[lang]}`,
          ]),
        ),
      };
    },
  };
}
