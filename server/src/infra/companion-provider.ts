import { Injectable } from '@nestjs/common';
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
  // a real model adapter must retain citations and undergo separate grounding/safety acceptance.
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
