import { useState } from 'react';
import Icon from '../Icon';

const apiGuideEntries = [
  { action: 'register', title: 'Create an account', method: 'POST', path: '/register', description: 'Create an account and send a six-digit verification code by email.', body: '{ "username": "your-name", "email": "you@example.com", "password": "your-password" }', note: 'Passwords require 8+ characters, an uppercase letter, a number, and a symbol. Registration does not sign you in.' },
  { action: 'verifyEmail', title: 'Verify your email', method: 'POST', path: '/verify-email', description: 'Confirm your email address using the code in your inbox.', body: '{ "email": "you@example.com", "otp": "012345" }', note: 'Codes expire after five minutes. Keep any leading zeroes. There is currently no resend endpoint.' },
  { action: 'login', title: 'Sign in', method: 'POST', path: '/login', description: 'Sign in to a verified account and start a session.', body: '{ "email": "you@example.com", "password": "your-password" }', note: 'The access token stays in memory. The browser manages the HttpOnly refresh cookie.' },
  { action: 'getMe', title: 'Get your profile', method: 'GET', path: '/me', description: 'Check the identity associated with your current access token.', note: 'Requires an access token. A failed request while signed out is expected and appears in your activity.' },
  { action: 'refreshToken', title: 'Refresh your session', method: 'POST', path: '/refresh-token', description: 'Use your refresh cookie to obtain a new access token.', note: 'The playground then requests your profile to restore the signed-in identity. Refresh cookies rotate on use.' },
  { action: 'logout', title: 'Sign out', method: 'POST', path: '/logout', description: 'Revoke the current refresh session and clear its cookie.', note: 'The playground also clears its in-memory access token. Already-issued access tokens expire on their existing schedule.' },
  { action: 'logoutAll', title: 'Sign out on all devices', method: 'POST', path: '/logout-all', description: 'Revoke all refresh sessions belonging to your account.', note: 'Requires a valid refresh session. Other devices may retain their access token until it expires.' },
];

export default function ApiGuide({ onTry }) {
  const [query, setQuery] = useState('');
  const entries = apiGuideEntries.filter(entry => [entry.title, entry.method, entry.path, entry.description].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <section className="workspace-api-guide" aria-labelledby="api-guide-title">
      <div className="workspace-section-title">
        <span className="workspace-section-icon"><Icon name="code" size={19}/></span>
        <div>
          <h2 id="api-guide-title">Authentication endpoints</h2>
          <p className="workspace-guide-note">All routes start with <code>/api/auth</code>.</p>
        </div>
      </div>
      <search>
        <label className="workspace-guide-search">Find an endpoint
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search routes or actions…"/>
        </label>
      </search>
      <div className="workspace-endpoints">
        {entries.map(entry => (
          <details key={entry.action} className="workspace-endpoint">
            <summary>
              <span className={`workspace-method method-${entry.method.toLowerCase()}`}>{entry.method}</span>
              <code>{entry.path}</code>
              <span className="workspace-endpoint-title">{entry.title}</span>
              <Icon name="chevronDown" size={16}/>
            </summary>
            <div className="workspace-endpoint-body">
              <p>{entry.description}</p>
              {entry.body && <pre tabIndex={0} aria-label={`${entry.title} example request`}>{entry.body}</pre>}
              <p className="workspace-endpoint-note">{entry.note}</p>
              {['login', 'register', 'verifyEmail'].includes(entry.action) && <button type="button" className="workspace-text-link" onClick={() => onTry(entry.action === 'verifyEmail' ? 'verify' : entry.action)}>Try this flow</button>}
            </div>
          </details>
        ))}
        {entries.length === 0 && <div className="workspace-guide-empty">
          <div role="status"><strong>No matching endpoints</strong><p>Try “sign in”, “profile”, or a route name.</p></div>
          <button type="button" className="workspace-text-link" onClick={() => setQuery('')}>Clear search</button>
        </div>}
      </div>
    </section>
  );
}
