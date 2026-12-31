import { publicMetadata } from "../../lib/seo";
import { LegalContact, LegalPage } from "../legal-page";

export const metadata = publicMetadata(
  "/terms-and-conditions",
  "Terms and Conditions",
  "Read the terms for using LekhaVahi to manage registrations, record invoices, and review GST estimates.",
);

export default function TermsAndConditions() {
  return (
    <LegalPage title="Terms and Conditions" currentPath="/terms-and-conditions">
      <p>
        These terms apply when you use LekhaVahi to record sales and purchases,
        store invoices, and review GST estimates.
      </p>
      <section>
        <h2>Your account</h2>
        <p>
          Keep your credentials and verification codes secure. Use LekhaVahi
          only for businesses and records you are authorised to manage. Provide
          accurate account and business details and contact the operator if you
          suspect unauthorised access.
        </p>
      </section>
      <section>
        <h2>Your records</h2>
        <p>
          Only upload invoices and other information you have permission to
          process. You retain your rights in the records you provide and
          authorise LekhaVahi to process them to operate the service. Keep
          copies of original invoices and any records you need for compliance.
        </p>
      </section>
      <section>
        <h2>GST calculations and reports</h2>
        <p>
          LekhaVahi produces estimates from the information you enter and
          review. Check extracted invoice fields, tax rates, input tax credit
          eligibility, and totals against the original records and the GST
          portal before filing or paying. LekhaVahi does not file returns or
          make payments on your behalf.
        </p>
      </section>
      <section>
        <h2>Acceptable use</h2>
        <p>
          Do not access another account without permission, interfere with the
          service, or upload malicious files. The operator may restrict access
          if needed to protect users, comply with law, or respond to misuse.
        </p>
      </section>
      <section>
        <h2>Changes and contact</h2>
        <p>
          The operator may update these terms and will publish the revised
          version here with an effective date. <LegalContact />
        </p>
      </section>
    </LegalPage>
  );
}
