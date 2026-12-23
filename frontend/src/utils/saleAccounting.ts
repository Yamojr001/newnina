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
 * Customer Card & Customer Ledger accounting helpers (per-invoice billing basis).
 * - 'total' (default for historical invoices): uses `grandTotal` (payable_amount) so past balances never change.
 * - 'unit_total' (all upcoming Official & Cash invoices): uses `subtotal` (Unit Total before discount & VAT).
 */
export type CardBillingBasis = 'total' | 'unit_total';

export const normalizeCardBillingBasis = (basis?: string | null): CardBillingBasis =>
  String(basis || '').trim().toLowerCase() === 'unit_total' ? 'unit_total' : 'total';

export const customerCardSaleCharge = (
  subtotal = 0,
  grandTotal = 0,
  basis: CardBillingBasis = 'total'
): number =>
  normalizeCardBillingBasis(basis) === 'unit_total'
    ? roundSaleAmount(subtotal > 0.004 ? subtotal : grandTotal)
    : roundSaleAmount(grandTotal);

export const customerCardSpotPaid = (
  subtotal = 0,
  grandTotal = 0,
  amountPaid = 0,
  changeDue = 0,
  settlementStatus?: string,
  basis: CardBillingBasis = 'total'
): number => {
  const normBasis = normalizeCardBillingBasis(basis);
  const charge = customerCardSaleCharge(subtotal, grandTotal, normBasis);
  if (charge <= 0.004) return 0;
  const rawApplied = appliedSalePayment(amountPaid, changeDue);

  if (normBasis === 'total') {
    return roundSaleAmount(Math.min(charge, rawApplied));
  }

  const statusUpper = String(settlementStatus || '').trim().toUpperCase();
  if (statusUpper === 'PAID' || statusUpper === 'SETTLED' || rawApplied >= charge - 0.004) {
    return charge;
  }

  return roundSaleAmount(Math.min(charge, rawApplied));
};

export const customerCardUnpaid = (
  subtotal = 0,
  grandTotal = 0,
  amountPaid = 0,
  changeDue = 0,
  settlementStatus?: string,
  basis: CardBillingBasis = 'total'
): number => {
  const normBasis = normalizeCardBillingBasis(basis);
  const charge = customerCardSaleCharge(subtotal, grandTotal, normBasis);
  const spot = customerCardSpotPaid(subtotal, grandTotal, amountPaid, changeDue, settlementStatus, normBasis);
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
