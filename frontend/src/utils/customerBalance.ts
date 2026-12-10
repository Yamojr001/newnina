export const formatCustomerBalance = (debtBalance: number, fractionDigits = 2): string => {
  const amount = Math.abs(debtBalance).toLocaleString('en-NG', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });

  if (debtBalance > 0) return `-₦${amount}`;
  if (debtBalance < 0) return `+₦${amount}`;
  return `₦${amount}`;
};
