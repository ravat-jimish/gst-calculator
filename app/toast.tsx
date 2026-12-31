"use client";

import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

type Tone = "success" | "error" | "info";
type Toast = { id: number; text: string; tone: Tone };
type ShowToast = (text: string, tone?: Tone) => void;
const ToastContext = createContext<ShowToast>(() => {});
const flashKey = "gst-ledger:toast";
const sessionMessages = {
  signedIn: "Signed in.",
  signedOut: "Signed out.",
};

export function flashSessionToast(event: keyof typeof sessionMessages) {
  try {
    sessionStorage.setItem(flashKey, event);
  } catch {
    // The session operation can finish with browser storage disabled.
  }
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast>();
  const nextId = useRef(0);
  const show = useCallback<ShowToast>((text, tone = "success") => {
    setToast({ id: ++nextId.current, text, tone });
  }, []);

  useEffect(() => {
    try {
      const event = sessionStorage.getItem(flashKey);
      sessionStorage.removeItem(flashKey);
      if (event && Object.hasOwn(sessionMessages, event)) {
        show(sessionMessages[event as keyof typeof sessionMessages]);
      }
    } catch {
      // Browser storage is optional.
    }
  }, [show]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(
      () => setToast(undefined),
      toast.tone === "error" ? 6500 : 4000,
    );
    return () => window.clearTimeout(timeout);
  }, [toast]);

  const Icon =
    toast?.tone === "error"
      ? CircleAlert
      : toast?.tone === "info"
        ? Info
        : CircleCheck;

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="visually-hidden" role="status">
        {toast?.text}
      </div>
      {toast && (
        <div className="toast" data-tone={toast.tone}>
          <Icon aria-hidden="true" />
          <span aria-hidden="true">{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(undefined)}
            aria-label="Dismiss notification"
          >
            <X aria-hidden="true" />
          </button>
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

export function useFeedbackText(tone: Tone, initial = "") {
  const show = useToast();
  const [text, setText] = useState(initial);
  return [
    text,
    (next: string) => {
      setText(next);
      if (next) show(next, tone);
    },
  ] as const;
}

export function useFeedbackMessage() {
  const show = useToast();
  const [message, setMessage] = useState<{ text: string; error: boolean }>();
  return [
    message,
    (next?: { text: string; error: boolean }) => {
      setMessage(next);
      if (next) show(next.text, next.error ? "error" : "success");
    },
  ] as const;
}
