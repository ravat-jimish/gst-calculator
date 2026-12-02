import Link from "next/link";
import { privacyPath, termsPath } from "../lib/legal";

export function LegalAgreement() {
  return <label className="checkbox legal-agreement">
    <input type="checkbox" name="legalAgreement" required />
    <span>I agree to the <Link href={termsPath} target="_blank" rel="noopener noreferrer">Terms and Conditions</Link> and acknowledge the <Link href={privacyPath} target="_blank" rel="noopener noreferrer">Privacy Policy</Link>.</span>
  </label>;
}
