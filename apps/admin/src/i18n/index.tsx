// 用 ES 模块版本：antd/locale/* 是 CommonJS 转发文件，在 Vite 里默认导入取不到语言包
import enUS from 'antd/es/locale/en_US';
import zhCN from 'antd/es/locale/zh_CN';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { en } from './en';
import { zh } from './zh-CN';

/** 后台界面只提供简体中文和英文（协作文档 §2.2） */
export type AdminLocale = 'zh-CN' | 'en';
export type MessageKey = keyof typeof zh;
export type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string;

const dictionaries: Record<AdminLocale, Record<MessageKey, string>> = { 'zh-CN': zh, en };
const STORAGE_KEY = 'xm_admin_locale';

/** 英文界面尚未翻译完成，默认关闭；仅 VITE_ADMIN_ENABLE_EN=true 时显示英文切换 */
export const ADMIN_EN_ENABLED = import.meta.env.VITE_ADMIN_ENABLE_EN === 'true';

function readStoredLocale(): AdminLocale {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    // 英文开关关闭时，已存的英文偏好回到中文，不报错
    if (stored === 'zh-CN' || (stored === 'en' && ADMIN_EN_ENABLED)) return stored;
  } catch {
    // 无痕模式等情况下读不到，用默认语言
  }
  return 'zh-CN';
}

let current: AdminLocale = readStoredLocale();
applyLocale(current);

/** 请求封装用它设置 Accept-Language，让后端的错误提示和界面语言一致 */
export function getLocale(): AdminLocale {
  return current;
}

function applyLocale(locale: AdminLocale) {
  current = locale;
  dayjs.locale(locale === 'zh-CN' ? 'zh-cn' : 'en');
  document.documentElement.lang = locale;
}

export function translate(
  locale: AdminLocale,
  key: MessageKey,
  vars?: Record<string, string | number>,
): string {
  let text = dictionaries[locale][key];
  for (const [name, value] of Object.entries(vars ?? {})) {
    text = text.replaceAll(`{${name}}`, String(value));
  }
  return text;
}

/** 双语短文案（菜单、权限名等）：[简体中文, English] */
export type Bilingual = readonly [string, string];

interface I18nValue {
  locale: AdminLocale;
  setLocale: (locale: AdminLocale) => void;
  t: Translate;
  pick: (text: Bilingual) => string;
  antdLocale: typeof zhCN;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<AdminLocale>(current);
  const setLocale = useCallback((next: AdminLocale) => {
    const target = next === 'en' && !ADMIN_EN_ENABLED ? 'zh-CN' : next;
    applyLocale(target);
    try {
      localStorage.setItem(STORAGE_KEY, target);
    } catch {
      // 记不住也不影响本次切换
    }
    setLocaleState(target);
  }, []);
  const value = useMemo<I18nValue>(
    () => ({
      locale,
      setLocale,
      t: (key, vars) => translate(locale, key, vars),
      pick: (text) => (locale === 'zh-CN' ? text[0] : text[1]),
      antdLocale: locale === 'zh-CN' ? zhCN : enUS,
    }),
    [locale, setLocale],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error('useI18n must be used inside I18nProvider');
  return value;
}
