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
