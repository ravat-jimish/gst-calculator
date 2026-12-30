import Link from "next/link";
import { privacyPath, termsPath } from "../lib/legal";

export function LegalAgreement() {
  return (
    <label className="checkbox legal-agreement">
      <input type="checkbox" name="legalAgreement" required />
      <span>
        I agree to the{" "}
        <Link
          href={termsPath}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Terms and Conditions"
        >
          Terms
        </Link>{" "}
        &amp;{" "}
        <Link href={privacyPath} target="_blank" rel="noopener noreferrer">
          Privacy Policy
        </Link>
        .
      </span>
    </label>
  );
}
