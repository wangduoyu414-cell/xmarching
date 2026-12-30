import { BizException } from '../../common/errors/biz.exception';
import type { Prisma } from '../../generated/prisma/client';
import type { ImportResultErrorDto } from './result.dto';

export const IMPORT_MESSAGES = {
  CELL_TYPE: 'Formula, hyperlink and rich text cells are not supported',
  DIVISION: 'Unknown or invalid event division',
  TEAM_ID: 'Use a 26-character team ID',
  TEAM_MISSING: 'Team not found',
  PLACE: 'Place must be a positive integer',
  SCORE: 'Total score must be 0 to 999.999 with at most three decimal places',
  CAPTIONS: 'Use a JSON array of unique captions with localized names and valid scores',
  AWARD: 'Use a supported award category',
  AWARD_LABEL: 'Use a plain award label or a JSON object of translations',
  LOCALE: 'Use a configured language for caption names and award labels',
  DUPLICATE: 'Duplicate team in this worksheet division',
  LIMIT: 'A result list allows at most 5000 entries',
  PROGRAMME: 'Invalid programme reference for this team or season',
};
type Issue = keyof typeof IMPORT_MESSAGES;

export class ImportRowError extends Error {
  constructor(readonly issue: Issue) {
    super(IMPORT_MESSAGES[issue]);
  }
}

export function readImportJson(value: unknown, issue: 'CAPTIONS' | 'AWARD_LABEL'): unknown {
  try {
    return JSON.parse(String(value));
  } catch (error) {
    if (error instanceof SyntaxError) throw new ImportRowError(issue);
    throw error;
  }
}

export function fieldIssue(field: string): Issue {
  switch (field.split('.')[0]) {
    case 'divisionCode':
      return 'DIVISION';
    case 'teamId':
      return 'TEAM_ID';
    case 'place':
      return 'PLACE';
    case 'totalScore':
      return 'SCORE';
    case 'award':
      return 'AWARD';
    case 'awardLabel':
      return 'AWARD_LABEL';
    case 'captions':
      return 'CAPTIONS';
    default:
      return 'PROGRAMME';
  }
}

function entry(row: number, code: Issue): ImportResultErrorDto {
  return { row, code, message: IMPORT_MESSAGES[code] };
}

export function rowError(row: number, error: unknown) {
  if (error instanceof ImportRowError) return entry(row, error.issue);
  if (error instanceof BizException) {
    if (error.code === 'LOCALE_NOT_SUPPORTED') return entry(row, 'LOCALE');
    if (error.code === 'VALIDATION_FAILED') {
      const field = Array.isArray(error.details) ? error.details[0]?.field : '';
      return entry(row, field === 'teamId' ? 'TEAM_MISSING' : fieldIssue(field ?? ''));
    }
  }
  throw error;
}

export async function latestImport(
  tx: Prisma.TransactionClient,
  eventId: string,
  revision: string,
  operatorId?: string,
) {
  const log = await tx.auditLog.findFirst({
    where: {
      resourceType: 'event_results',
      resourceId: eventId,
      action: 'event_results.import',
      ...(operatorId ? { adminId: operatorId } : {}),
    },
    select: { id: true, createdAt: true, after: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  const data = log?.after;
  if (!log || !data || typeof data !== 'object' || Array.isArray(data)) return;
  const { resultRevision, imported, issues } = data;
  if (
    resultRevision !== revision ||
    typeof imported !== 'number' ||
    !Number.isSafeInteger(imported) ||
    imported < 0 ||
    !Array.isArray(issues) ||
    imported + issues.length > 5000
  )
    return;
  const errors: ImportResultErrorDto[] = [];
  for (const item of issues) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return;
    const { row, issue } = item;
    if (
      typeof row !== 'number' ||
      !Number.isSafeInteger(row) ||
      row < 2 ||
      row > 5001 ||
      typeof issue !== 'string' ||
      !Object.hasOwn(IMPORT_MESSAGES, issue)
    )
      return;
    errors.push(entry(row, issue as Issue));
  }
  return {
    receiptId: log.id,
    resultRevision: revision,
    createdAt: log.createdAt,
    imported,
    errors,
  };
}
