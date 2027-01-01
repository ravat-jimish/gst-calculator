import Link from "next/link";
import type { PolicyConsentVersions } from "../lib/legal";

function versionLabel(version: string) {
  return version.startsWith("release:")
    ? `v${version.slice("release:".length)}`
    : version.slice("legacy:".length);
}

export function LegalAgreement({
  versions,
  termsHref,
  privacyHref,
  signup,
}: {
  versions: PolicyConsentVersions;
  termsHref: string;
  privacyHref: string;
  signup: boolean;
}) {
  return (
    <div className="legal-consent">
      <label className="checkbox legal-agreement">
        <input type="checkbox" name="termsAccepted" required />
        <span>
          I accept the{" "}
          <Link href={termsHref} target="_blank" rel="noopener noreferrer">
            Terms and Conditions
          </Link>{" "}
          ({versionLabel(versions.terms)}).
        </span>
      </label>
      <label className="checkbox legal-agreement">
        <input type="checkbox" name="privacyAcknowledged" required={signup} />
        <span>
          I acknowledge the{" "}
          <Link href={privacyHref} target="_blank" rel="noopener noreferrer">
            Privacy Policy
          </Link>{" "}
          ({versionLabel(versions.privacy)}).
        </span>
      </label>
      {signup && (
        <label className="checkbox legal-agreement">
          <input type="checkbox" name="analyticsConsent" />
          <span>
            Allow optional analytics for six months if introduced. This choice
            is optional and can be withdrawn from Settings.
          </span>
        </label>
      )}
    </div>
  );
}
