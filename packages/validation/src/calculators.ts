export interface EmiInput {
  principalAmount: number;
  annualInterestRatePct: number;
  tenureYears: number;
}

export interface EmiResult {
  monthlyEmi: number;
  totalInterest: number;
  totalPayable: number;
  principalRatioPct: number;
  interestRatioPct: number;
  assumptions: string[];
}

export function calculateEmi(input: EmiInput): EmiResult {
  const P = Math.max(0, input.principalAmount);
  const months = Math.max(1, Math.round(input.tenureYears * 12));
  const monthlyRate = Math.max(0, input.annualInterestRatePct) / 12 / 100;

  let monthlyEmi = 0;
  if (monthlyRate === 0) {
    monthlyEmi = P / months;
  } else {
    const factor = Math.pow(1 + monthlyRate, months);
    monthlyEmi = (P * monthlyRate * factor) / (factor - 1);
  }

  const totalPayable = monthlyEmi * months;
  const totalInterest = Math.max(0, totalPayable - P);
  const principalRatioPct = totalPayable > 0 ? (P / totalPayable) * 100 : 100;
  const interestRatioPct = totalPayable > 0 ? (totalInterest / totalPayable) * 100 : 0;

  return {
    monthlyEmi: Math.round(monthlyEmi),
    totalInterest: Math.round(totalInterest),
    totalPayable: Math.round(totalPayable),
    principalRatioPct: Number(principalRatioPct.toFixed(1)),
    interestRatioPct: Number(interestRatioPct.toFixed(1)),
    assumptions: [
      'Assumes fixed reducing-balance interest rate across the full tenure.',
      'Excludes lender processing fees, mortgage insurance, GST on fees, and stamp duty.',
      'Indicative estimate only; verify exact loan sanction terms with an authorised lender.',
    ],
  };
}

export interface AffordabilityInput {
  monthlyNetIncome: number;
  existingMonthlyEmis: number;
  maxFoirPct: number;
  annualInterestRatePct: number;
  tenureYears: number;
  downPaymentAvailable: number;
}

export function calculateAffordability(input: AffordabilityInput) {
  const foirRatio = Math.min(0.75, Math.max(0.1, input.maxFoirPct / 100));
  const maxEligibleEmi = Math.max(0, input.monthlyNetIncome * foirRatio - input.existingMonthlyEmis);
  const months = Math.max(1, Math.round(input.tenureYears * 12));
  const r = Math.max(0, input.annualInterestRatePct) / 12 / 100;

  let maxLoanAmount = 0;
  if (r === 0) {
    maxLoanAmount = maxEligibleEmi * months;
  } else {
    const factor = Math.pow(1 + r, months);
    maxLoanAmount = (maxEligibleEmi * (factor - 1)) / (r * factor);
  }

  const estimatedPropertyBudget = maxLoanAmount + Math.max(0, input.downPaymentAvailable);
  return {
    maxEligibleEmi: Math.round(maxEligibleEmi),
    maxLoanAmount: Math.round(maxLoanAmount),
    estimatedPropertyBudget: Math.round(estimatedPropertyBudget),
    assumptions: [
      `Uses Fixed Obligation to Income Ratio (FOIR) cap of ${(foirRatio * 100).toFixed(0)}%.`,
      'Actual sanction depends on credit score, property legal clearance, and lender LTV limits.',
    ],
  };
}

export interface YieldRoiInput {
  propertyPurchasePrice: number;
  additionalClosingCost: number;
  monthlyRent: number;
  annualMaintenanceAndTax: number;
  vacancyMonthsPerYear: number;
  expectedAnnualAppreciationPct: number;
  holdingYears: number;
}

export function calculateRentalYieldAndRoi(input: YieldRoiInput) {
  const totalCapital = Math.max(1, input.propertyPurchasePrice + input.additionalClosingCost);
  const occupiedMonths = Math.max(0, Math.min(12, 12 - input.vacancyMonthsPerYear));
  const grossAnnualRent = input.monthlyRent * 12;
  const effectiveAnnualRent = input.monthlyRent * occupiedMonths;
  const netOperatingIncome = effectiveAnnualRent - input.annualMaintenanceAndTax;

  const grossYieldPct = (grossAnnualRent / input.propertyPurchasePrice) * 100;
  const netYieldPct = (netOperatingIncome / totalCapital) * 100;

  const projectedValue =
    input.propertyPurchasePrice * Math.pow(1 + input.expectedAnnualAppreciationPct / 100, input.holdingYears);
  const totalCumulativeNetRent = netOperatingIncome * input.holdingYears;
  const totalGain = projectedValue - totalCapital + totalCumulativeNetRent;
  const totalRoiPct = (totalGain / totalCapital) * 100;
  const annualizedRoiPct =
    input.holdingYears > 0
      ? (Math.pow(Math.max(0.01, (totalCapital + totalGain) / totalCapital), 1 / input.holdingYears) - 1) * 100
      : 0;

  return {
    grossAnnualRent: Math.round(grossAnnualRent),
    netOperatingIncome: Math.round(netOperatingIncome),
    grossYieldPct: Number(grossYieldPct.toFixed(2)),
    netYieldPct: Number(netYieldPct.toFixed(2)),
    projectedPropertyValue: Math.round(projectedValue),
    totalCumulativeNetRent: Math.round(totalCumulativeNetRent),
    totalRoiPct: Number(totalRoiPct.toFixed(2)),
    annualizedRoiPct: Number(annualizedRoiPct.toFixed(2)),
    assumptions: [
      'Assumes constant annual appreciation and constant nominal rent without compounding escalations.',
      'Does not deduct capital gains tax, income tax on rent, or brokerage charges.',
      'Informational scenario tool only; not guaranteed returns or financial advice.',
    ],
  };
}

export interface BuyVsRentInput {
  propertyPrice: number;
  downPaymentPct: number;
  loanInterestPct: number;
  tenureYears: number;
  monthlyRent: number;
  annualRentEscalationPct: number;
  annualPropertyAppreciationPct: number;
  alternativeInvestmentReturnPct: number;
  horizonYears: number;
}

export function calculateBuyVsRent(input: BuyVsRentInput) {
  const downPayment = input.propertyPrice * (input.downPaymentPct / 100);
  const loanPrincipal = Math.max(0, input.propertyPrice - downPayment);
  const emiInfo = calculateEmi({
    principalAmount: loanPrincipal,
    annualInterestRatePct: input.loanInterestPct,
    tenureYears: input.tenureYears,
  });

  const months = Math.min(input.horizonYears * 12, input.tenureYears * 12);
  const r = input.loanInterestPct / 12 / 100;
  let remainingLoan = loanPrincipal;
  let totalEmiPaid = 0;

  for (let m = 0; m < months; m += 1) {
    const interest = remainingLoan * r;
    const principalPaid = Math.min(remainingLoan, emiInfo.monthlyEmi - interest);
    remainingLoan = Math.max(0, remainingLoan - principalPaid);
    totalEmiPaid += emiInfo.monthlyEmi;
  }

  const futurePropertyValue =
    input.propertyPrice * Math.pow(1 + input.annualPropertyAppreciationPct / 100, input.horizonYears);
  const buyerNetEquity = futurePropertyValue - remainingLoan;

  let cumulativeRent = 0;
  let renterPortfolio = downPayment;
  const monthlyInvestRate = input.alternativeInvestmentReturnPct / 12 / 100;

  for (let y = 0; y < input.horizonYears; y += 1) {
    const yearMonthlyRent = input.monthlyRent * Math.pow(1 + input.annualRentEscalationPct / 100, y);
    for (let m = 0; m < 12; m += 1) {
      cumulativeRent += yearMonthlyRent;
      const monthlySavings = emiInfo.monthlyEmi - yearMonthlyRent;
      renterPortfolio = (renterPortfolio + monthlySavings) * (1 + monthlyInvestRate);
    }
  }

  return {
    monthlyEmi: emiInfo.monthlyEmi,
    totalEmiPaid: Math.round(totalEmiPaid),
    futurePropertyValue: Math.round(futurePropertyValue),
    remainingLoanAtHorizon: Math.round(remainingLoan),
    buyerNetWealth: Math.round(buyerNetEquity),
    cumulativeRentPaid: Math.round(cumulativeRent),
    renterInvestmentWealth: Math.round(renterPortfolio),
    recommendedBias: buyerNetEquity >= renterPortfolio ? 'BUY_FAVORABLE' : 'RENT_FAVORABLE',
    assumptions: [
      'Compares net home equity against investing the down payment + monthly EMI-vs-rent cashflow difference.',
      'Excludes stamp duty, maintenance increases, and personal tax deductions.',
    ],
  };
}
