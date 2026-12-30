import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Schemas } from '@xmarching/api-types';
import { uploadFile } from '../../content/content';
import { request } from '../model';
import type { ResultWorkspace } from './workspace';

type DraftAction =
  | { kind: 'import'; file: File; expectedRevision: string }
  | { kind: 'discard'; expectedRevision: string };

export function useResultWorkspace(
  id: string,
  operatorId: string | undefined,
  canWrite: boolean,
  locale: string,
) {
  const cache = useQueryClient();
  const queryKey = ['desk', 'results', id];
  const eventKey = ['desk', 'result-event', id, operatorId];
  const event = useQuery({
    queryKey: eventKey,
    queryFn: () => request<Schemas['AdminEventDto']>('get', 'events/{id}', { keys: { id } }),
  });
  const query = useQuery({
    queryKey: [...queryKey, operatorId, canWrite, locale],
    queryFn: () =>
      request<ResultWorkspace>('get', 'events/{id}/results/workspace', { keys: { id } }),
  });
  const refresh = async () => {
    await Promise.all([
      cache.invalidateQueries({ queryKey }),
      cache.invalidateQueries({ queryKey: eventKey }),
    ]);
  };
  const draft = useMutation({
    mutationFn: async (action: DraftAction) => {
      const { expectedRevision } = action;
      if (action.kind === 'discard') {
        await request('post', 'events/{id}/results/discard', {
          keys: { id },
          body: { expectedRevision },
        });
        return null;
      }
      // Retain the revision from file selection, even if the workspace refetches during upload.
      const file = await uploadFile(action.file, 'RESULT_IMPORT');
      return request<Schemas['ImportResultsResultDto']>('post', 'events/{id}/results/import', {
        keys: { id },
        body: { fileId: file.id, expectedRevision },
      });
    },
    onSettled: refresh,
  });
  return { query, event, draft, refresh };
}
