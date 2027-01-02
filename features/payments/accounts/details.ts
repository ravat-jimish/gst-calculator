type Field = {
  key: string;
  label: string;
  maxLength: number;
  placeholder?: string;
};

export const detailFields: Record<string, Field[]> = {
  BANK: [
    { key: "bankName", label: "Bank name", maxLength: 100 },
    { key: "holderName", label: "Full account holder name", maxLength: 150 },
    { key: "accountNumber", label: "Account number", maxLength: 40 },
    {
      key: "ifsc",
      label: "IFSC code",
      maxLength: 11,
      placeholder: "ABCD0123456",
    },
    { key: "branch", label: "Branch name", maxLength: 100 },
  ],
  UPI: [
    { key: "upiId", label: "UPI ID", maxLength: 100, placeholder: "name@bank" },
  ],
  CASH: [
    { key: "location", label: "Cash location", maxLength: 100 },
    { key: "custodian", label: "Person responsible", maxLength: 100 },
  ],
  WALLET: [
    { key: "provider", label: "Wallet provider", maxLength: 100 },
    { key: "walletId", label: "Wallet ID or mobile number", maxLength: 100 },
  ],
  OTHER: [{ key: "description", label: "Account description", maxLength: 200 }],
};

export function parseDetails(kind: string, form: FormData) {
  const values: Record<string, string> = {};
  for (const field of detailFields[kind]) {
    const input = form.get(field.key);
    if (input === null) continue;
    if (typeof input !== "string" || input.length > field.maxLength)
      return "Check the " + field.label.toLowerCase() + ".";
    const value = input.trim();
    if (value) values[field.key] = value;
  }
  if (values.ifsc) {
    values.ifsc = values.ifsc.toUpperCase();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(values.ifsc))
      return "Enter a valid 11-character IFSC code or leave it blank.";
  }
  if (values.accountNumber) {
    values.accountNumber = values.accountNumber.replace(/[\s-]/g, "");
    if (!/^[A-Za-z0-9]+$/.test(values.accountNumber))
      return "Check the account number or leave it blank.";
  }
  if (
    values.upiId &&
    !/^[a-z0-9][a-z0-9._-]*@[a-z0-9][a-z0-9.-]*$/i.test(values.upiId)
  )
    return "Enter a UPI ID such as name@bank or leave it blank.";
  return values;
}

export function missingDetails(kind: string, details: Record<string, string>) {
  return (detailFields[kind] ?? [])
    .filter((field) => !details[field.key]?.trim())
    .map((field) => field.label);
}

export function upiPaymentUri(upiId: string, businessName: string) {
  return (
    "upi://pay?pa=" +
    encodeURIComponent(upiId) +
    "&pn=" +
    encodeURIComponent(businessName) +
    "&cu=INR"
  );
}
