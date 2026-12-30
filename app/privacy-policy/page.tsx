import { publicMetadata } from "../../lib/seo";
import { LegalContact, LegalPage } from "../legal-page";

export const metadata = publicMetadata(
  "/privacy-policy",
  "Privacy Policy",
  "Learn how LekhaVahi handles account details, GST registrations, invoices, and uploaded PDFs.",
);

export default function PrivacyPolicy() {
  return (
    <LegalPage title="Privacy Policy" currentPath="/privacy-policy">
      <p>
        This policy explains how LekhaVahi handles information when you sign in,
        manage GST registrations, and record invoices.
      </p>
      <section>
        <h2>Information we handle</h2>
        <ul>
          <li>
            Account details you provide, such as your name, email address,
            mobile number, and optional profile details. We store password
            hashes and authentication records.
          </li>
          <li>
            Business and invoice information you enter, such as GSTINs,
            transaction dates, amounts, tax rates, names, and addresses.
          </li>
          <li>
            Invoice PDFs you choose to upload and the fields extracted from
            them. Invoices can contain personal or business information about
            other people.
          </li>
          <li>
            Session information, such as a session identifier, expiry, and IP
            address or browser details where available.
          </li>
          <li>
            The revision of the Terms and Conditions and Privacy Policy you
            accepted, the time of acceptance, and whether you used email or
            phone.
          </li>
        </ul>
      </section>
      <section>
        <h2>How we use it</h2>
        <p>
          We use this information to authenticate you, deliver verification and
          recovery messages, maintain your ledger, calculate GST estimates, and
          provide reports. We use an authentication cookie to keep you signed
          in.
        </p>
      </section>
      <section>
        <h2>Service providers</h2>
        <p>
          MiniMoth processes phone numbers for verification by WhatsApp or SMS.
          Resend processes email addresses and authentication messages.
          LekhaVahi extracts invoice text on the app server. When you save an
          attached PDF, the app stores it as an authenticated Cloudinary asset.
          Downloads require access to the related entry.
        </p>
      </section>
      <section>
        <h2>Retention and your choices</h2>
        <p>
          We keep account and ledger information to operate the service and
          where needed for legal obligations or dispute resolution. You can
          update eligible profile and business information in Settings. To ask
          about access, correction, deletion, withdrawal of consent where
          applicable, or to raise a privacy concern, contact the operator. Some
          information may need to be retained where required by law.
        </p>
      </section>
      <section>
        <h2>Contact</h2>
        <p>
          <LegalContact />
        </p>
      </section>
    </LegalPage>
  );
}
