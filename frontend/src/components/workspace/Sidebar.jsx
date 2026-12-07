import Brand from './Brand';
import Icon from '../Icon';
import { workspaceViews } from './navigation';

export default function Sidebar({ view, onNavigate, requestCount = 0, collapsed = false, onToggle }) {
  return (
    <aside className="workspace-sidebar" aria-label="Workspace sidebar">
      <div className="workspace-sidebar-brand">
        <Brand compact={collapsed}/>
        <button type="button" className="workspace-icon-button workspace-collapse-button" onClick={onToggle} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed}>
          <Icon name="collapse" size={18}/>
        </button>
      </div>
      <p className="workspace-nav-label">Workspace</p>
      <nav aria-label="Main navigation">
        {workspaceViews.map(item => (
          <button key={item.id} type="button" title={collapsed ? item.label : undefined} aria-label={collapsed ? item.label : undefined} className={`workspace-nav-item${view === item.id ? ' is-current' : ''}`} aria-current={view === item.id ? 'page' : undefined} onClick={() => onNavigate(item.id)}>
            <Icon name={item.icon} size={19}/><span>{item.label}</span>
            {item.id === 'activity' && requestCount > 0 && <span className="workspace-nav-count">{requestCount}</span>}
          </button>
        ))}
      </nav>
      <a className="workspace-source" href="https://github.com/Rauneet-coder/Test.Auth" target="_blank" rel="noreferrer" aria-label="View source on GitHub" title={collapsed ? 'View source' : undefined}>
        <Icon name="code" size={18}/><span>View source</span><Icon name="external" size={13}/>
      </a>
    </aside>
  );
}
