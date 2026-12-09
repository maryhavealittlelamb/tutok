import { useEffect, useState } from "react";
import { disableNotify, enableNotify } from "../notify.js";
import { currentSubscription, disablePush, enablePush, loadPushOptions, sendTest } from "../push.js";

// An opt-in, per-device switch for the "daily goal reached" notification.
// With push set up on the server it works even when Tutok is closed. Without it, only while Tutok is open.
export default function NotifyToggle({ enabled, onChange }) {
  const [message, setMessage] = useState("");
  const [note, setNote] = useState("");
  const [push, setPush] = useState(null); // null while checking, else { available, publicKey }
  const [pushOn, setPushOn] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    loadPushOptions()
      .then(async (o) => {
        if (!alive) return;
        setPush(o);
        if (o.available) {
          const on = !!(await currentSubscription());
          if (alive) setPushOn(on);
        }
      })
      .catch(() => alive && setPush({ available: false }));
    return () => {
      alive = false;
    };
  }, []);

  const usingPush = !!push?.available;
  const checked = usingPush ? pushOn : enabled;

  async function toggle(e) {
    setMessage("");
    setNote("");
    const want = e.target.checked;
    setBusy(true);
    try {
      if (usingPush) {
        if (want) {
          const result = await enablePush(push.publicKey);
          if (result !== "granted") return setMessage("Notifications are blocked for this site. Allow them in your browser settings, then try again.");
          disableNotify(); // the server sends it now, so the in-page one stays off
          setPushOn(true);
          onChange(true);
        } else {
          await disablePush();
          setPushOn(false);
          onChange(false);
        }
        return;
      }
      if (!want) {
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
    } catch (err) {
      setMessage(err.message || "Couldn't change notifications. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setMessage("");
    setNote("");
    try {
      await sendTest();
      setNote("Test sent. It should appear in a few seconds.");
    } catch (err) {
      setMessage(err.message);
    }
  }

  return (
    <div className="notify">
      <label>
        <input type="checkbox" checked={checked} disabled={busy || push === null} onChange={toggle} />
        <span>Notify me when I reach my daily goal</span>
      </label>
      {push && (
        <p className="hint notify-hint">
          {usingPush
            ? "Works even when Tutok is closed. This setting is only for this device."
            : "Only works while Tutok is open. This setting is only for this device."}
        </p>
      )}
      {usingPush && pushOn && (
        <button className="link" type="button" onClick={test}>
          Send a test notification
        </button>
      )}
      {note && <p className="hint" role="status">{note}</p>}
      {message && <p className="error" role="alert">{message}</p>}
    </div>
  );
}
