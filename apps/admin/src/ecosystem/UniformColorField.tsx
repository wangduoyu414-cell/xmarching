import { CheckOutlined, UndoOutlined } from '@ant-design/icons';
import { isUniformColor, stageLabel, uniformHex, type StageRole } from '@xmarching/timeline';
import { Button, ColorPicker, ConfigProvider, Input, Typography } from 'antd';
import { useState } from 'react';
import { useI18n } from '../i18n';
import { uniformInputHex } from './timeline-editor-model';

const palette = [
  [uniformHex('PERCUSSION'), '朱红', 'Vermilion'],
  [uniformHex('BRASS'), '藤黄', 'Gamboge'],
  ['#2E8B57', '石绿', 'Green'],
  [uniformHex('PIT'), '青碧', 'Teal'],
  [uniformHex('GUARD'), '石青', 'Blue'],
  [uniformHex('WOODWIND'), '紫藤', 'Wisteria'],
  [uniformHex('MARCHER'), '灰蓝', 'Slate blue'],
  ['#1A3A5C', '藏青', 'Navy'],
  [uniformHex('CONDUCTOR'), '象牙白', 'Ivory'],
] as const;

type Props = {
  role: StageRole;
  seat?: string;
  override: unknown;
  sectionSize: number;
  change: (value: string | undefined, sameSection?: boolean) => void;
};

export function UniformColorField({ role, seat, override, sectionSize, change }: Props) {
  const { pick, locale } = useI18n();
  const { componentDisabled: disabled } = ConfigProvider.useConfig();
  const current = uniformHex(role, override);
  const [input, setInput] = useState<string>();
  const [picker, setPicker] = useState<string>();
  const valid = input === undefined || !!uniformInputHex(input);
  // 保留输入原文和光标位置。每个合法的六位值都立刻写入草稿，失焦时显示规范化后的值。
  function typeHex(text: string) {
    if (disabled) return;
    setInput(text);
    const hex = uniformInputHex(text);
    if (hex && hex !== override) change(hex);
  }
  function apply(value: string | undefined) {
    if (disabled || (value !== undefined && !isUniformColor(value))) return;
    setPicker(undefined);
    setInput(undefined);
    if (value !== override) change(value);
  }
  return (
    <section className="xm-uniform xm-tl-stack" aria-label={pick(['制服主色', 'Uniform color'])}>
      <div className="xm-uniform-heading">
        <Typography.Text strong>{pick(['制服主色', 'Uniform color'])}</Typography.Text>
        <Button
          type="link"
          icon={<UndoOutlined />}
          disabled={disabled || override === undefined}
          onClick={() => apply(undefined)}
        >
          {pick(['恢复角色默认色', 'Reset to role default'])}
        </Button>
      </div>
      <div className="xm-uniform-current">
        <span className="xm-uniform-sample" style={{ backgroundColor: current }} aria-hidden />
        <div>
          <Typography.Text>
            {seat && (
              <>
                {pick(['席位 ', 'Seat '])}
                {seat} ·{' '}
              </>
            )}
            {stageLabel(role, locale)} ·{' '}
            {isUniformColor(override) ? pick(['自定义', 'Custom']) : pick(['默认色', 'Default'])}
          </Typography.Text>
          <output>{current}</output>
        </div>
      </div>
      <div
        className="xm-uniform-presets"
        role="group"
        aria-label={pick(['预设配色', 'Preset colors'])}
      >
        {palette.map(([hex, zh, en]) => {
          const name = pick([zh, en]) + ' ' + hex;
          return (
            <button
              key={hex}
              type="button"
              title={name}
              aria-label={name}
              aria-pressed={hex === current}
              disabled={disabled}
              onClick={() => apply(hex)}
            >
              <span style={{ backgroundColor: hex }} aria-hidden>
                {hex === current && <CheckOutlined />}
              </span>
            </button>
          );
        })}
      </div>
      <div className="xm-uniform-input">
        <ColorPicker
          value={picker ?? current}
          disabledAlpha
          disabledFormat
          format="hex"
          onChange={(color) => setPicker(color.toHexString().toUpperCase())}
          onOpenChange={(open) => {
            if (!open) setPicker(undefined);
          }}
          onChangeComplete={(color) => apply(color.toHexString().toUpperCase())}
        >
          <Button>
            <span
              className="xm-uniform-chip"
              style={{ backgroundColor: picker ?? current }}
              aria-hidden
            />
            {pick(['选色', 'Pick color'])}
          </Button>
        </ColorPicker>
        <Input
          aria-label={pick(['十六进制色值', 'Hex color'])}
          spellCheck={false}
          prefix="#"
          value={input ?? current.slice(1)}
          status={valid ? undefined : 'error'}
          aria-invalid={!valid}
          onFocus={(e) => e.target.select()}
          onChange={(e) => typeHex(e.target.value.replace(/^#(?!#)/, ''))}
          onPaste={(e) => {
            const hex = uniformInputHex(e.clipboardData.getData('text'));
            if (hex) {
              e.preventDefault();
              typeHex(hex.slice(1));
            }
          }}
          onBlur={() => setInput(undefined)}
          onPressEnter={(e) => e.currentTarget.blur()}
          onKeyDown={(e) => {
            if (e.key === 'Escape') e.currentTarget.blur();
          }}
        />
      </div>
      {!valid && (
        <Typography.Text type="danger" role="alert">
          {pick([
            '请输入 6 位十六进制色值，如 1A3A5C。未填完整时保留原色。',
            'Enter six hex digits, e.g. 1A3A5C. Incomplete input keeps the previous color.',
          ])}
        </Typography.Text>
      )}
      {sectionSize > 1 && (
        <div className="xm-uniform-batch">
          <Button
            disabled={disabled || !valid}
            onClick={() => change(isUniformColor(override) ? current : undefined, true)}
          >
            {pick([
              '应用到同声部（' + sectionSize + ' 人）',
              'Apply to section (' + sectionSize + ' players)',
            ])}
          </Button>
          <Typography.Text type="secondary">
            {pick(['包含当前席位', 'Includes this seat'])}
          </Typography.Text>
        </div>
      )}
    </section>
  );
}
