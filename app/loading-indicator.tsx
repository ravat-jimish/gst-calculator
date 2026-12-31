import type { ReactNode } from "react";

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

export function LoadingLabel({
  pending,
  label,
  children,
}: {
  pending: boolean;
  label: string;
  children: ReactNode;
}) {
  return (
    <span className={pending ? "loading-label" : undefined} role="status">
      {pending ? (
        <>
          <Spinner />
          {label}
        </>
      ) : (
        children
      )}
    </span>
  );
}
