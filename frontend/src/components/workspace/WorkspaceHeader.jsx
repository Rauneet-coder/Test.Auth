import Brand from './Brand';
import Icon from '../Icon';

export default function WorkspaceHeader({ onHelp, onMenu, menuOpen }) {
  return (
    <header className="workspace-header">
      <div className="workspace-header-inner">
        <div className="workspace-header-context">
          <button type="button" className="workspace-icon-button workspace-menu-button" aria-label="Open navigation" aria-expanded={menuOpen} aria-controls="workspace-mobile-navigation" onClick={onMenu}>
            <Icon name="menu"/>
          </button>
          <div className="workspace-header-brand"><Brand/></div>
          <span className="workspace-project-name"><Icon name="grid" size={16}/>Auth playground</span>
        </div>
        <div className="workspace-header-actions">
          <span className="workspace-environment">{import.meta.env.DEV ? 'Development' : 'Production build'}</span>
          <button type="button" className="workspace-quick-button" onClick={onHelp} aria-label="Open quick start guide">
            <Icon name="help" size={18}/><span>Quick start</span>
          </button>
        </div>
      </div>
    </header>
  );
}
