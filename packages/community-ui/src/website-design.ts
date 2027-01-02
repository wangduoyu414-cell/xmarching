export const homeOrders = {
  season: ['review', 'news', 'education'],
  news: ['news', 'review', 'education'],
  education: ['education', 'news', 'review'],
} as const;
export function homeOrder(value?: string) {
  return value === 'news' || value === 'education' ? homeOrders[value] : homeOrders.season;
}
export type DesignOption = { value: string; label: readonly [string, string] };
const presets: Record<string, DesignOption[]> = {
  'design.palette': [
    { value: 'stadium', label: ['看台蓝', 'Stadium blue'] },
    { value: 'pine', label: ['松柏绿', 'Pine green'] },
    { value: 'indigo', label: ['靛青紫', 'Indigo'] },
  ],
  'design.corners': [
    { value: 'standard', label: ['小圆角', 'Subtle'] },
    { value: 'square', label: ['直角', 'Square'] },
    { value: 'soft', label: ['大圆角', 'Soft'] },
  ],
  'design.homeOrder': [
    { value: 'season', label: ['赛季回顾 → 新闻 → 教育', 'Season → News → Education'] },
    { value: 'news', label: ['新闻 → 赛季回顾 → 教育', 'News → Season → Education'] },
    { value: 'education', label: ['教育 → 新闻 → 赛季回顾', 'Education → News → Season'] },
  ],
};
export function designOptions(slot: string) {
  return Object.hasOwn(presets, slot) ? presets[slot] : undefined;
}
export function designChoice(slot: string, value?: string) {
  const options = designOptions(slot);
  return options?.find((item) => item.value === value) ?? options?.[0];
}
