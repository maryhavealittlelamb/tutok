import { useState } from "react";
import Icon from "./Icon.jsx";

// A password field with a button that shows or hides what you typed.
export default function PasswordInput({ id, value, onChange, autoComplete, required = true, placeholder }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="pw">
      <span className="field-icon" aria-hidden="true">
        <Icon name="lock" size={17} />
      </span>
      <input
        id={id}
        type={shown ? "text" : "password"}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        autoCapitalize="none"
        spellCheck="false"
        required={required}
        placeholder={placeholder}
      />
      <button
        type="button"
        className="pw-toggle"
        aria-label={shown ? "Hide password" : "Show password"}
        aria-pressed={shown}
        onClick={() => setShown((v) => !v)}
      >
        <Icon name={shown ? "eye-off" : "eye"} size={18} />
      </button>
    </div>
  );
}
