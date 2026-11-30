/**
 * 创作者市场（09 §4.6、10 号计划 WP3.10）：队形、3D 时间轴、坐标表、乐谱、课程包、训练计划。
 * 买的是“某乐团某赛季”的使用授权，文件带水印码；未成年人购买要家长同意。创作者在创作中心上架、看销售和结算。
 */
import type { ResponseData } from '@xmarching/api-types';

export type MarketItem = ResponseData<'/api/v1/market/items', 'get'>['items'][number];
export type License = ResponseData<'/api/v1/me/licenses', 'get'>['items'][number];
export type Creator = ResponseData<'/api/v1/studio/creators', 'get'>['items'][number];

export const KIND: Record<MarketItem['kind'], string> = {
  DRILL: '队形',
  TIMELINE_3D: '3D 时间轴',
  COORDINATE_SHEET: '坐标表',
  SCORE: '乐谱',
  COURSE_PACK: '课程包',
  TRAINING_PLAN: '训练计划',
};

export const ITEM_STATUS: Record<MarketItem['status'], string> = {
  DRAFT: '草稿',
  PENDING_REVIEW: '审核中',
  PUBLISHED: '已上架',
  OFFLINE: '已下架',
};

export const LICENSE_STATUS: Record<License['status'], string> = {
  PENDING_PAYMENT: '待付款',
  ACTIVE: '可使用',
  REVOKED: '已撤销',
};
