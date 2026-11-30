/**
 * 地区（ISO 3166-2:CN 省级代码）。发布机会、需求单时从 `GET /regions` 选已开通的省份；
 * 显示时把代码换成名称，不认识的原样不显示。
 */
import { useQuery } from '@tanstack/react-query';
import { api, call } from './client';

/** 已开通的省级地区（后台启用了哪些就是哪些） */
export function useRegions() {
  return useQuery({
    queryKey: ['regions'],
    queryFn: () => call(() => api.GET('/api/v1/regions')),
    staleTime: 30 * 60_000,
  });
}
export const PROVINCES: [code: string, name: string][] = [
  ['CN-BJ', '北京'],
  ['CN-TJ', '天津'],
  ['CN-HE', '河北'],
  ['CN-SX', '山西'],
  ['CN-NM', '内蒙古'],
  ['CN-LN', '辽宁'],
  ['CN-JL', '吉林'],
  ['CN-HL', '黑龙江'],
  ['CN-SH', '上海'],
  ['CN-JS', '江苏'],
  ['CN-ZJ', '浙江'],
  ['CN-AH', '安徽'],
  ['CN-FJ', '福建'],
  ['CN-JX', '江西'],
  ['CN-SD', '山东'],
  ['CN-HA', '河南'],
  ['CN-HB', '湖北'],
  ['CN-HN', '湖南'],
  ['CN-GD', '广东'],
  ['CN-GX', '广西'],
  ['CN-HI', '海南'],
  ['CN-CQ', '重庆'],
  ['CN-SC', '四川'],
  ['CN-GZ', '贵州'],
  ['CN-YN', '云南'],
  ['CN-XZ', '西藏'],
  ['CN-SN', '陕西'],
  ['CN-GS', '甘肃'],
  ['CN-QH', '青海'],
  ['CN-NX', '宁夏'],
  ['CN-XJ', '新疆'],
  ['CN-HK', '香港'],
  ['CN-MO', '澳门'],
  ['CN-TW', '台湾'],
];
const NAME = new Map(PROVINCES);

export function regionName(code: string | null | undefined): string {
  return (code && NAME.get(code.toUpperCase())) || '';
}
