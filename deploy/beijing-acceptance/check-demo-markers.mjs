#!/usr/bin/env node
/**
 * D2-S. Only SELECT public records from server/prisma/schema.prisma:
 * courses, lessons, seasons, events, articles (including training activities),
 * teams, shows, works, organizations, community_posts (public community_spaces
 * and active users), opportunities, market_items, camps and platform live_sessions.
 * Excludes private team posts, drafts, deleted content and private account fields.
 * Run with DATABASE_URL or --env-file. Only table, id and title are printed.
 */
import { isMain, jsonField, oneLine, runCheck, textField } from './read-only-check.mjs';

const MARKER =
  /[（(]\s*演示(?:草稿)?\s*[）)]|第\s*5\s*批|来自设计稿的开发示例|开发演示站点|\(demo\)|development sample/i;

export function hasDemoMarker(value) {
  const data = jsonField(value);
  if (typeof data === 'string') return MARKER.test(data);
  if (!data || typeof data !== 'object') return false;
  return Object.values(data).some(hasDemoMarker);
}

export async function checkDemoMarkers(select, log = console.log) {
  let count = 0;
  function scan(table, rows) {
    for (const { id, title, ...content } of rows) {
      if (!hasDemoMarker(title) && !hasDemoMarker(content)) continue;
      count++;
      log([table, oneLine(id), oneLine(textField(title) || '（无标题）')].join(' · '));
    }
  }
  scan(
    'courses',
    await select`
    SELECT id,title,summary,description,learning_system FROM courses
    WHERE status='PUBLISHED' AND deleted_at IS NULL AND published_at<=UTC_TIMESTAMP(3)
    ORDER BY id`,
  );
  scan(
    'lessons',
    await select`
    SELECT l.id,l.title,l.summary,l.tips,l.mistakes FROM lessons l
    JOIN courses c ON c.id=l.course_id
    WHERE l.deleted_at IS NULL AND c.status='PUBLISHED' AND c.deleted_at IS NULL
      AND c.published_at<=UTC_TIMESTAMP(3) ORDER BY l.id`,
  );
  scan(
    'seasons',
    await select`
    SELECT id,name AS title,notice,schedule_note FROM seasons
    WHERE status='PUBLISHED' AND deleted_at IS NULL ORDER BY id`,
  );
  scan(
    'events',
    await select`
    SELECT e.id,e.name AS title,e.summary,e.description,e.venue,e.notes FROM events e
    JOIN seasons s ON s.id=e.season_id AND s.status='PUBLISHED' AND s.deleted_at IS NULL
    WHERE e.status IN ('PUBLISHED','ARCHIVED') AND e.deleted_at IS NULL
      AND e.published_at<=UTC_TIMESTAMP(3) ORDER BY e.id`,
  );
  scan(
    'articles',
    await select`
    SELECT id,title,summary,content,activity FROM articles
    WHERE status='PUBLISHED' AND deleted_at IS NULL AND published_at<=UTC_TIMESTAMP(3)
    ORDER BY id`,
  );
  scan(
    'teams',
    await select`
    SELECT id,name AS title,intro FROM teams
    WHERE status='PUBLISHED' AND deleted_at IS NULL AND merged_into_id IS NULL ORDER BY id`,
  );
  scan(
    'shows',
    await select`
    SELECT sh.id,sh.title,sh.theme,sh.description FROM shows sh
    JOIN teams t ON t.id=sh.team_id AND t.status='PUBLISHED' AND t.deleted_at IS NULL AND t.merged_into_id IS NULL
    JOIN seasons s ON s.id=sh.season_id AND s.status='PUBLISHED' AND s.deleted_at IS NULL
    WHERE sh.status='PUBLISHED' AND sh.deleted_at IS NULL AND sh.merged_into_id IS NULL
    ORDER BY sh.id`,
  );
  scan(
    'works',
    await select`
    SELECT w.id,w.title,w.description FROM works w
    JOIN seasons s ON s.id=w.season_id AND s.status='PUBLISHED' AND s.deleted_at IS NULL
    WHERE w.status='PUBLISHED' AND w.deleted_at IS NULL AND w.published_at<=UTC_TIMESTAMP(3)
    ORDER BY w.id`,
  );
  scan(
    'organizations',
    await select`
    SELECT id,name AS title,intro FROM organizations WHERE status='PUBLISHED'
      AND deleted_at IS NULL AND merged_into_id IS NULL ORDER BY id`,
  );
  scan(
    'community_posts',
    await select`
    SELECT p.id,p.title,p.body,p.structured FROM community_posts p
    JOIN community_spaces s ON s.id=p.space_id AND s.tier='PUBLIC' AND s.status='ACTIVE'
    JOIN users u ON u.id=p.author_user_id AND u.status='ACTIVE'
    WHERE p.visibility='PUBLIC' AND p.status='PUBLISHED' ORDER BY p.id`,
  );
  scan(
    'opportunities',
    await select`
    SELECT id,title,description,requirements FROM opportunities
    WHERE status='OPEN' AND deadline>UTC_TIMESTAMP(3) AND type IN ('BAND_RECRUIT','AUDITION_CAMP')
    ORDER BY id`,
  );
  scan(
    'market_items',
    await select`
    SELECT id,title,description FROM market_items WHERE status='PUBLISHED' ORDER BY id`,
  );
  scan(
    'camps',
    await select`
    SELECT id,title,term FROM camps WHERE status='OPEN' ORDER BY id`,
  );
  scan(
    'live_sessions',
    await select`
    SELECT id,title FROM live_sessions
    WHERE scope_type='PLATFORM' AND status IN ('SCHEDULED','LIVE','REPLAY_READY') ORDER BY id`,
  );
  log('公开内容演示标记命中 ' + count + ' 条。');
  return count ? 1 : 0;
}

if (isMain(import.meta.url)) process.exitCode = await runCheck(checkDemoMarkers);
