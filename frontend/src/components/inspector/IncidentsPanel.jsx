import { useEffect, useId, useRef, useState } from 'react';
import { incidentsApi } from '../../services/api.js';
import InspectorIcon from './InspectorIcon';
import './incidents.css';

const eventLabels = {
  password_rejected: 'Password rejected',
  sign_in_succeeded: 'Sign-in succeeded',
};

const followUpLabels = {
  confirm_sign_in: 'Confirm whether you recognize the successful sign-in.',
  review_active_sessions: 'Review your active sessions.',
  review_nearby_activity: 'Review sign-in activity around this time.',
};

const statusMessages = {
  queued: 'Report queued.',
  running: 'Generating the report…',
  failed: 'The report could not be generated. You can try again.',
  complete: 'Report ready.',
};

const incidentTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const eventTime = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' });
const isProcessing = (incident) => incident.status === 'queued' || incident.status === 'running';

function Incident({ incident, onExplain, analysisEnabled, submitting }) {
  const timeline = useRef(null);
  const { analysis } = incident;
  const canExplain = analysisEnabled && (incident.status === 'ready' || incident.status === 'failed');

  function showEvidence(id) {
    const event = timeline.current?.querySelector(`[data-evidence="${id}"]`);
    event?.focus();
  }

  return (
    <article className="incident">
      <h3>Repeated failures before sign-in</h3>
      <time dateTime={incident.occurredAt}>{incidentTime.format(new Date(incident.occurredAt))}</time>
      <ol className="incident-timeline" aria-label="Evidence timeline" ref={timeline}>
        {incident.evidence.map(event => (
          <li key={event.id} tabIndex={-1} data-evidence={event.id}>
            <code>{event.id}</code>
            <span>{eventLabels[event.kind]}</span>
            <time dateTime={event.occurredAt}>{eventTime.format(new Date(event.occurredAt))}</time>
          </li>
        ))}
      </ol>
      <div className="incident-actions">
        {canExplain && <button type="button" className="inspector-button" disabled={Boolean(submitting)} onClick={() => onExplain(incident.id)}>
          {incident.status === 'failed' ? 'Retry explanation' : 'Explain incident'}
        </button>}
        <span role="status">{submitting === incident.id ? 'Requesting a report…' : statusMessages[incident.status]}</span>
      </div>
      {analysis && (
        <div className="incident-report">
          <h4>AI explanation</h4>
          <p>{analysis.observation.text}</p>
          <div className="incident-citations" aria-label="Cited timeline events">
            {analysis.observation.evidenceIds.map(id => (
              <button type="button" key={id} onClick={() => showEvidence(id)} aria-label={`Show event ${id}`}>{id}</button>
            ))}
          </div>
          <h4>What’s uncertain</h4>
          <p>{analysis.uncertainty}</p>
          <h4>Suggested checks</h4>
          <ul>{analysis.checks.map(check => <li key={check}>{followUpLabels[check]}</li>)}</ul>
        </div>
      )}
    </article>
  );
}

export default function IncidentsPanel({ signedIn, onSignIn }) {
  const titleId = useId();
  const [snapshot, setSnapshot] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [explainError, setExplainError] = useState('');
  const [submitting, setSubmitting] = useState('');
  const [refreshCount, setRefreshCount] = useState(0);
  const explanationRequest = useRef(null);
  useEffect(() => () => explanationRequest.current?.abort(), []);

  useEffect(() => {
    if (!signedIn) return;
    const controller = new AbortController();
    let timer;

    async function loadIncidents() {
      try {
        const data = await incidentsApi.list(controller.signal);
        if (controller.signal.aborted) return;
        setSnapshot(data);
        setLoadError('');
        if (data.analysisEnabled && data.incidents.some(isProcessing)) {
          timer = window.setTimeout(loadIncidents, 2_500);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error.response?.status === 401) setSnapshot(null);
        setLoadError(error.message);
      }
    }

    void loadIncidents();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [refreshCount, signedIn]);

  async function explain(id) {
    if (explanationRequest.current) return;
    const controller = new AbortController();
    explanationRequest.current = controller;
    setSubmitting(id);
    setExplainError('');
    try {
      await incidentsApi.explain(id, controller.signal);
      if (!controller.signal.aborted) setRefreshCount(count => count + 1);
    } catch (error) {
      if (!controller.signal.aborted) {
        setExplainError(error.message);
        if (error.response?.status === 401) setSnapshot(null);
      }
    } finally {
      explanationRequest.current = null;
      if (!controller.signal.aborted) setSubmitting('');
    }
  }

  return (
    <section className="inspector-card incidents-panel" aria-labelledby={titleId}>
      <header className="inspector-card-heading">
        <h2 id={titleId}><InspectorIcon name="activity" size={17}/>Sign-in incidents</h2>
        {signedIn && <button type="button" className="inspector-button" onClick={() => setRefreshCount(count => count + 1)}>Refresh incidents</button>}
      </header>
      {!signedIn && <div className="incidents-signed-out">
        <p>Sign in to review flagged activity on your account.</p>
        <button type="button" className="inspector-button" onClick={onSignIn}>Go to sign in</button>
      </div>}
      {signedIn && !snapshot && !loadError && !explainError && <p role="status">Loading incidents…</p>}
      {loadError && <p className="incident-error" role="alert">{loadError}</p>}
      {explainError && <p className="incident-error" role="alert">{explainError}</p>}
      {signedIn && snapshot && <>
        <p>Flags a sign-in after at least {snapshot.rule.failureThreshold} consecutive rejected passwords within {snapshot.rule.windowMinutes} minutes.</p>
        {!snapshot.analysisEnabled && snapshot.incidents.length > 0 && <p>AI explanations are disabled on this server. The evidence timeline is available below.</p>}
        {snapshot.incidents.length === 0 && <p>No sign-in incidents in the last seven days.</p>}
        {snapshot.incidents.map(incident => <Incident key={incident.id} incident={incident} analysisEnabled={snapshot.analysisEnabled} onExplain={explain} submitting={submitting}/>)}
      </>}
    </section>
  );
}
