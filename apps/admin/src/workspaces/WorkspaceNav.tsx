import { Link, useNavigate } from 'react-router';
import { useI18n } from '../i18n';
import { workspaceLabels as labels } from './search';
import type { Workspace } from './navigation';
import './workspace-nav.css';

export function WorkspaceNav({ workspace, active }: { workspace: Workspace; active: string }) {
  const { pick } = useI18n();
  const navigate = useNavigate();
  if (workspace.items.length < 2) return null;
  const title = pick(workspace.name);
  return (
    <nav aria-label={title} className="workspace-nav">
      <strong>{title}</strong>
      <div className="workspace-links">
        {workspace.items.map((item) => (
          <Link
            key={item.path}
            to={item.path}
            aria-current={active === item.path ? 'page' : undefined}
          >
            {pick(labels[item.path] ?? item.name)}
          </Link>
        ))}
      </div>
      <select aria-label={title} value={active} onChange={(event) => navigate(event.target.value)}>
        {workspace.items.map((item) => (
          <option value={item.path} key={item.path}>
            {pick(labels[item.path] ?? item.name)}
          </option>
        ))}
      </select>
    </nav>
  );
}
