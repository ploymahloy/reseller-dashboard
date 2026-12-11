const MONEY = /^\d+(\.\d{0,2})?$/;

export const readMoney = (value: string) => (MONEY.test(value) ? Number(value) : undefined);

export const readLineCost = (value: string) => {
  if (value === '') return undefined;
  return MONEY.test(value) ? Number(value) : null;
};
