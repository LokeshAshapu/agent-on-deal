import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  AgentLegalEligibilityStatus,
  AgentMentorshipStatus,
  AgentOnboardingTrack,
  AgentTrainingStatus,
  B2BMatchingAvailability,
  CommissionAgreementStatus,
  DealPaymentVerificationStatus,
  DealStage,
  VerificationStatus,
} from '@prisma/client';
import { SystemRole } from '@aod/types';
import {
  AgentOnboardingService,
  computeAgentEligibilityState,
} from '../src/modules/agent-onboarding/agent-onboarding.module';
import { B2bIntakeService, getChecklistTemplate } from '../src/modules/b2b-intake/b2b-intake.module';
import { computeSplitPayouts, DealsService } from '../src/modules/deals/deals.module';
import { evaluateMatchCompatibility, MatchingService } from '../src/modules/matching/matching.module';

describe('Stage 2: Agent Onboarding, Training, RERA & Mentorship Rules', () => {
  it('treats 5 assisted deals as mentorship milestone only and keeps legal/independent restricted when RERA is required', () => {
    const res = computeAgentEligibilityState({
      track: AgentOnboardingTrack.NEW_NO_RERA,
      trainingStatus: AgentTrainingStatus.COMPLETED,
      averageAssessmentScore: 88,
      requiresReraRegistration: true,
      reraVerificationStatus: VerificationStatus.PENDING,
      hasActiveMentor: true,
      assistedDealsCount: 5,
      assistedDealsMilestoneTarget: 5,
    });

    expect(res.mentorshipMilestoneCompleted).toBe(true);
    expect(res.mentorshipStatus).toBe(AgentMentorshipStatus.MILESTONE_COMPLETED);
    expect(res.legalEligible).toBe(false);
    expect(res.legalEligibilityStatus).toBe(AgentLegalEligibilityStatus.PENDING_REQUIREMENTS);
    expect(res.independentWorkEligible).toBe(false);
    expect(res.eligibilityNotes).toContain('RERA');
  });

  it('unlocks legal and independent work for NEW_NO_RERA only when training, mentorship milestone/RERA, AND statutory RERA verification pass', () => {
    const verified = computeAgentEligibilityState({
      track: AgentOnboardingTrack.EXPERIENCED_NO_RERA,
      trainingStatus: AgentTrainingStatus.COMPLETED,
      averageAssessmentScore: 92,
      requiresReraRegistration: true,
      reraVerificationStatus: VerificationStatus.VERIFIED,
      hasActiveMentor: true,
      assistedDealsCount: 5,
      assistedDealsMilestoneTarget: 5,
    });

    expect(verified.mentorshipMilestoneCompleted).toBe(true);
    expect(verified.legalEligible).toBe(true);
    expect(verified.legalEligibilityStatus).toBe(AgentLegalEligibilityStatus.LEGAL_ELIGIBLE);
    expect(verified.independentWorkEligible).toBe(true);
    expect(['GOLD', 'PLATINUM']).toContain(verified.rankingTier);

    const exempt = computeAgentEligibilityState({
      track: AgentOnboardingTrack.NEW_NO_RERA,
      trainingStatus: AgentTrainingStatus.COMPLETED,
      averageAssessmentScore: 80,
      requiresReraRegistration: false,
      reraVerificationStatus: VerificationStatus.UNVERIFIED,
      hasActiveMentor: true,
      assistedDealsCount: 5,
      assistedDealsMilestoneTarget: 5,
    });

    expect(exempt.legalEligible).toBe(true);
    expect(exempt.legalEligibilityStatus).toBe(AgentLegalEligibilityStatus.EXEMPT_NON_RERA_JURISDICTION);
    expect(exempt.independentWorkEligible).toBe(true);
  });

  it('unlocks EXPERIENCED_RERA after training + verified RERA without waiting for 5 assisted deals', () => {
    const trackC = computeAgentEligibilityState({
      track: AgentOnboardingTrack.EXPERIENCED_RERA,
      trainingStatus: AgentTrainingStatus.COMPLETED,
      averageAssessmentScore: 85,
      requiresReraRegistration: true,
      reraVerificationStatus: VerificationStatus.VERIFIED,
      hasActiveMentor: false,
      assistedDealsCount: 0,
      assistedDealsMilestoneTarget: 5,
    });

    expect(trackC.mentorshipStatus).toBe(AgentMentorshipStatus.NOT_REQUIRED);
    expect(trackC.legalEligible).toBe(true);
    expect(trackC.independentWorkEligible).toBe(true);
  });

  it('blocks cross-user RERA certificate objectKey attachment and strips correctOptionIndex from training modules', async () => {
    const mockPrisma = {
      agentOnboardingProfile: {
        findUnique: jest.fn().mockResolvedValue({ id: 'prof-1', userId: 'agent-1', track: 'NEW_NO_RERA' }),
      },
      trainingModule: {
        count: jest.fn().mockResolvedValue(1),
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'mod-1',
            code: 'MOD-1',
            title: 'Ethics',
            description: 'Desc',
            mediaType: 'AUDIO_PODCAST',
            mediaUrl: '/audio/test.mp3',
            studyNotes: 'Notes',
            durationMinutes: 10,
            sortOrder: 1,
            isRequired: true,
            passingScorePct: 70,
            questionsJson: [{ id: 'q1', prompt: 'Q?', options: ['A', 'B'], correctOptionIndex: 1 }],
          },
        ]),
      },
      trainingProgress: { findMany: jest.fn().mockResolvedValue([]) },
    };

    const svc = new AgentOnboardingService(
      mockPrisma as never,
      { log: jest.fn() } as never,
      {} as never,
      { emitToUser: jest.fn() } as never,
    );

    await expect(
      svc.submitReraCertificate('agent-1', {
        reraRegistrationNumber: 'KA-RERA-1234',
        reraStateCode: 'KA',
        reraCertificateObjectKey: 'verification/other-agent/cert.pdf',
        reraCertificateFileName: 'cert.pdf',
      }),
    ).rejects.toThrow(ForbiddenException);

    const modules = await svc.listTrainingModulesForAgent('agent-1');
    expect(modules).toHaveLength(1);
    expect((modules[0]!.questions[0] as Record<string, unknown>).correctOptionIndex).toBeUndefined();
  });
});

describe('Stage 3: Agent Property Enquiries & Buyer Requirements', () => {
  it('provides property-type & lease specific checklist templates', () => {
    const plot = getChecklistTemplate('RESIDENTIAL_PLOT', 'RESALE');
    const commercial = getChecklistTemplate('OFFICE_SPACE', 'LEASE');
    expect(plot.templateCode).toBe('PLOT_AND_LAND');
    expect(plot.items.some((i) => i.key === 'conversion_order')).toBe(true);
    expect(commercial.templateCode).toBe('COMMERCIAL_ASSET');
    expect(commercial.items.some((i) => i.key === 'oc_fire_noc')).toBe(true);
    expect(commercial.items.some((i) => i.key === 'lease_authority')).toBe(true);
  });

  it('blocks untrained agents from submitting requirements and enforces checklist/mentor before matching verification', async () => {
    const mockOnboarding = {
      recomputeAndPersistProfile: jest.fn().mockResolvedValue({
        trainingStatus: AgentTrainingStatus.IN_PROGRESS,
        independentWorkEligible: false,
      }),
    };
    const mockPrisma = {
      mentorshipAssignment: { findFirst: jest.fn().mockResolvedValue(null) },
      agentPropertyEnquiry: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'enq-1',
          requiresMentorSupervision: true,
          mentorApproved: false,
          allRequiredChecklistPassed: true,
        }),
      },
    };

    const intake = new B2bIntakeService(
      mockPrisma as never,
      { log: jest.fn() } as never,
      mockOnboarding as never,
      {} as never,
      {} as never,
      { emitToUser: jest.fn() } as never,
    );

    await expect(
      intake.submitBuyerRequirement(
        { userId: 'agent-untrained', email: 'a@test.local', roles: [SystemRole.INDEPENDENT_AGENT], permissions: [] },
        {
          buyerName: 'Private Buyer',
          buyerPhone: '+919876543210',
          purpose: 'BUY' as never,
          propertyCategory: 'RESIDENTIAL' as never,
          preferredPropertyTypes: ['APARTMENT' as never],
          cityId: '11111111-1111-4111-8111-111111111111',
          preferredLocalityIds: ['22222222-2222-4222-8222-222222222222'],
          budgetMin: 10000000,
          budgetMax: 15000000,
          currency: 'INR',
          requirementsSummary: 'Looking for 3BHK in Indiranagar',
          urgencyLevel: 'STANDARD',
          genuinityValidated: true,
          genuinityChecklist: [{ key: 'id', label: 'ID', passed: true }],
          genuinityNotes: 'Validated bank pre-approval',
          commissionMandateAccepted: true,
          commissionMandateTermsText: 'Standard buyer brokerage mandate accepted',
          disclaimerAccepted: true,
        },
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      intake.verifyPropertyEnquiry('admin-1', 'enq-1', { status: 'VERIFIED', verificationNotes: 'Check' }),
    ).rejects.toThrow(BadRequestException);
  });
});

describe('Stage 4: Configurable Tolerance Matching Engine & Counterparty PII Masking', () => {
  const baseInput = () => ({
    property: {
      id: 'enq-p1',
      submittingAgentUserId: 'agent-prop',
      verificationStatus: VerificationStatus.VERIFIED,
      matchingAvailability: B2BMatchingAvailability.OPEN_FOR_MATCHING,
      purpose: 'RESALE',
      category: 'RESIDENTIAL',
      propertyType: 'APARTMENT',
      cityId: 'city-blr',
      localityId: 'loc-ind',
      price: 11200000, // +12% above 1Cr
      areaSqFt: 1500,
      bedrooms: 3,
    },
    requirement: {
      id: 'req-b1',
      submittingAgentUserId: 'agent-req',
      verificationStatus: VerificationStatus.VERIFIED,
      availabilityStatus: B2BMatchingAvailability.OPEN_FOR_MATCHING,
      purpose: 'BUY',
      propertyCategory: 'RESIDENTIAL',
      preferredPropertyTypes: ['APARTMENT'],
      cityId: 'city-blr',
      preferredLocalityIds: ['loc-ind'],
      budgetMin: 8000000,
      budgetMax: 10000000,
      minAreaSqFt: 1400,
      maxAreaSqFt: 2000,
      minBedrooms: 3,
    },
    config: {
      priceTolerancePct: 15,
      areaTolerancePct: 20,
      minCompatibilityScore: 50,
    },
  });

  it('matches property +12% over budget under 15% tolerance, excludes at 10% tolerance, and matches at 20%', () => {
    const at15 = evaluateMatchCompatibility(baseInput());
    expect(at15.compatible).toBe(true);
    expect(at15.priceVariancePct).toBe(12);

    const strict10Input = baseInput();
    strict10Input.config.priceTolerancePct = 10;
    const at10 = evaluateMatchCompatibility(strict10Input);
    expect(at10.compatible).toBe(false);

    const wide20Input = baseInput();
    wide20Input.property.price = 11900000; // +19%
    wide20Input.config.priceTolerancePct = 20;
    const at20 = evaluateMatchCompatibility(wide20Input);
    expect(at20.compatible).toBe(true);

    const over20Input = baseInput();
    over20Input.property.price = 12200000; // +22% > 20%
    over20Input.config.priceTolerancePct = 20;
    const over20 = evaluateMatchCompatibility(over20Input);
    expect(over20.compatible).toBe(false);
  });

  it('rejects Sale vs Lease mismatch, city mismatch, and masks counterparty client PII in listMyMatches', async () => {
    const leaseMismatch = baseInput();
    leaseMismatch.property.purpose = 'RENT';
    expect(evaluateMatchCompatibility(leaseMismatch).compatible).toBe(false);

    const cityMismatch = baseInput();
    cityMismatch.property.cityId = 'city-mum';
    expect(evaluateMatchCompatibility(cityMismatch).compatible).toBe(false);

    const mockPrisma = {
      agentMatch: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'match-1',
            status: 'SUGGESTED',
            compatibilityScore: 84,
            priceVariancePct: 12,
            toleranceAppliedPct: 15,
            matchingReasonsJson: ['Locality aligned'],
            differencesJson: ['+12% above buyer max budget'],
            requestedByUserId: null,
            rejectionReason: null,
            propertyAgentUserId: 'agent-prop',
            requirementAgentUserId: 'agent-req',
            propertyEnquiry: {
              id: 'enq-p1',
              sellerName: 'Secret Seller Sharma',
              sellerPhone: '+919999900001',
              verificationStatus: VerificationStatus.VERIFIED,
              matchingAvailability: B2BMatchingAvailability.OPEN_FOR_MATCHING,
              listing: {
                referenceCode: 'AOD-PROP-1',
                title: '3BHK Indiranagar',
                purpose: 'RESALE',
                price: 11200000,
                currency: 'INR',
                property: {
                  propertyType: 'APARTMENT',
                  builtUpAreaSqFt: 1500,
                  bedrooms: 3,
                  city: { name: 'Bengaluru' },
                  locality: { name: 'Indiranagar' },
                },
              },
            },
            buyerRequirement: {
              id: 'req-b1',
              referenceCode: 'REQ-1001',
              buyerName: 'Secret Buyer Iyer',
              buyerPhone: '+919999900002',
              purpose: 'BUY',
              preferredPropertyTypes: ['APARTMENT'],
              budgetMin: 8000000,
              budgetMax: 10000000,
              currency: 'INR',
              requirementsSummary: '3BHK home',
              urgencyLevel: 'STANDARD',
              verificationStatus: VerificationStatus.VERIFIED,
              availabilityStatus: B2BMatchingAvailability.OPEN_FOR_MATCHING,
              city: { name: 'Bengaluru' },
            },
            propertyAgent: { id: 'agent-prop', fullName: 'Agent Prop', agentOnboardingProfile: null },
            requirementAgent: { id: 'agent-req', fullName: 'Agent Req', agentOnboardingProfile: null },
            deal: null,
          },
        ]),
      },
    };

    const svc = new MatchingService(mockPrisma as never, { log: jest.fn() } as never, { emitToUser: jest.fn() } as never);
    const propView = await svc.listMyMatches('agent-prop');
    expect(propView[0]!.propertySummary.sellerPartyPrivate?.sellerName).toBe('Secret Seller Sharma');
    expect(propView[0]!.requirementSummary.buyerPartyPrivate).toBeNull();

    const reqView = await svc.listMyMatches('agent-req');
    expect(reqView[0]!.requirementSummary.buyerPartyPrivate?.buyerName).toBe('Secret Buyer Iyer');
    expect(reqView[0]!.propertySummary.sellerPartyPrivate).toBeNull();
  });
});

describe('Stage 5 & 6: Deal Room Authorization, Custom Splits, Settlement Verification & Failure Reopen', () => {
  const baseDealRecord = () => ({
    id: 'deal-101',
    dealCode: 'DEAL-XYZ-101',
    matchId: 'match-101',
    propertyEnquiryId: 'enq-101',
    buyerRequirementId: 'req-101',
    propertyAgentUserId: 'agent-prop',
    requirementAgentUserId: 'agent-req',
    mentorUserId: null,
    stage: DealStage.NEGOTIATION,
    agreedPrice: 12000000,
    currency: 'INR',
    agreedTermsSummary: '30 days closing',
    assistedCreditGranted: false,
    closedAt: null,
    match: { id: 'match-101' },
    propertyEnquiry: {
      id: 'enq-101',
      propertyListingId: 'list-101',
      sellerName: 'Seller A',
      sellerPhone: '+919800000001',
      listing: { referenceCode: 'AOD-1', title: 'Villa', purpose: 'RESALE', price: 12000000, property: { propertyType: 'VILLA', city: { name: 'Bengaluru' }, locality: { name: 'Whitefield' } } },
    },
    buyerRequirement: {
      id: 'req-101',
      referenceCode: 'REQ-1',
      purpose: 'BUY',
      budgetMin: 10000000,
      budgetMax: 12500000,
      requirementsSummary: 'Looking for villa',
      buyerName: 'Buyer B',
      buyerPhone: '+919800000002',
      city: { name: 'Bengaluru' },
    },
    propertyAgent: { id: 'agent-prop', fullName: 'Agent Prop', agentOnboardingProfile: null },
    requirementAgent: { id: 'agent-req', fullName: 'Agent Req', agentOnboardingProfile: null },
    mentor: null,
    conversation: { messages: [] },
    activities: [],
    advancePayments: [],
    registration: null,
    commissionSplit: null as null | Record<string, unknown>,
    settlement: null as null | Record<string, unknown>,
    failures: [],
    complaints: [],
  });

  it('blocks unauthorized third-party agent access and protects deal-specific 65/35 split from overwrites', async () => {
    const deal = baseDealRecord();
    const mockPrisma = {
      dealCollaboration: {
        findUnique: jest.fn().mockImplementation(async () => deal),
        update: jest.fn().mockResolvedValue(deal),
      },
      dealCommissionSplitAgreement: {
        upsert: jest.fn().mockImplementation(async ({ create }) => ({
          id: 'split-1',
          ...create,
        })),
        update: jest.fn().mockImplementation(async ({ data }) => ({
          id: 'split-1',
          propertyAgentSharePct: 65,
          requirementAgentSharePct: 35,
          platformFeePct: 0,
          ...data,
        })),
      },
      dealActivityEntry: { create: jest.fn().mockResolvedValue({ id: 'act-1' }) },
      notification: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn().mockImplementation(async (fn) => fn(mockPrisma)),
    };

    const dealsSvc = new DealsService(
      mockPrisma as never,
      { log: jest.fn() } as never,
      {} as never,
      { emitToUser: jest.fn() } as never,
      { recomputeAndPersistProfile: jest.fn().mockResolvedValue({}) } as never,
    );

    await expect(
      dealsSvc.getDealRoom(
        { userId: 'outsider-agent', email: 'o@test.local', roles: [SystemRole.INDEPENDENT_AGENT], permissions: [] },
        'deal-101',
      ),
    ).rejects.toThrow(ForbiddenException);

    // Property agent proposes custom 65/35 split (not hardcoded 50:50)
    const proposed = await dealsSvc.proposeCommissionSplit(
      { userId: 'agent-prop', email: 'p@test.local', roles: [SystemRole.INDEPENDENT_AGENT], permissions: [] },
      'deal-101',
      { propertyAgentSharePct: 65, requirementAgentSharePct: 35, platformFeePct: 0, splitNotes: 'Deal-specific 65:35' },
    );
    expect(proposed.propertyAgentSharePct).toBe(65);
    expect(proposed.requirementAgentSharePct).toBe(35);

    // Self-acceptance by proposer is blocked
    deal.commissionSplit = {
      id: 'split-1',
      proposedByUserId: 'agent-prop',
      propertyAgentSharePct: 65,
      requirementAgentSharePct: 35,
      platformFeePct: 0,
      propertyAgentAgreed: true,
      requirementAgentAgreed: false,
      status: CommissionAgreementStatus.PROPOSED,
      totalExpectedCommission: 200000,
    };

    await expect(
      dealsSvc.respondToCommissionSplit(
        { userId: 'agent-prop', email: 'p@test.local', roles: [SystemRole.INDEPENDENT_AGENT], permissions: [] },
        'deal-101',
        { action: 'AGREE' },
      ),
    ).rejects.toThrow(BadRequestException);

    // Counterparty agrees -> mutually locked
    const agreed = await dealsSvc.respondToCommissionSplit(
      { userId: 'agent-req', email: 'r@test.local', roles: [SystemRole.INDEPENDENT_AGENT], permissions: [] },
      'deal-101',
      { action: 'AGREE' },
    );
    expect(agreed.status).toBe(CommissionAgreementStatus.MUTUALLY_AGREED);

    // Further mutation of locked split is blocked
    deal.commissionSplit.status = CommissionAgreementStatus.MUTUALLY_AGREED;
    await expect(
      dealsSvc.proposeCommissionSplit(
        { userId: 'agent-req', email: 'r@test.local', roles: [SystemRole.INDEPENDENT_AGENT], permissions: [] },
        'deal-101',
        { propertyAgentSharePct: 50, requirementAgentSharePct: 50, platformFeePct: 0 },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('requires verified payments before settlement, computes custom 70/30 payouts, and reopens items on failure', async () => {
    // Pure payout computation verification for custom 70/30 deal split
    const payouts = computeSplitPayouts({
      sellerCommissionAmount: 100000,
      buyerCommissionAmount: 100000,
      propertyAgentSharePct: 70,
      requirementAgentSharePct: 30,
      platformFeePct: 0,
    });
    expect(payouts).toEqual({
      totalPool: 200000,
      computedPropertyAgentPayout: 140000,
      computedRequirementAgentPayout: 60000,
      computedPlatformFee: 0,
    });

    const deal: Record<string, unknown> = {
      id: 'deal-202',
      dealCode: 'DEAL-202',
      matchId: 'match-202',
      propertyEnquiryId: 'enq-202',
      buyerRequirementId: 'req-202',
      propertyAgentUserId: 'agent-prop',
      requirementAgentUserId: 'agent-req',
      mentorUserId: null,
      stage: DealStage.COMMISSION_PENDING,
      assistedCreditGranted: false,
      propertyEnquiry: { propertyListingId: 'list-202' },
      commissionSplit: {
        status: CommissionAgreementStatus.MUTUALLY_AGREED,
        propertyAgentSharePct: 70,
        requirementAgentSharePct: 30,
        platformFeePct: 0,
        lockedTermsSnapshotJson: { propertyAgentSharePct: 70, requirementAgentSharePct: 30, platformFeePct: 0 },
      },
      settlement: {
        id: 'set-202',
        sellerCommissionAmount: 100000,
        buyerCommissionAmount: 100000,
        sellerPaymentStatus: DealPaymentVerificationStatus.SUBMITTED,
        buyerPaymentStatus: DealPaymentVerificationStatus.SUBMITTED,
      },
    };

    const enquiryUpdate = jest.fn().mockResolvedValue({});
    const reqUpdate = jest.fn().mockResolvedValue({});
    const matchUpdate = jest.fn().mockResolvedValue({});
    const enqueueMock = jest.fn().mockResolvedValue(undefined);

    const mockPrisma = {
      dealCollaboration: {
        findUnique: jest.fn().mockResolvedValue(deal),
        update: jest.fn().mockResolvedValue({ ...deal, stage: DealStage.DEAL_FAILED }),
      },
      dealCommissionSettlement: { update: jest.fn() },
      agentPropertyEnquiry: { update: enquiryUpdate },
      buyerRequirement: { update: reqUpdate },
      agentMatch: { update: matchUpdate },
      dealFailureRecord: { create: jest.fn().mockResolvedValue({ id: 'fail-1' }) },
      dealActivityEntry: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn().mockImplementation(async (fn) => fn(mockPrisma)),
    };

    const dealsSvc = new DealsService(
      mockPrisma as never,
      { log: jest.fn() } as never,
      {} as never,
      { emitToUser: jest.fn() } as never,
      { recomputeAndPersistProfile: jest.fn().mockResolvedValue({}) } as never,
      { enqueueAsyncMatchingRefresh: enqueueMock } as never,
    );

    // Block settlement when buyer payment is NOT yet verified
    await expect(
      dealsSvc.adminVerifyCommissionSettlement('admin-1', 'deal-202', {
        verifySellerPayment: true,
        verifyBuyerPayment: false,
        finalizeSettlement: true,
        settlementNotes: 'Premature settlement attempt',
      }),
    ).rejects.toThrow(BadRequestException);

    // Failing deal reopens both property enquiry & buyer requirement for rematching
    await dealsSvc.failDealAndReopen(
      { userId: 'agent-prop', email: 'p@test.local', roles: [SystemRole.INDEPENDENT_AGENT], permissions: [] },
      'deal-202',
      {
        failureCategory: 'BUYER_BACKED_OUT',
        reasonDetails: 'Buyer financing fell through after inspection',
        reopenProperty: true,
        reopenRequirement: true,
        replacementRequestedFor: 'NONE',
      },
    );

    expect(matchUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'EXPIRED' } }));
    expect(enquiryUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: { matchingAvailability: B2BMatchingAvailability.FAILED_REOPENED } }),
    );
    expect(reqUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: { availabilityStatus: B2BMatchingAvailability.FAILED_REOPENED } }),
    );
    expect(enqueueMock).toHaveBeenCalled();
  });

  it('Stage 7: resolves inter-agent complaint with bounded ranking adjustment and aggregates B2B reports', async () => {
    const profileUpdate = jest.fn().mockResolvedValue({});
    const mockPrisma = {
      agentComplaint: {
        findUnique: jest.fn().mockResolvedValue({ id: 'cmp-1', respondentUserId: 'agent-bad', status: 'OPEN' }),
        update: jest.fn().mockResolvedValue({ id: 'cmp-1', status: 'RESOLVED', rankingImpactApplied: -15 }),
        count: jest.fn().mockResolvedValue(1),
      },
      agentOnboardingProfile: {
        findUnique: jest.fn().mockResolvedValue({ userId: 'agent-bad', rankingScore: 10 }),
        update: profileUpdate,
        count: jest.fn().mockResolvedValue(4),
      },
      agentPropertyEnquiry: { count: jest.fn().mockResolvedValue(2) },
      buyerRequirement: { count: jest.fn().mockResolvedValue(3) },
      agentMatch: { count: jest.fn().mockResolvedValue(5) },
      dealCollaboration: { groupBy: jest.fn().mockResolvedValue([{ stage: DealStage.DEAL_CLOSED, _count: { stage: 2 } }]) },
      dealAdvancePayment: { count: jest.fn().mockResolvedValue(1) },
      dealCommissionSettlement: { count: jest.fn().mockResolvedValue(1) },
    };

    const dealsSvc = new DealsService(
      mockPrisma as never,
      { log: jest.fn() } as never,
      {} as never,
      { emitToUser: jest.fn() } as never,
      { recomputeAndPersistProfile: jest.fn() } as never,
    );

    await dealsSvc.adminResolveComplaint('admin-1', 'cmp-1', {
      status: 'RESOLVED',
      resolutionNotes: 'Confirmed circumvention warning; -15 ranking adjustment applied.',
      rankingImpactApplied: -15,
    });
    expect(profileUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: { rankingScore: 0 } }));

    const report = await dealsSvc.adminGetB2BReports();
    expect(report.dealsByStage).toEqual([{ stage: DealStage.DEAL_CLOSED, count: 2 }]);
    expect(report.openComplaints).toBe(1);
  });
});
