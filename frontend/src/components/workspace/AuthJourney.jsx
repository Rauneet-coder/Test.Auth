import Icon from '../Icon';
import { getAction } from '../../lib/workspace';

const basePath = '/api/auth';
const steps = [
  { mode: 'register', label: 'Create an account', icon: 'userPlus', ...getAction('register') },
  { mode: 'verify', label: 'Verify your email', icon: 'mail', ...getAction('verifyEmail') },
  { mode: 'login', label: 'Start a session', icon: 'shield', ...getAction('login') },
];

export default function AuthJourney({ mode, signedIn }) {
  return (
    <section className="workspace-flow" aria-labelledby="account-flow-title">
      <header className="workspace-flow-heading">
        <h2 id="account-flow-title">Account flow</h2>
        <p>Three steps from first request to active session.</p>
      </header>
      <ol className="workspace-journey" aria-labelledby="account-flow-title">
        {steps.map((step, index) => {
          const current = step.mode === mode;
          return (
            <li key={step.mode} aria-current={current ? 'step' : undefined}>
              <span className="workspace-flow-step" aria-hidden="true">{index + 1}</span>
              <div className="workspace-flow-node">
                <span className="workspace-flow-icon"><Icon name={step.icon} size={19}/></span>
                <div className="workspace-flow-node-copy">
                  <strong>{step.label}</strong>
                  <code>{step.method} {step.path.slice(basePath.length)}</code>
                </div>
                {current && <span className="workspace-flow-current" aria-hidden="true"/>}
              </div>
            </li>
          );
        })}
      </ol>
      <footer className="workspace-flow-footer">
        <span><Icon name="code" size={16}/><code>{basePath}</code></span>
        <span className={signedIn ? 'is-signed-in' : undefined}><i aria-hidden="true"/>{signedIn ? 'Session active' : 'Signed out'}</span>
      </footer>
    </section>
  );
}
