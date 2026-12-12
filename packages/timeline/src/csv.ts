/**
 * XM_TIMELINE_V1 与队形坐标 CSV 的互转（B8 第 1 步）。
 *
 * CSV 列固定为 `performer_id,section,set_id,set_counts,x,y`：
 * - `x,y` 单位为米，原点在场地中心，x 向右、y 正方向指向看台（与 3D 舞台一致）；
 * - `set_counts` 是从上一个 set 走到本 set 用几拍（本段拍数），第一个 set 写 0；
 *   时间轴里的 `sets[].count` 是到位时的绝对拍号，导出时作差、导入时累加。
 * 转换结果是原始 JSON 对象，能被 `parseTimelineV1` 解析；
 * 每名队员在每个 set 拍号上的采样位置正好是 CSV 给的点位。
 */
import type { TimelineV1 } from './index';

export const CSV_COLUMNS = ['performer_id', 'section', 'set_id', 'set_counts', 'x', 'y'] as const;

export interface CsvTimelineMeta {
  bpm?: number;
  meter?: string;
  avatar?: string;
  lesson?: string;
  field?: { width: number; depth: number; unit?: string };
}

export class CsvFormatError extends Error {
  /** 出错的 CSV 行号（从 1 数，表头是第 1 行）；与行无关的错误为 undefined */
  readonly line?: number;

  constructor(message: string, line?: number) {
    super(line === undefined ? message : `第 ${line} 行：${message}`);
    this.name = 'CsvFormatError';
    this.line = line;
  }
}

/** 把数字写成 CSV 里的样子：整数就写整数，最多 4 位小数（0.5715 米的“一步”不能丢），-0 写 0 */
function formatNumber(value: number): string {
  if (Object.is(value, -0)) return '0';
  return Number(value.toFixed(4)).toString();
}

function escapeField(field: string): string {
  return /[",\n\r]/.test(field) ? `"${field.replace(/"/g, '""')}"` : field;
}

/** 逐字符拆 CSV 记录，带引号的字段可以含逗号和换行；返回每条记录的起始行号 */
function parseRows(csv: string): { fields: string[]; line: number }[] {
  const rows: { fields: string[]; line: number }[] = [];
  let fields: string[] = [];
  let field = '';
  let inQuotes = false;
  let line = 1;
  let rowLine = 1;
  let sawAny = false;
  const pushField = () => {
    fields.push(field);
    field = '';
  };
  const pushRow = () => {
    pushField();
    rows.push({ fields, line: rowLine });
    fields = [];
    sawAny = true;
  };
  for (let i = 0; i < csv.length; i += 1) {
    const ch = csv[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (csv[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\n') line += 1;
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      if (field === '') {
        inQuotes = true;
      } else {
        field += ch;
      }
      sawAny = true;
    } else if (ch === ',') {
      pushField();
      sawAny = true;
    } else if (ch === '\r') {
      // 忽略，回车换行按一个换行处理
    } else if (ch === '\n') {
      pushRow();
      line += 1;
      rowLine = line;
    } else {
      field += ch;
      sawAny = true;
    }
  }
  if (inQuotes) throw new CsvFormatError('引号没有闭合', rowLine);
  if (sawAny || fields.length > 0 || field !== '') pushRow();
  return rows.filter((row) => !(row.fields.length === 1 && row.fields[0]!.trim() === ''));
}

export function csvToTimeline(csv: string, meta: CsvTimelineMeta = {}): Record<string, unknown> {
  const bpm = meta.bpm ?? 100;
  if (!(bpm >= 20 && bpm <= 300)) throw new CsvFormatError('速度应在 20–300 拍每分钟之间');
  const field = {
    width: meta.field?.width ?? 24,
    depth: meta.field?.depth ?? 16,
    unit: meta.field?.unit ?? 'm',
  };
  if (!(field.width > 0) || !(field.depth > 0)) throw new CsvFormatError('场地宽和高都要大于 0');

  const rows = parseRows(csv.replace(/^\uFEFF/, ''));
  if (rows.length === 0)
    throw new CsvFormatError(`CSV 是空的，缺少表头 ${CSV_COLUMNS.join(',')}`, 1);
  const header = rows[0]!.fields.map((f) => f.trim());
  if (header.length !== CSV_COLUMNS.length || CSV_COLUMNS.some((col, i) => header[i] !== col))
    throw new CsvFormatError(
      `表头应为 ${CSV_COLUMNS.join(',')}，实际为 ${rows[0]!.fields.join(',') || '(空)'}`,
      1,
    );

  const setOrder: string[] = [];
  const setBeats = new Map<string, number>();
  const setFirstLine = new Map<string, number>();
  const performerOrder: string[] = [];
  const performerSection = new Map<string, string>();
  const positions = new Map<string, Map<string, [number, number]>>();
  const seen = new Set<string>();

  for (const row of rows.slice(1)) {
    const { line } = row;
    if (row.fields.length !== CSV_COLUMNS.length)
      throw new CsvFormatError(
        `应有 ${CSV_COLUMNS.length} 列，实际有 ${row.fields.length} 列`,
        line,
      );
    const [performerId, section, setId, countsText, xText, yText] = row.fields.map((f) =>
      f.trim(),
    ) as [string, string, string, string, string, string];
    if (!performerId) throw new CsvFormatError('performer_id 是空的', line);
    if (!section) throw new CsvFormatError('section 是空的', line);
    if (!setId) throw new CsvFormatError('set_id 是空的', line);
    if (!/^-?\d+$/.test(countsText))
      throw new CsvFormatError(`set_counts 应是整数，实际为 ${countsText || '(空)'}`, line);
    const counts = Number(countsText);
    const x = Number(xText);
    const y = Number(yText);
    if (xText === '' || !Number.isFinite(x))
      throw new CsvFormatError(`x 应是数字，实际为 ${xText || '(空)'}`, line);
    if (yText === '' || !Number.isFinite(y))
      throw new CsvFormatError(`y 应是数字，实际为 ${yText || '(空)'}`, line);
    if (Math.abs(x) > field.width / 2 + 1e-9 || Math.abs(y) > field.depth / 2 + 1e-9)
      throw new CsvFormatError(`坐标 (${x}, ${y}) 超出场地 ${field.width}×${field.depth} 米`, line);

    const lastSet = setOrder.at(-1);
    if (lastSet !== setId && setBeats.has(setId))
      throw new CsvFormatError(
        `set ${setId} 在第 ${setFirstLine.get(setId)} 行已经出现过，同一 set 的行要写在一起`,
        line,
      );
    if (!setBeats.has(setId)) {
      setOrder.push(setId);
      setBeats.set(setId, counts);
      setFirstLine.set(setId, line);
    } else if (setBeats.get(setId) !== counts) {
      throw new CsvFormatError(
        `set ${setId} 的 set_counts 写了 ${setBeats.get(setId)} 和 ${counts} 两个值，同一 set 必须一致`,
        line,
      );
    }

    const knownSection = performerSection.get(performerId);
    if (knownSection === undefined) {
      performerOrder.push(performerId);
      performerSection.set(performerId, section);
      positions.set(performerId, new Map());
    } else if (knownSection !== section) {
      throw new CsvFormatError(
        `队员 ${performerId} 的 section 前面写 ${knownSection}，这里写 ${section}`,
        line,
      );
    }
    const key = `${performerId}\u0000${setId}`;
    if (seen.has(key)) throw new CsvFormatError(`队员 ${performerId} 在 set ${setId} 里重复`, line);
    seen.add(key);
    positions.get(performerId)!.set(setId, [x, y]);
  }

  if (performerOrder.length === 0) throw new CsvFormatError('只有表头，没有队员行', 1);

  const sets: { id: string; count: number }[] = [];
  let cumulative = 0;
  setOrder.forEach((setId, index) => {
    const beats = setBeats.get(setId)!;
    const firstLine = setFirstLine.get(setId)!;
    if (index === 0) {
      if (beats !== 0)
        throw new CsvFormatError(
          `第一个 set ${setId} 的 set_counts 应为 0，实际为 ${beats}`,
          firstLine,
        );
    } else if (beats <= 0) {
      throw new CsvFormatError(
        `set ${setId} 的 set_counts 应大于 0，实际为 ${beats}；本段拍数不大于 0 会和上一个 set 拍号重复`,
        firstLine,
      );
    }
    cumulative += beats;
    sets.push({ id: setId, count: cumulative });
  });

  const totalBeats = cumulative;
  const segments = [
    {
      from: 0,
      to: Math.max(1, totalBeats),
      type: 'exercise',
      id: 'march_in_place',
    },
  ];
  const performers = performerOrder.map((id) => ({
    id,
    section: performerSection.get(id)!,
    positions: Object.fromEntries(positions.get(id)!),
    // 新转换的队员不写动作，播放器按原地踏步走（与编辑器约定一致）
    actions: [] as { from: number; to: number; clip: string }[],
  }));

  return {
    ...(meta.lesson ? { lesson: meta.lesson } : {}),
    bpm,
    meter: meta.meter ?? '4/4',
    avatar: meta.avatar ?? 'drummer-01',
    field,
    sets,
    segments,
    tracks: { performers },
  };
}

export function timelineToCsv(timeline: TimelineV1): string {
  const sets = [...timeline.sets].sort((a, b) => a.count - b.count);
  const beatsOf = sets.map((set, index) => {
    if (index === 0) return 0;
    const beats = set.count - sets[index - 1]!.count;
    if (!Number.isInteger(beats) || beats <= 0)
      throw new CsvFormatError(
        `set ${set.id} 的拍号 ${set.count} 与上一个 set 相同或相差不是整数拍，CSV 的本段拍数写不出来`,
      );
    return beats;
  });

  const lines = [CSV_COLUMNS.join(',')];
  sets.forEach((set, index) => {
    for (const performer of timeline.performers) {
      const pos = performer.positions[set.id];
      if (!pos) continue;
      lines.push(
        [
          performer.id,
          performer.section,
          set.id,
          String(beatsOf[index]),
          formatNumber(pos[0]),
          formatNumber(pos[1]),
        ]
          .map(escapeField)
          .join(','),
      );
    }
  });
  return lines.join('\n') + '\n';
}
