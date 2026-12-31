"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Download } from "lucide-react";
import { appPath } from "@/lib/app-path";
import "./install.css";

type InstallEvent = Event & {
  prompt: () => Promise<{ outcome: "accepted" | "dismissed" }>;
};

const InstallContext = createContext({
  installed: false,
  native: false,
  show: (_trigger: HTMLElement) => {},
});

function instructions() {
  const { userAgent, maxTouchPoints } = navigator;
  if (
    /iPhone|iPad|iPod/.test(userAgent) ||
    (/Macintosh/.test(userAgent) && maxTouchPoints > 1)
  ) {
    return "Open LekhaVahi in Safari. Tap Share (or More, then Share), choose Add to Home Screen, turn on Open as Web App if shown, then tap Add.";
  }
  if (/Android/.test(userAgent)) {
    return "In Chrome, open the browser menu, choose Add to home screen, then select Install if offered.";
  }
  if (
    /Macintosh/.test(userAgent) &&
    /Safari/.test(userAgent) &&
    !/Chrome|Chromium|Edg|Firefox|OPR/.test(userAgent)
  ) {
    return "In Safari, choose File → Add to Dock, then click Add.";
  }
  return "In Chrome or Edge, look for the install icon in the address bar or open the browser menu and look for Install LekhaVahi.";
}

export function InstallProvider({ children }: { children: ReactNode }) {
  const [installed, setInstalled] = useState(false);
  const [native, setNative] = useState(false);
  const [guide, setGuide] = useState("");
  const pending = useRef<InstallEvent | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const display = window.matchMedia("(display-mode: standalone)");
    const syncDisplay = () =>
      setInstalled(
        display.matches ||
          Boolean(
            (navigator as Navigator & { standalone?: boolean }).standalone,
          ),
      );
    const capture = (event: Event) => {
      event.preventDefault();
      pending.current = event as InstallEvent;
      setNative(true);
    };
    const complete = () => {
      pending.current = null;
      setNative(false);
      setInstalled(true);
    };

    syncDisplay();
    display.addEventListener("change", syncDisplay);
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", complete);
    if (
      process.env.NODE_ENV === "production" &&
      window.isSecureContext &&
      "serviceWorker" in navigator
    ) {
      void navigator.serviceWorker
        .register(appPath("/pwa-worker.js"), { scope: appPath("/") })
        .catch((error: unknown) => {
          console.warn(
            "LekhaVahi offline fallback could not be registered",
            error,
          );
        });
    }

    return () => {
      display.removeEventListener("change", syncDisplay);
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", complete);
    };
  }, []);

  function show(trigger: HTMLElement) {
    function openGuide() {
      returnFocus.current = trigger;
      setGuide(instructions());
      dialog.current?.showModal();
    }

    const event = pending.current;
    if (!event) {
      openGuide();
      return;
    }
    pending.current = null;
    setNative(false);
    void event
      .prompt()
      .then(({ outcome }) => {
        if (outcome === "accepted") setInstalled(true);
      })
      .catch(openGuide);
  }

  return (
    <InstallContext.Provider value={{ installed, native, show }}>
      {children}
      <dialog
        ref={dialog}
        className="install-guide panel"
        aria-labelledby="install-guide-title"
        onClose={() => returnFocus.current?.focus()}
      >
        <h2 id="install-guide-title">Install LekhaVahi</h2>
        <p>{guide}</p>
        <form method="dialog">
          <button type="submit">Done</button>
        </form>
      </dialog>
    </InstallContext.Provider>
  );
}

export function InstallAction({ iconOnly }: { iconOnly?: boolean }) {
  const { installed, native, show } = useContext(InstallContext);
  if (installed) return null;
  const title = native || iconOnly ? "Install LekhaVahi" : "How to install";
  return (
    <button
      type="button"
      className={
        iconOnly ? "icon-button header-install-button" : "home-link secondary"
      }
      aria-haspopup={native ? undefined : "dialog"}
      onClick={(event) => show(event.currentTarget)}
    >
      <Download aria-hidden />{" "}
      {iconOnly ? <span className="action-tooltip">{title}</span> : title}
    </button>
  );
}

export function InstallSettings() {
  const { installed } = useContext(InstallContext);
  return (
    <section className="panel install-panel">
      <div>
        <h2>Install LekhaVahi</h2>
        <p>
          {installed
            ? "LekhaVahi is installed."
            : "Open LekhaVahi from your home screen or desktop."}
        </p>
      </div>
      <InstallAction />
    </section>
  );
}

const seenKey = "pwa.dashboard.visited";
const dismissedKey = "pwa.install.dismissedUntil";

export function InstallInvitation() {
  const { installed } = useContext(InstallContext);
  const [visible, setVisible] = useState(false);
  const checked = useRef(false);

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    try {
      setVisible(
        localStorage.getItem(seenKey) === "1" &&
          Number(localStorage.getItem(dismissedKey)) <= Date.now(),
      );
      localStorage.setItem(seenKey, "1");
    } catch {
      // The permanent install actions also work with browser storage disabled.
    }
  }, []);

  if (!visible || installed) return null;
  return (
    <aside className="panel install-panel" aria-label="LekhaVahi installation">
      <div>
        <h2>Install LekhaVahi</h2>
        <p>Open your workspace from your home screen or desktop.</p>
      </div>
      <div className="install-actions">
        <button
          type="button"
          className="home-link secondary"
          onClick={() => {
            setVisible(false);
            try {
              localStorage.setItem(
                dismissedKey,
                String(Date.now() + 14 * 24 * 60 * 60 * 1000),
              );
            } catch {
              // Dismiss for this visit when browser storage is unavailable.
            }
          }}
        >
          Later
        </button>
        <InstallAction />
      </div>
    </aside>
  );
}
