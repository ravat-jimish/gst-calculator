import type { ReactNode } from "react";
import { Brand } from "./shell";
import packageInfo from "../package.json";

export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <main className="auth-page">
      <div className="auth-card">
        <header className="auth-brand">
          <Brand />
        </header>
        <section className="auth-content" aria-labelledby="auth-heading">
          {children}
        </section>
      </div>
      <footer className="auth-version">Version {packageInfo.version}</footer>
    </main>
  );
}
