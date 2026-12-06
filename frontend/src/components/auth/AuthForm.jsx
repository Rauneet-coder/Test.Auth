import { useEffect, useId, useRef, useState } from "react";
import "./auth.css";
import AuthField from "./AuthField";
import ModeTabs from "./ModeTabs";
import PasswordChecklist from "./PasswordChecklist";
import OtpField from "./OtpField";
import FormNotice from "./FormNotice";
import ModeLinks from "./ModeLinks";
import { validateForm } from "../../lib/formValidation";
import { getAction } from "../../lib/workspace";

const EMPTY_ERRORS = {};
const headings = {
  login: ["Sign in to Aith", "Use the email and password for your verified account."],
  register: ["Create your account", "Use an email address where you can receive a verification code."],
  verify: ["Verify your email", "Enter the six-digit code from your verification email."],
};

export default function AuthForm(props) {
  const formId = useId();
  const mode = props.mode || "login";
  const previousMode = useRef(mode);
  useEffect(() => {
    if (previousMode.current !== mode && (mode === "verify" || previousMode.current === "verify")) {
      document.getElementById(`${formId}-title`)?.focus();
    }
    previousMode.current = mode;
  }, [formId, mode]);
  return (
    <section className="auth-form-panel" aria-labelledby={`${formId}-title`}>
      {mode !== "verify" && <ModeTabs mode={mode} onModeChange={props.onModeChange} disabled={!!props.busy} idPrefix={`${formId}-tab`} panelId={`${formId}-panel`} />}
      <AuthFormContent key={mode} {...props} mode={mode} formId={formId} />
    </section>
  );
}

function AuthFormContent({ formId, mode = "login", onModeChange, fields = {}, onFieldChange, busy = "", notice, errors = EMPTY_ERRORS, onSubmit, onDismissNotice }) {
  const fieldRefs = useRef({});
  const [clientErrors, setClientErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const checkCapsLock = (event) => setCapsLock(!!event.getModifierState?.("CapsLock"));
  // A new server response makes its errors relevant again, without an effect.
  const [edits, setEdits] = useState({ errors, fields: {} });
  const editedFields = edits.errors === errors ? edits.fields : EMPTY_ERRORS;
  const handleSubmit = (event) => {
    if (busy) { event.preventDefault(); return; }
    const nextErrors = validateForm(mode, fields);
    setClientErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      event.preventDefault();
      const order = mode === "register" ? ["username", "email", "password"] : mode === "verify" ? ["email", "otp"] : ["email", "password"];
      const firstInvalid = order.find((name) => nextErrors[name]);
      requestAnimationFrame(() => fieldRefs.current[firstInvalid]?.focus());
      return;
    }
    if (onSubmit) onSubmit(event);
    else event.preventDefault();
  };
  const updateField = (name, value) => {
    if (notice) onDismissNotice?.();
    onFieldChange(name, value);
    setClientErrors((previous) => ({ ...previous, [name]: "" }));
    setEdits((previous) => ({ errors, fields: { ...(previous.errors === errors ? previous.fields : {}), [name]: true } }));
  };
  const action = mode === "verify" ? "verifyEmail" : mode;
  const ownPending = busy === action;
  const pendingLabel = mode === "register" ? "Creating account…" : mode === "verify" ? "Verifying email…" : "Signing in…";
  const [title, description] = headings[mode];
  const field = (name, label, type = "text") => (
    <AuthField key={name} id={`${formId}-${name}`} name={name} label={label} type={name === "password" && showPassword ? "text" : type}
      trailing={name === "password" && <button className="auth-password-toggle" type="button" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} disabled={!!busy} onClick={() => setShowPassword((previous) => !previous)}>{showPassword ? "Hide" : "Show"}</button>}
      inputRef={(element) => { fieldRefs.current[name] = element; }}
      error={clientErrors[name] || (!editedFields[name] && errors[name]) || undefined}
      value={fields[name] || ""} onChange={(event) => updateField(name, event.target.value)} required disabled={!!busy}
      autoComplete={name === "password" ? (mode === "register" ? "new-password" : "current-password") : name === "otp" ? "one-time-code" : name}
      autoCapitalize="none" autoCorrect="off" spellCheck={false}
      placeholder={name === "email" ? "you@example.com" : undefined}
      onKeyDown={name === "password" ? checkCapsLock : undefined}
      onKeyUp={name === "password" ? checkCapsLock : undefined}
      onBlur={name === "password" ? () => setCapsLock(false) : undefined}
      maxLength={name === "username" ? 30 : name === "otp" ? 6 : undefined}
      inputMode={name === "otp" ? "numeric" : name === "email" ? "email" : undefined}
      hint={name === "username" ? "Choose a username between 3 and 30 characters." : undefined} />
  );
  return (
    <div id={`${formId}-panel`} role={mode === "verify" ? undefined : "tabpanel"} aria-labelledby={mode === "verify" ? `${formId}-title` : `${formId}-tab-${mode}`}>
      <div className="auth-form-heading">
        <h2 id={`${formId}-title`} tabIndex={-1}>{title}</h2>
        <p>{description}</p>
      </div>
      <form className="auth-form" method="post" action={getAction(action).path} onSubmit={handleSubmit} noValidate aria-busy={!!busy}>
        <FormNotice notice={notice} onDismiss={onDismissNotice} />
        {Object.values(clientErrors).some(Boolean) && <p className="auth-sr-only" role="alert">Check the highlighted fields and try again.</p>}
        {mode === "verify" && <div className="auth-verification-guide">
          <p>Verifying <strong>{fields.email || "your email address"}</strong></p>
          <span>Codes expire after 5 minutes. Check your spam or junk folder if you don’t see the email.</span>
        </div>}
        {mode === "register" && field("username", "Username")}
        {field("email", "Email address", "email")}
        {mode === "verify" ? <OtpField id={`${formId}-otp`} value={fields.otp || ""} onChange={(value) => updateField("otp", value)} inputRef={(element) => { fieldRefs.current.otp = element; }} error={clientErrors.otp || (!editedFields.otp && errors.otp) || undefined} disabled={!!busy} /> : field("password", "Password", "password")}
        {mode !== "verify" && capsLock && <p className="auth-caps-hint" role="status">Caps Lock is on. Passwords are case-sensitive.</p>}
        {mode === "register" && <PasswordChecklist value={fields.password || ""} />}
        <button className="auth-submit" type="submit" disabled={!!busy}>
          {busy && <span className="auth-spinner" aria-hidden="true" />}
          {busy ? (ownPending ? pendingLabel : "Request in progress…") : mode === "register" ? "Create account" : mode === "verify" ? "Verify email" : "Sign in"}
        </button>
      </form>
      <ModeLinks mode={mode} onModeChange={onModeChange} disabled={!!busy} />
      </div>
  );
}
