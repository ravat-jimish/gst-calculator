export const heads = ["igst", "cgst", "state"] as const;
type Head = (typeof heads)[number];

export function emptyTax(): Record<Head, bigint> {
  return { igst: 0n, cgst: 0n, state: 0n };
}

export function decimalToHundredths(value: string): bigint | null {
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

export function invoiceAmounts(
  amount: bigint,
  rateBps: number,
  interstate: boolean,
  includesGst: boolean,
) {
  const rate = BigInt(rateBps);
  const numerator = amount * rate;
  // For an inclusive price, Rule 35 uses 100 plus the combined GST rate.
  const denominator = 10000n + (includesGst ? rate : 0n);
  const igst = interstate ? (numerator + denominator / 2n) / denominator : 0n;
  const half = interstate ? 0n : (numerator + denominator) / (2n * denominator);
  const tax = { igst, cgst: half, state: half };
  const gst = totalTax(tax);
  return {
    tax,
    taxablePaise: includesGst ? amount - gst : amount,
    totalPaise: includesGst ? amount : amount + gst,
  };
}

export function totalTax(tax: Record<Head, bigint>) {
  return tax.igst + tax.cgst + tax.state;
}

export function settle(
  output: Record<Head, bigint>,
  input: Record<Head, bigint>,
) {
  const payable = { ...output };
  const remaining = { ...input };
  function offset(credit: Head, liability: Head, limit = payable[liability]) {
    const used = remaining[credit] < limit ? remaining[credit] : limit;
    payable[liability] -= used;
    remaining[credit] -= used;
  }

  offset("igst", "igst");
  // Use surplus IGST against liabilities that own-head credit cannot cover first.
  for (const head of ["cgst", "state"] as const) {
    if (payable[head] > remaining[head]) {
      offset("igst", head, payable[head] - remaining[head]);
    }
  }
  offset("igst", "cgst");
  offset("igst", "state");
  offset("cgst", "cgst");
  offset("state", "state");
  offset("cgst", "igst");
  offset("state", "igst");
  return { payable, remaining };
}

export function rupees(paise: bigint) {
  const whole = new Intl.NumberFormat("en-IN").format(paise / 100n);
  return `₹${whole}.${String(paise % 100n).padStart(2, "0")}`;
}
