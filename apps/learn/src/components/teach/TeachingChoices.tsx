import type { WorkScope } from '@/lib/teach';

export function TeachingChoices({
  scopes,
  onPick,
}: {
  scopes: WorkScope[];
  onPick: (scope: WorkScope) => void;
}) {
  return (
    <section className="mx-4 mt-4">
      <h2 className="text-base font-semibold">请重新选择乐团或学习营</h2>
      <p className="mt-2 text-sm text-muted">
        {scopes.length
          ? '请从当前账号有权管理的范围中选择。'
          : '当前账号没有可用的教学范围，请联系管理员。'}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {scopes.map((scope) => (
          <button
            key={scope.type + ':' + scope.id}
            type="button"
            onClick={() => onPick(scope)}
            className="btn btn-ghost"
          >
            {scope.type === 'CAMP' ? '学习营' : '乐团'} · {scope.name}
          </button>
        ))}
      </div>
    </section>
  );
}
