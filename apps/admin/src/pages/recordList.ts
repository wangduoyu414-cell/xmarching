import type { ProColumns } from '@ant-design/pro-components';
import './record-list.css';

export function recordColumns<T>(columns: ProColumns<T>[], primary: string): ProColumns<T>[] {
  return columns.map((column) => ({
    ...column,
    onCell: () => ({
      className:
        column.dataIndex === primary
          ? 'record-heading'
          : column.valueType === 'option'
            ? 'record-actions'
            : 'record-value',
      'data-label': typeof column.title === 'string' ? column.title : '',
    }),
  }));
}
