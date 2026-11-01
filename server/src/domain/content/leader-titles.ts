import { LEADER_POSITIONS } from './catalog.dto';
// Same order as the persisted LeaderPosition enum; editorial overrides take precedence.
const names: Record<string, readonly string[]> = {
  'zh-CN': ['主席', '副主席', '秘书长', '副秘书长', '理事', '其他'],
  'zh-TW': ['主席', '副主席', '秘書長', '副秘書長', '理事', '其他'],
  en: [
    'President',
    'Vice President',
    'Secretary General',
    'Deputy Secretary General',
    'Council Member',
    'Other',
  ],
  ja: ['会長', '副会長', '事務総長', '事務次長', '理事', 'その他'],
  ko: ['회장', '부회장', '사무총장', '사무부총장', '이사', '기타'],
  es: [
    'Presidente',
    'Vicepresidente',
    'Secretario general',
    'Secretario general adjunto',
    'Miembro del consejo',
    'Otro',
  ],
  fr: [
    'Président',
    'Vice-président',
    'Secrétaire général',
    'Secrétaire général adjoint',
    'Membre du conseil',
    'Autre',
  ],
  de: [
    'Präsident',
    'Vizepräsident',
    'Generalsekretär',
    'Stellvertretender Generalsekretär',
    'Vorstandsmitglied',
    'Sonstiges',
  ],
  ru: [
    'Президент',
    'Вице-президент',
    'Генеральный секретарь',
    'Заместитель генерального секретаря',
    'Член совета',
    'Другое',
  ],
  pt: [
    'Presidente',
    'Vice-presidente',
    'Secretário-geral',
    'Secretário-geral adjunto',
    'Membro do conselho',
    'Outro',
  ],
  it: [
    'Presidente',
    'Vicepresidente',
    'Segretario generale',
    'Vicesegretario generale',
    'Consigliere',
    'Altro',
  ],
  nl: [
    'Voorzitter',
    'Vicevoorzitter',
    'Secretaris-generaal',
    'Adjunct-secretaris-generaal',
    'Bestuurslid',
    'Overig',
  ],
  th: ['ประธาน', 'รองประธาน', 'เลขาธิการ', 'รองเลขาธิการ', 'กรรมการ', 'อื่น ๆ'],
  id: [
    'Ketua',
    'Wakil Ketua',
    'Sekretaris Jenderal',
    'Wakil Sekretaris Jenderal',
    'Anggota Dewan',
    'Lainnya',
  ],
};
export function leaderTitle(position: (typeof LEADER_POSITIONS)[number], lang: string) {
  return (names[lang] ?? names.en)[LEADER_POSITIONS.indexOf(position)];
}
