import { useState } from "react";
import { disableNotify, enableNotify } from "../notify.js";

// An opt-in, per-device switch. It only fires while Tutok is open in a tab or installed app.
export default function NotifyToggle({ enabled, onChange }) {
  const [message, setMessage] = useState("");

  async function toggle(e) {
    setMessage("");
    if (!e.target.checked) {
      disableNotify();
      onChange(false);
      return;
    }
    const result = await enableNotify();
    if (result === "granted") onChange(true);
    else {
      onChange(false);
      setMessage("Notifications are blocked for this site. Allow them in your browser settings, then try again.");
    }
  }

  return (
    <div className="notify">
      <label>
        <input type="checkbox" checked={enabled} onChange={toggle} />
        <span>Notify me when I reach my daily goal</span>
      </label>
      {message && <p className="error" role="alert">{message}</p>}
    </div>
  );
}
