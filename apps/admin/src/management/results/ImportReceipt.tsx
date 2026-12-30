import { useState } from 'react';
import {
  CheckCircleOutlined,
  DownloadOutlined,
  ExclamationCircleOutlined,
} from '@ant-design/icons';
import { Button, Pagination } from 'antd';
import { useI18n, type Bilingual } from '../../i18n';
import type { ResultWorkspace } from './workspace';

type Receipt = NonNullable<ResultWorkspace['lastImport']>;
type Issue = Receipt['errors'][number]['code'];
type Hint = [Bilingual, Bilingual];

const instructions: Record<Issue, Hint> = {
  TEAM_MISSING: [
    ['B · 队伍', 'B · Team'],
    ['未找到队伍。请核对队伍档案中的编号。', 'Team not found. Check the ID in the team profile.'],
  ],
  TEAM_ID: [
    ['B · 队伍', 'B · Team'],
    ['填写 26 位队伍编号，检查首尾空格。', 'Use a 26-character team ID without extra spaces.'],
  ],
  DUPLICATE: [
    ['A / B · 重复', 'A / B · Duplicate'],
    [
      '同组同队已采用首条有效成绩。请核对后只保留一条。',
      'The first valid entry was used. Keep one result per team and division.',
    ],
  ],
  DIVISION: [
    ['A · 组别', 'A · Division'],
    [
      '使用本场的组别代码。不分组时留空。',
      'Use an event division code or leave blank for the overall standings.',
    ],
  ],
  PLACE: [
    ['C · 名次', 'C · Place'],
    ['填写从 1 开始的整数。', 'Enter a whole number starting at 1.'],
  ],
  SCORE: [
    ['D · 总分', 'D · Score'],
    [
      '填写 0 至 999.999 的数字，最多保留三位小数。',
      'Enter a number from 0 to 999.999 with up to three decimal places.',
    ],
  ],
  CAPTIONS: [
    ['E · 分项成绩', 'E · Captions'],
    [
      '核对 JSON 数组中的分项代码、名称和分数。代码不可重复，无分项可留空。',
      'Check the JSON array for unique codes, translated names and scores. Leave blank if unused.',
    ],
  ],
  AWARD: [
    ['F · 奖项', 'F · Award'],
    [
      '选择 GOLD、SILVER、BRONZE、EXCELLENCE 或 SPECIAL，无奖项可留空。',
      'Use GOLD, SILVER, BRONZE, EXCELLENCE or SPECIAL, or leave blank.',
    ],
  ],
  AWARD_LABEL: [
    ['G · 奖项名称', 'G · Award label'],
    [
      '填写奖项名称，或使用包含多语言名称的 JSON 对象。',
      'Enter plain text or a JSON object with translated award labels.',
    ],
  ],
  LOCALE: [
    ['E / G · 语言', 'E / G · Language'],
    [
      '检查分项名称和奖项名称的语言代码，使用网站已配置的语言。',
      'Use configured language codes for captions and award labels.',
    ],
  ],
  CELL_TYPE: [
    ['单元格格式', 'Cell format'],
    [
      '将公式、链接或富文本转为纯文本或数值再导入。',
      'Paste formulas, links or rich text as plain text or numbers.',
    ],
  ],
  PROGRAMME: [
    ['关联节目', 'Programme'],
    [
      '核对队伍关联的节目档案和赛季。',
      'Check that the linked programme belongs to this team and season.',
    ],
  ],
  LIMIT: [
    ['成绩数量', 'Entry limit'],
    [
      '单场最多 5,000 条成绩，请先核对现有工作稿。',
      'A single event allows up to 5,000 results. Check the existing draft.',
    ],
  ],
};
const pageSize = 5;

export function ImportReceipt({
  receipt,
  title,
  stale,
}: {
  receipt: Receipt;
  title: string;
  stale?: boolean;
}) {
  const { pick, locale } = useI18n();
  const [page, setPage] = useState(1);
  const { imported, errors } = receipt;
  const count = errors.length;
  const empty = !imported && !count;
  const problem = ({ row, code }: Receipt['errors'][number]) => {
    const [field, fix] = instructions[code] ?? [
      ['格式问题', 'Invalid data'],
      ['对照模板核对本行。', 'Check this row against the template.'],
    ];
    return [String(row), pick(field), pick(fix)];
  };
  function download() {
    const rows = [
      [
        pick(['Excel 行号', 'Excel row']),
        pick(['字段', 'Field']),
        pick(['修正方法', 'How to fix']),
      ],
      ...errors.map(problem),
    ];
    const csv = rows
      .map((r) => r.map((v) => '"' + v.replaceAll('"', '""') + '"').join(','))
      .join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'result-issues-' + receipt.receiptId + '.csv';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className="result-receipt" data-warning={!!count || empty || !!stale}>
      <header>
        <div role="status">
          <div className="admin-meta">
            {title} · {receipt.receiptId.slice(-6)} ·{' '}
            {new Date(receipt.createdAt).toLocaleString(locale)}
          </div>
          <h3>
            {count || empty ? <ExclamationCircleOutlined /> : <CheckCircleOutlined />}
            {empty
              ? pick([
                  '表格中没有成绩行，工作稿未变',
                  'No result rows found. The draft is unchanged.',
                ])
              : pick([
                  `${imported} 行已导入工作稿，${count} 行待修正`,
                  `${imported} imported into the draft, ${count} to fix`,
                ])}
          </h3>
        </div>
        {count > 0 && (
          <Button icon={<DownloadOutlined aria-hidden />} onClick={download}>
            {pick(['下载错行清单', 'Download issues'])}
          </Button>
        )}
      </header>
      {stale ? (
        <p>
          {pick([
            '工作稿已更新。这份回执对应上传时的版本，重试前请先逐行比对最新成绩。',
            'The draft changed after this upload. Compare each row with the current results before retrying.',
          ])}
        </p>
      ) : (
        !count &&
        !empty && (
          <p>
            {pick([
              '本文件未发现错行。此前漏填或导入失败的成绩仍需另行核对。',
              'This file has no errors. Check earlier omissions and failed rows separately.',
            ])}
          </p>
        )
      )}
      {count > 0 && (
        <>
          <ol className="result-issues">
            {errors
              .slice((page - 1) * pageSize, page * pageSize)
              .map(problem)
              .map(([row, field, fix]) => (
                <li key={row}>
                  <b>{pick([`第 ${row} 行`, `Row ${row}`])}</b>
                  <strong>{field}</strong>
                  <span>{fix}</span>
                </li>
              ))}
          </ol>
          <footer>
            <span>
              {pick([
                '按原表行号修正，可只上传修正行。未列出的成绩保持不变。',
                'Fix the indicated Excel rows. You may upload just those rows. Other entries are kept.',
              ])}
            </span>
            {count > pageSize && (
              <Pagination
                simple
                current={page}
                onChange={setPage}
                total={count}
                pageSize={pageSize}
                showSizeChanger={false}
              />
            )}
          </footer>
        </>
      )}
    </section>
  );
}
