// Hundredths of a million NGN, as published in the approved scope.
const monthly = [
  ['Shopping + Marketplace', 3955, 791],
  ['Drive', 1597, 319],
  ['Wallet', 1217, 243],
  ['Food', 2464, 493],
  ['Grocery', 2190, 438],
  ['Logistics', 608, 122],
  ['Business', 1000, 200],
  ['Bazaara Analytics', 700, 140],
  ['Operations', 0, 0],
  ['Admin', 0, 0],
] as const;

const nigeria = monthly.reduce((total, row) => total + row[1], 0);
const ghana = monthly.reduce((total, row) => total + row[2], 0);

export const illustrativeRevenueScenario = {
  title: 'Illustrative Revenue Scenario',
  sourceDate: '2026-11-11',
  rows: monthly.map(([application, nigeria, ghana]) => ({
    application, nigeria: nigeria / 100, ghana: ghana / 100, combined: (nigeria + ghana) / 100,
  })),
  monthly: { nigeria: nigeria / 100, ghana: ghana / 100, combined: (nigeria + ghana) / 100 },
  combinedAnnual: (nigeria + ghana) * 12 / 100,
};
