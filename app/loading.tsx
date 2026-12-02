import { Spinner } from "./loading-indicator";

export default function Loading() {
  return <main className="page-loading container">
    <div className="page-loading-card">
      <span className="loading-label" role="status"><Spinner />Loading GST Ledger…</span>
    </div>
  </main>;
}
