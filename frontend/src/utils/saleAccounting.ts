export interface SaleLineAccountingInput {
  quantity: number;
  unitPrice: number;
  discountPercent?: number;
  vatRate: number;
}

export interface SaleLineAccounting {
  subtotal: number;
  discountAmount: number;
  vatAmount: number;
  payableAmount: number;
}

export const roundSaleAmount = (amount: number): number =>
  Math.round((amount + Number.EPSILON) * 100) / 100;

export const appliedSalePayment = (amountPaid = 0, changeDue = 0): number =>
  roundSaleAmount(Math.max(0, amountPaid - changeDue));

export const outstandingSaleBalance = (payableAmount = 0, amountPaid = 0, changeDue = 0): number =>
  roundSaleAmount(Math.max(0, payableAmount - appliedSalePayment(amountPaid, changeDue)));

/**
 * Customer Card & Customer Ledger accounting helpers (Unit Total / `subtotal` basis).
 * Paid-on-spot invoices settle the full `subtotal` (₦0.00 unpaid); credit/partial invoices
 * debit `subtotal`, credit actual spot deposit, and carry `subtotal - spotPaid` as debt.
 */
export const customerCardSaleCharge = (subtotal = 0, grandTotal = 0): number =>
  roundSaleAmount(subtotal > 0.004 ? subtotal : grandTotal);

export const customerCardSpotPaid = (
  subtotal = 0,
  grandTotal = 0,
  amountPaid = 0,
  changeDue = 0,
  settlementStatus?: string
): number => {
  const charge = customerCardSaleCharge(subtotal, grandTotal);
  if (charge <= 0.004) return 0;
  const statusUpper = String(settlementStatus || '').trim().toUpperCase();
  if (statusUpper === 'PAID' || statusUpper === 'SETTLED') {
    return charge;
  }
  const rawApplied = appliedSalePayment(amountPaid, changeDue);
  if (rawApplied >= charge - 0.004) {
    return charge;
  }
  if (
    !['DEBT', 'PARTIAL', 'UNPAID'].includes(statusUpper) &&
    grandTotal > 0.004 &&
    amountPaid > 0.004 &&
    rawApplied >= grandTotal - 0.02
  ) {
    return charge;
  }
  return roundSaleAmount(Math.min(charge, rawApplied));
};

export const customerCardUnpaid = (
  subtotal = 0,
  grandTotal = 0,
  amountPaid = 0,
  changeDue = 0,
  settlementStatus?: string
): number => {
  const charge = customerCardSaleCharge(subtotal, grandTotal);
  const spot = customerCardSpotPaid(subtotal, grandTotal, amountPaid, changeDue, settlementStatus);
  const diff = roundSaleAmount(Math.max(0, charge - spot));
  return diff < 0.005 ? 0 : diff;
};

export const calculateSaleLine = ({
  quantity,
  unitPrice,
  discountPercent = 0,
  vatRate,
}: SaleLineAccountingInput): SaleLineAccounting => {
  const subtotal = roundSaleAmount(quantity * unitPrice);
  const discountAmount = roundSaleAmount(subtotal * discountPercent / 100);
  const taxableAmount = roundSaleAmount(subtotal - discountAmount);
  const vatAmount = roundSaleAmount(taxableAmount * vatRate);

  return {
    subtotal,
    discountAmount,
    vatAmount,
    payableAmount: roundSaleAmount(taxableAmount + vatAmount),
  };
};

export const calculateSaleTotals = (items: SaleLineAccountingInput[]) => {
  const lines = items.map(calculateSaleLine);
  const subtotal = roundSaleAmount(lines.reduce((sum, line) => sum + line.subtotal, 0));
  const discountAmount = roundSaleAmount(lines.reduce((sum, line) => sum + line.discountAmount, 0));
  const vatAmount = roundSaleAmount(lines.reduce((sum, line) => sum + line.vatAmount, 0));

  return {
    lines,
    subtotal,
    discountAmount,
    vatAmount,
    payableAmount: roundSaleAmount(subtotal - discountAmount + vatAmount),
  };
};
