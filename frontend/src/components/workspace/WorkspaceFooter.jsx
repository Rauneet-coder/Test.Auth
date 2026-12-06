import Icon from '../Icon';

export default function WorkspaceFooter({ onGuide }) {
  return <footer className="workspace-footer"><button type="button" onClick={onGuide}><Icon name="code" size={17}/>Open API reference</button></footer>;
}
