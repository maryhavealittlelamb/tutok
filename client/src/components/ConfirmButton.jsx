import { useEffect, useState } from "react";

// A button that asks for a second tap before doing something you can't undo.
// (Browsers block confirm() inside embedded pages, and a second tap is friendlier anyway.)
export default function ConfirmButton({ children, confirmText = "Tap again to confirm", onConfirm, className = "chipbtn", ariaLabel }) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return undefined;
    const id = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(id);
  }, [armed]);

  return (
    <button
      type="button"
      className={`${className}${armed ? " danger" : ""}`}
      aria-label={armed ? confirmText : ariaLabel}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onConfirm();
        } else {
          setArmed(true);
        }
      }}
    >
      {armed ? confirmText : children}
    </button>
  );
}
