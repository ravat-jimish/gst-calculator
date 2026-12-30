import { BookOpenText, IndianRupee, ReceiptIndianRupee } from "lucide-react";

export function LedgerBackdrop() {
  return (
    <div className="ledger-backdrop" aria-hidden="true">
      <IndianRupee className="ledger-backdrop-rupee" strokeWidth={1} />
      <BookOpenText className="ledger-backdrop-ledger" strokeWidth={1} />
      <ReceiptIndianRupee className="ledger-backdrop-receipt" strokeWidth={1} />
    </div>
  );
}
