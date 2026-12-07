export default function ModeLinks({ mode, onModeChange, disabled }) {
  return (
    <div className="auth-mode-links">
      {mode === "verify"
        ? <button type="button" onClick={() => onModeChange("login")} disabled={disabled}>Back to sign in</button>
        : <p>Have a verification code? <button type="button" onClick={() => onModeChange("verify")} disabled={disabled}>Verify your email</button></p>}
    </div>
  );
}
