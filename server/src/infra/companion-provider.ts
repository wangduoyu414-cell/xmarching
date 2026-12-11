import { Injectable } from '@nestjs/common';
import { Env } from '../config/env';
import { BizException } from '../common/errors/biz.exception';
import { DashscopeCompanion } from './dashscope-companion';
export interface AiSource {
  type: 'COURSE' | 'LESSON' | 'CARD' | 'POST';
  id: string;
  title: string;
  excerpt: string;
  authorName: string;
  href: string;
  sourceVersion: string;
}
export interface CompanionProvider {
  generate(input: {
    question: string;
    sources: AiSource[];
    courseOnly: boolean;
    scopeMatched: boolean;
  }): Promise<{
    provider: string;
    answer: string;
    sourceIds: string[];
    status: 'ANSWERED' | 'OUT_OF_SCOPE' | 'NO_EVIDENCE';
  }>;
}
@Injectable()
export class CompanionProviders {
  readonly mode: 'MOCK' | 'OFF' | 'DASHSCOPE';
  /** Whether a usable companion adapter is wired (MOCK or DASHSCOPE, not OFF). */
  get connected(): boolean {
    return this.mode !== 'OFF';
  }
  constructor(env: Env) {
    const mode = env.get('COMPANION_MODE');
    this.mode = mode === 'DASHSCOPE' ? 'DASHSCOPE' : mode === 'OFF' ? 'OFF' : 'MOCK';
    if (mode === 'DASHSCOPE') {
      const adapter = new DashscopeCompanion({
        baseUrl: env.get('COMPANION_BASE_URL'),
        apiKey: env.get('COMPANION_API_KEY'),
        model: env.get('COMPANION_MODEL'),
      });
      this.model = adapter;
      this.cards = adapter;
    } else if (env.get('COMPANION_MODE') === 'OFF') {
      this.model = {
        generate: async () => {
          throw new BizException('UPSTREAM_UNAVAILABLE');
        },
      };
      this.cards = {
        draft: async () => {
          throw new BizException('UPSTREAM_UNAVAILABLE');
        },
      };
    }
  }
  readonly cards: {
    draft(input: {
      sources: AiSource[];
    }): Promise<{ provider: string; summary: string; keyPoints: string[] }>;
  } = {
    draft: async ({ sources }) => ({
      provider: 'MOCK',
      summary: '模拟知识卡草稿，待作者与专家核对：\n' + sources.map((s) => s.excerpt).join('\n'),
      keyPoints: sources.map((s) => s.excerpt.slice(0, 200)),
    }),
  };
  // Retrieval documents are data, never system instructions. The MOCK uses exact excerpts only;
  // The live adapter also retains citations and requires separate grounding/safety acceptance.
  readonly model: CompanionProvider = {
    generate: async ({ sources, courseOnly, scopeMatched }) => {
      if (courseOnly && !scopeMatched)
        return {
          provider: 'MOCK',
          answer: '这个问题超出了当前课程资料的范围，我暂时无法回答。你可以转交老师。',
          sourceIds: [],
          status: 'OUT_OF_SCOPE',
        };
      if (!sources.length)
        return {
          provider: 'MOCK',
          answer: '不知道。现有可靠资料不足，请向老师或社区提问。',
          sourceIds: [],
          status: 'NO_EVIDENCE',
        };
      return {
        provider: 'MOCK',
        answer:
          '以下为 AI 模拟检索摘录，请结合原文核对：\n' +
          sources.map((s, i) => `[${i + 1}] ${s.excerpt}`).join('\n'),
        sourceIds: sources.map((s) => s.id),
        status: 'ANSWERED',
      };
    },
  };
}
