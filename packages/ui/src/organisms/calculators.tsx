'use client';

import * as React from 'react';
import {
  calculateAffordability,
  calculateBuyVsRent,
  calculateEmi,
  calculateRentalYieldAndRoi,
} from '@aod/validation';
import { formatCurrencyAmount } from '@aod/design-system';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Badge } from '../atoms/primitives';
import { SegmentedTabs } from '../atoms/segmented-tabs';
import { Input, Label } from '../atoms/inputs';

export function InvestmentCalculatorsSuite({ currency = 'INR' }: { currency?: string }) {
  const [tab, setTab] = React.useState<'emi' | 'affordability' | 'yield' | 'buyvsrent'>('emi');

  const [loanAmount, setLoanAmount] = React.useState(7500000);
  const [interestRate, setInterestRate] = React.useState(8.5);
  const [tenureYears, setTenureYears] = React.useState(20);

  const [monthlyIncome, setMonthlyIncome] = React.useState(250000);
  const [existingEmis, setExistingEmis] = React.useState(15000);
  const [downPaymentAvail, setDownPaymentAvail] = React.useState(2500000);

  const [purchasePrice, setPurchasePrice] = React.useState(12000000);
  const [closingCost, setClosingCost] = React.useState(720000);
  const [monthlyRent, setMonthlyRent] = React.useState(45000);
  const [annualMaint, setAnnualMaint] = React.useState(60000);
  const [appreciationPct, setAppreciationPct] = React.useState(6.5);
  const [holdingYears, setHoldingYears] = React.useState(7);

  const [bvrHorizon, setBvrHorizon] = React.useState(10);
  const [rentEscalation, setRentEscalation] = React.useState(5);
  const [altReturn, setAltReturn] = React.useState(10);

  const emiResult = React.useMemo(
    () => calculateEmi({ principalAmount: loanAmount, annualInterestRatePct: interestRate, tenureYears }),
    [loanAmount, interestRate, tenureYears],
  );
  const affordResult = React.useMemo(
    () =>
      calculateAffordability({
        monthlyNetIncome: monthlyIncome,
        existingMonthlyEmis: existingEmis,
        maxFoirPct: 50,
        annualInterestRatePct: interestRate,
        tenureYears,
        downPaymentAvailable: downPaymentAvail,
      }),
    [monthlyIncome, existingEmis, interestRate, tenureYears, downPaymentAvail],
  );
  const yieldResult = React.useMemo(
    () =>
      calculateRentalYieldAndRoi({
        propertyPurchasePrice: purchasePrice,
        additionalClosingCost: closingCost,
        monthlyRent,
        annualMaintenanceAndTax: annualMaint,
        vacancyMonthsPerYear: 1,
        expectedAnnualAppreciationPct: appreciationPct,
        holdingYears,
      }),
    [purchasePrice, closingCost, monthlyRent, annualMaint, appreciationPct, holdingYears],
  );
  const bvrResult = React.useMemo(
    () =>
      calculateBuyVsRent({
        propertyPrice: purchasePrice,
        downPaymentPct: 20,
        loanInterestPct: interestRate,
        tenureYears,
        monthlyRent,
        annualRentEscalationPct: rentEscalation,
        annualPropertyAppreciationPct: appreciationPct,
        alternativeInvestmentReturnPct: altReturn,
        horizonYears: bvrHorizon,
      }),
    [purchasePrice, interestRate, tenureYears, monthlyRent, rentEscalation, appreciationPct, altReturn, bvrHorizon],
  );

  const activeAssumptions =
    tab === 'emi'
      ? emiResult.assumptions
      : tab === 'affordability'
        ? affordResult.assumptions
        : tab === 'yield'
          ? yieldResult.assumptions
          : bvrResult.assumptions;

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E5E5E5] pb-3">
        <SegmentedTabs
          value={tab}
          onChange={setTab}
          tone="dark"
          items={[
            { id: 'emi', label: 'EMI Calculator' },
            { id: 'affordability', label: 'Loan Affordability' },
            { id: 'yield', label: 'Rental Yield & ROI' },
            { id: 'buyvsrent', label: 'Buy vs Rent' },
          ]}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Scenario Inputs</CardTitle>
            <CardDescription>Adjust numbers to model indicative scenarios in real time.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {tab === 'emi' && (
              <>
                <div>
                  <Label htmlFor="emi-principal">Loan Principal ({currency})</Label>
                  <Input
                    id="emi-principal"
                    type="number"
                    value={loanAmount}
                    onChange={(e) => setLoanAmount(Number(e.target.value) || 0)}
                  />
                </div>
                <div>
                  <Label htmlFor="emi-rate">Interest Rate (% p.a.)</Label>
                  <Input
                    id="emi-rate"
                    type="number"
                    step="0.1"
                    value={interestRate}
                    onChange={(e) => setInterestRate(Number(e.target.value) || 0)}
                  />
                </div>
                <div>
                  <Label htmlFor="emi-tenure">Tenure (Years)</Label>
                  <Input
                    id="emi-tenure"
                    type="number"
                    min={1}
                    max={40}
                    value={tenureYears}
                    onChange={(e) => setTenureYears(Number(e.target.value) || 1)}
                  />
                </div>
              </>
            )}

            {tab === 'affordability' && (
              <>
                <div>
                  <Label htmlFor="aff-income">Monthly Net Income</Label>
                  <Input type="number" id="aff-income" value={monthlyIncome} onChange={(e) => setMonthlyIncome(Number(e.target.value) || 0)} />
                </div>
                <div>
                  <Label htmlFor="aff-emis">Existing Monthly EMIs</Label>
                  <Input type="number" id="aff-emis" value={existingEmis} onChange={(e) => setExistingEmis(Number(e.target.value) || 0)} />
                </div>
                <div>
                  <Label htmlFor="aff-dp">Down Payment Available</Label>
                  <Input type="number" id="aff-dp" value={downPaymentAvail} onChange={(e) => setDownPaymentAvail(Number(e.target.value) || 0)} />
                </div>
                <div>
                  <Label htmlFor="aff-rate">Loan Interest Rate (%)</Label>
                  <Input type="number" step="0.1" id="aff-rate" value={interestRate} onChange={(e) => setInterestRate(Number(e.target.value) || 0)} />
                </div>
              </>
            )}

            {(tab === 'yield' || tab === 'buyvsrent') && (
              <>
                <div>
                  <Label htmlFor="prop-price">Property Price</Label>
                  <Input id="prop-price" type="number" value={purchasePrice} onChange={(e) => setPurchasePrice(Number(e.target.value) || 0)} />
                </div>
                <div>
                  <Label htmlFor="prop-rent">Expected Monthly Rent</Label>
                  <Input id="prop-rent" type="number" value={monthlyRent} onChange={(e) => setMonthlyRent(Number(e.target.value) || 0)} />
                </div>
                <div>
                  <Label htmlFor="prop-app">Annual Appreciation (%)</Label>
                  <Input id="prop-app" type="number" step="0.5" value={appreciationPct} onChange={(e) => setAppreciationPct(Number(e.target.value) || 0)} />
                </div>
                {tab === 'yield' ? (
                  <>
                    <div>
                      <Label htmlFor="prop-closing">Stamp Duty & Closing Cost</Label>
                      <Input id="prop-closing" type="number" value={closingCost} onChange={(e) => setClosingCost(Number(e.target.value) || 0)} />
                    </div>
                    <div>
                      <Label htmlFor="prop-maint">Annual Maintenance & Property Tax</Label>
                      <Input id="prop-maint" type="number" value={annualMaint} onChange={(e) => setAnnualMaint(Number(e.target.value) || 0)} />
                    </div>
                    <div>
                      <Label htmlFor="prop-hold">Holding Period (Years)</Label>
                      <Input id="prop-hold" type="number" min={1} max={30} value={holdingYears} onChange={(e) => setHoldingYears(Number(e.target.value) || 1)} />
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <Label htmlFor="bvr-esc">Annual Rent Escalation (%)</Label>
                      <Input id="bvr-esc" type="number" step="0.5" value={rentEscalation} onChange={(e) => setRentEscalation(Number(e.target.value) || 0)} />
                    </div>
                    <div>
                      <Label htmlFor="bvr-alt">Alternative Investment Return (%)</Label>
                      <Input id="bvr-alt" type="number" step="0.5" value={altReturn} onChange={(e) => setAltReturn(Number(e.target.value) || 0)} />
                    </div>
                    <div>
                      <Label htmlFor="bvr-hor">Comparison Horizon (Years)</Label>
                      <Input id="bvr-hor" type="number" min={1} max={30} value={bvrHorizon} onChange={(e) => setBvrHorizon(Number(e.target.value) || 1)} />
                    </div>
                  </>
                )}
              </>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Estimated Output</CardTitle>
              <Badge tone="warning">Indicative Estimate</Badge>
            </div>
            <CardDescription>Not financial advice or a guaranteed bank sanction.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {tab === 'emi' && (
              <div className="space-y-3">
                <div className="rounded-lg bg-[#101010] p-4 text-white">
                  <p className="text-xs uppercase tracking-wider text-white/75">Monthly EMI</p>
                  <p className="mt-1 text-2xl font-extrabold tabular-nums">{formatCurrencyAmount(emiResult.monthlyEmi, currency)}</p>
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-lg border border-[#E5E5E5] p-3">
                    <p className="text-xs text-[#525252]">Total Interest</p>
                    <p className="font-bold tabular-nums">{formatCurrencyAmount(emiResult.totalInterest, currency, true)}</p>
                  </div>
                  <div className="rounded-lg border border-[#E5E5E5] p-3">
                    <p className="text-xs text-[#525252]">Total Payable</p>
                    <p className="font-bold tabular-nums">{formatCurrencyAmount(emiResult.totalPayable, currency, true)}</p>
                  </div>
                </div>
              </div>
            )}

            {tab === 'affordability' && (
              <div className="space-y-3">
                <div className="rounded-lg bg-[#101010] p-4 text-white">
                  <p className="text-xs uppercase tracking-wider text-white/75">Estimated Total Budget</p>
                  <p className="mt-1 text-2xl font-extrabold tabular-nums">
                    {formatCurrencyAmount(affordResult.estimatedPropertyBudget, currency, true)}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-lg border border-[#E5E5E5] p-3">
                    <p className="text-xs text-[#525252]">Max Loan</p>
                    <p className="font-bold tabular-nums">{formatCurrencyAmount(affordResult.maxLoanAmount, currency, true)}</p>
                  </div>
                  <div className="rounded-lg border border-[#E5E5E5] p-3">
                    <p className="text-xs text-[#525252]">Eligible EMI/mo</p>
                    <p className="font-bold tabular-nums">{formatCurrencyAmount(affordResult.maxEligibleEmi, currency)}</p>
                  </div>
                </div>
              </div>
            )}

            {tab === 'yield' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg bg-[#101010] p-4 text-white">
                    <p className="text-xs text-white/75">Net Rental Yield</p>
                    <p className="mt-1 text-2xl font-extrabold tabular-nums">{yieldResult.netYieldPct}%</p>
                  </div>
                  <div className="rounded-lg bg-[#991B1B] p-4 text-white">
                    <p className="text-xs text-white/80">Annualized Total ROI</p>
                    <p className="mt-1 text-2xl font-extrabold tabular-nums">{yieldResult.annualizedRoiPct}%</p>
                  </div>
                </div>
                <div className="rounded-lg border border-[#E5E5E5] p-3 text-sm space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[#525252]">Projected Value ({holdingYears} yrs)</span>
                    <strong className="tabular-nums">{formatCurrencyAmount(yieldResult.projectedPropertyValue, currency, true)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#525252]">Cumulative Net Rent</span>
                    <strong className="tabular-nums">{formatCurrencyAmount(yieldResult.totalCumulativeNetRent, currency, true)}</strong>
                  </div>
                </div>
              </div>
            )}

            {tab === 'buyvsrent' && (
              <div className="space-y-3">
                <div className="rounded-lg bg-[#101010] p-4 text-white">
                  <p className="text-xs text-white/75">Comparison Bias ({bvrHorizon} yrs)</p>
                  <p className="mt-1 text-xl font-extrabold">
                    {bvrResult.recommendedBias === 'BUY_FAVORABLE' ? 'Buying builds higher net wealth' : 'Renting + Investing builds higher wealth'}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E5E5E5] p-3 text-sm space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[#525252]">Buyer Net Equity</span>
                    <strong className="tabular-nums">{formatCurrencyAmount(bvrResult.buyerNetWealth, currency, true)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#525252]">Renter Investment Corpus</span>
                    <strong className="tabular-nums">{formatCurrencyAmount(bvrResult.renterInvestmentWealth, currency, true)}</strong>
                  </div>
                </div>
              </div>
            )}

            <div className="rounded-lg bg-[#F7F7F8] p-3 text-xs text-[#525252]">
              <p className="font-bold text-[#101010] mb-1">Assumptions & Disclosures</p>
              <ul className="list-disc pl-4 space-y-1">
                {activeAssumptions.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
