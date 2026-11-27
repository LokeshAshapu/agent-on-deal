import { describe, expect, it } from 'vitest';
import {
  calculateAffordability,
  calculateBuyVsRent,
  calculateEmi,
  calculateRentalYieldAndRoi,
  createEnquirySchema,
  createPropertySchema,
  inviteOrgMemberSchema,
  loginSchema,
  type LoginInput,
  proposeCommissionSplitSchema,
  registerSchema,
} from './index';

describe('Validation Schemas & Financial Calculators', () => {
  it('validates loginSchema with email normalization and rejects empty or invalid credentials', () => {
    const valid = loginSchema.safeParse({
      email: '  BUYER@AgentOnDeal.Local  ',
      password: 'Password123!',
      totpCode: '123456',
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      const typed: LoginInput = valid.data;
      expect(typed.email).toBe('buyer@agentondeal.local');
      expect(typed.totpCode).toBe('123456');
    }

    const empty = loginSchema.safeParse({ email: '', password: '' });
    expect(empty.success).toBe(false);
    if (!empty.success) {
      expect(empty.error.flatten().fieldErrors.email).toContain('Valid email is required');
      expect(empty.error.flatten().fieldErrors.password).toContain('Password is required');
    }

    const badEmail = loginSchema.safeParse({ email: 'not-an-email', password: 'Password123!' });
    expect(badEmail.success).toBe(false);
    if (!badEmail.success) {
      expect(badEmail.error.flatten().fieldErrors.email).toContain('Valid email is required');
    }

    const badTotp = loginSchema.safeParse({
      email: 'buyer@agentondeal.local',
      password: 'Password123!',
      totpCode: '12',
    });
    expect(badTotp.success).toBe(false);
  });

  it('validates registration with multi-role defaults and rejects weak passwords', () => {
    const valid = registerSchema.safeParse({
      fullName: 'Aarav Sharma',
      email: 'AARAV@EXAMPLE.COM',
      phone: '+919876543210',
      password: 'Password123',
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.email).toBe('aarav@example.com');
      expect(valid.data.initialRoles).toEqual(['BUYER']);
    }

    const weak = registerSchema.safeParse({
      fullName: 'Aarav',
      email: 'aarav@example.com',
      password: 'weak',
    });
    expect(weak.success).toBe(false);
  });

  it('requires explicit consent when submitting an enquiry', () => {
    const missingConsent = createEnquirySchema.safeParse({
      propertyListingId: '11111111-1111-4111-8111-111111111111',
      contactName: 'Priya Nair',
      contactEmail: 'priya@example.com',
      contactPhone: '+919811122233',
      message: 'Please arrange a weekend viewing.',
      consentAccepted: false,
    });
    expect(missingConsent.success).toBe(false);
  });

  it('rejects negative prices in property creation', () => {
    const res = createPropertySchema.safeParse({
      title: '3 BHK Residence in Indiranagar',
      description: 'Spacious sunlit corner residence near metro station with covered parking.',
      category: 'RESIDENTIAL',
      propertyType: 'APARTMENT',
      purpose: 'BUY',
      stateId: '11111111-1111-4111-8111-111111111111',
      cityId: '22222222-2222-4222-8222-222222222222',
      localityId: '33333333-3333-4333-8333-333333333333',
      addressLine: '100 Feet Road, Indiranagar',
      postalCode: '560038',
      price: -500,
    });
    expect(res.success).toBe(false);
  });

  it('computes deterministic EMI, affordability, rental yield, and buy-vs-rent results', () => {
    const emi = calculateEmi({ principalAmount: 5000000, annualInterestRatePct: 8.5, tenureYears: 20 });
    expect(emi.monthlyEmi).toBeGreaterThan(43000);
    expect(emi.monthlyEmi).toBeLessThan(44000);
    expect(emi.assumptions.length).toBeGreaterThan(0);

    const afford = calculateAffordability({
      monthlyNetIncome: 250000,
      existingMonthlyEmis: 20000,
      maxFoirPct: 50,
      annualInterestRatePct: 8.5,
      tenureYears: 20,
      downPaymentAvailable: 2000000,
    });
    expect(afford.maxEligibleEmi).toBe(105000);
    expect(afford.estimatedPropertyBudget).toBeGreaterThan(14000000);

    const roi = calculateRentalYieldAndRoi({
      propertyPurchasePrice: 10000000,
      additionalClosingCost: 600000,
      monthlyRent: 40000,
      annualMaintenanceAndTax: 60000,
      vacancyMonthsPerYear: 1,
      expectedAnnualAppreciationPct: 6,
      holdingYears: 5,
    });
    expect(roi.grossYieldPct).toBeCloseTo(4.8, 1);
    expect(roi.projectedPropertyValue).toBeGreaterThan(13000000);

    const bvr = calculateBuyVsRent({
      propertyPrice: 10000000,
      downPaymentPct: 20,
      loanInterestPct: 8.5,
      tenureYears: 20,
      monthlyRent: 35000,
      annualRentEscalationPct: 5,
      annualPropertyAppreciationPct: 6,
      alternativeInvestmentReturnPct: 10,
      horizonYears: 10,
    });
    expect(bvr.buyerNetWealth).toBeGreaterThan(0);
    expect(bvr.renterInvestmentWealth).toBeGreaterThan(0);
  });

  it('rejects platform admin permissions and >5 initialRoles in org/auth schemas', () => {
    const escalatedInvite = inviteOrgMemberSchema.safeParse({
      email: 'agent@example.com',
      memberRole: 'AGENCY_AGENT',
      permissions: ['admin:settings_manage'],
    });
    expect(escalatedInvite.success).toBe(false);

    const tooManyRoles = registerSchema.safeParse({
      fullName: 'Test Agent',
      email: 'manyroles@example.com',
      password: 'Password123',
      initialRoles: ['BUYER', 'TENANT', 'OWNER', 'SELLER', 'LANDLORD', 'INVESTOR'],
    });
    expect(tooManyRoles.success).toBe(false);
  });

  it('requires deal-specific commission split shares to sum to 100%', () => {
    const validCustom = proposeCommissionSplitSchema.safeParse({
      propertyAgentSharePct: 65,
      requirementAgentSharePct: 35,
      platformFeePct: 0,
      splitNotes: 'Custom 65/35 split agreed between collaborating agents',
    });
    expect(validCustom.success).toBe(true);

    const invalidSum = proposeCommissionSplitSchema.safeParse({
      propertyAgentSharePct: 60,
      requirementAgentSharePct: 30,
      platformFeePct: 0,
    });
    expect(invalidSum.success).toBe(false);
  });
});
