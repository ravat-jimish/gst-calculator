import { Spinner } from "@/app/loading-indicator";

export default function Loading() {
  return (
    <section className="admin-card admin-loading" aria-busy="true">
      <p role="status" className="loading-label">
        <Spinner /> Loading data…
      </p>
      <div className="admin-loading-rows" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </div>
    </section>
  );
}
