import { privacyPath, termsPath } from "../lib/legal";

export function LegalAgreement() {
  return <label className="checkbox legal-agreement">
    <input type="checkbox" name="legalAgreement" required />
    <span>I agree to the <a href={termsPath} target="_blank" rel="noopener noreferrer">Terms and Conditions</a> and acknowledge the <a href={privacyPath} target="_blank" rel="noopener noreferrer">Privacy Policy</a>.</span>
  </label>;
}
