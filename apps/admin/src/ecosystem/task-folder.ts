import { watchLocalBatch, writeLocalBatch } from '../components/local-batch';
import { readSuggestion, type exportSelection } from './task-suggestions';

export { chooseTaskFolder, supportsTaskFolder } from '../components/local-batch';
type Batch = ReturnType<typeof exportSelection>;

export function writeBatch(parent: FileSystemDirectoryHandle, job: Batch) {
  return writeLocalBatch(parent, job, 'inbox.json');
}

export function watchBatch(
  folder: FileSystemDirectoryHandle,
  job: Batch,
  receive: (rows: number[]) => void,
  fail: (message: string) => void,
) {
  return watchLocalBatch(folder, job, 'selection.json', readSuggestion, receive, fail);
}
