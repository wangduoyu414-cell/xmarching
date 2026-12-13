type Can = (permission: string) => boolean;

export const dailyAboutEditor = '/pages/ABOUT_INTRO?from=daily';
export const dailyAboutTab = '/content/daily?tab=page';

export function dailyTab(items: { key: string }[], requested: string | null, remembered: string) {
  const key = requested || remembered;
  return items.find((item) => item.key === key)?.key ?? items[0]?.key;
}

export function canOpenDailyAbout(can: Can) {
  return (
    can('editor:access') &&
    can('page:read') &&
    (can('page:write') ||
      can('page:publish') ||
      can('page:ABOUT_INTRO:write') ||
      can('page:ABOUT_INTRO:publish'))
  );
}

// The source selects between two fixed internal routes. Never navigate to a caller-supplied URL.
export function pageReturnPath(key: string, source: string | null, can: Can) {
  return key === 'ABOUT_INTRO' && source === 'daily' && canOpenDailyAbout(can)
    ? dailyAboutTab
    : '/pages';
}

export function hasArticleRevision(row: {
  status?: unknown;
  hasDraft?: unknown;
  deletedAt?: unknown;
}) {
  return row.status === 'PUBLISHED' && row.hasDraft === true && !row.deletedAt;
}
