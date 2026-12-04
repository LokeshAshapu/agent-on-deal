import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  AgentLegalEligibilityStatus,
  AgentMentorshipStatus,
  AgentOnboardingTrack,
  AgentTrainingStatus,
  Prisma,
  TrainingMediaType,
  VerificationStatus,
} from '@prisma/client';
import { PERMISSIONS, SystemRole } from '@aod/types';
import {
  assignMentorSchema,
  createTrainingModuleSchema,
  presignVerificationUploadSchema,
  reviewAgentReraSchema,
  reviewAssistedDealSchema,
  selectOnboardingTrackSchema,
  submitAssessmentSchema,
  submitAssistedDealSchema,
  submitReraCertificateSchema,
  toggleSeniorMentorSchema,
} from '@aod/validation';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.module';
import {
  AuthenticatedRequestUser,
  CurrentUser,
  RequirePermissions,
  RequirePlatformRoles,
} from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { IntegrationsModule, IntegrationsService } from '../integrations/integrations.module';
import { RealtimeGateway } from '../realtime/realtime.module';

interface TrainingQuestionDef {
  id: string;
  prompt: string;
  options: string[];
  correctOptionIndex: number;
}

const STARTER_CURRICULUM: Array<{
  code: string;
  title: string;
  description: string;
  mediaType: TrainingMediaType;
  mediaUrl: string;
  studyNotes: string;
  durationMinutes: number;
  sortOrder: number;
  passingScorePct: number;
  questions: TrainingQuestionDef[];
}> = [
  {
    code: 'MOD-AOD-FOUNDATIONS-01',
    title: 'AOD Agent-to-Agent Ethics, Mandates & Non-Poaching Charter',
    description:
      'Audio briefing covering exclusive party representation, digital commission mandates, and confidentiality rules across AOD Deal Rooms.',
    mediaType: TrainingMediaType.AUDIO_PODCAST,
    mediaUrl: '/audio/aod-charter-foundations.mp3',
    studyNotes:
      '1. Every property enquiry requires explicit seller mandate consent before platform matching.\n2. Every buyer requirement requires buyer genuinity validation and mandate confirmation.\n3. Counterparty seller/buyer contact details stay restricted to the representing agent inside authorized Deal Rooms.',
    durationMinutes: 14,
    sortOrder: 1,
    passingScorePct: 70,
    questions: [
      {
        id: 'q1',
        prompt: 'When does a seller-represented property become eligible for AOD Agent-to-Agent matching?',
        options: [
          'Only after property checklist completion, seller commission mandate consent, and verification approval',
          'Immediately as soon as an unverified draft is saved',
          'Only after a customer creates a buyer account on :3000',
        ],
        correctOptionIndex: 0,
      },
      {
        id: 'q2',
        prompt: 'Who represents and coordinates with the buyer throughout a collaborative B2B deal?',
        options: [
          'Both parties switch to an automated customer chatbot',
          'The requirement-side agent coordinates their buyer alongside the property-side agent coordinating the seller',
          'Neither agent participates after matching',
        ],
        correctOptionIndex: 1,
      },
      {
        id: 'q3',
        prompt: 'How are commission sharing percentages determined between two collaborating agents on AOD?',
        options: [
          'Always locked to a universal 50:50 split',
          'Negotiated and explicitly agreed by both collaborating agents per deal before settlement',
          'Decided randomly after bank transfer',
        ],
        correctOptionIndex: 1,
      },
    ],
  },
  {
    code: 'MOD-RERA-COMPLIANCE-02',
    title: 'RERA Registration Standards, Title Checklists & Missing-Document Advisories',
    description:
      'Podcast & compliance guide on statutory RERA agent licensing, assisted deal mentorship milestones, and property-type checklists.',
    mediaType: TrainingMediaType.VIDEO_LESSON,
    mediaUrl: '/video/rera-compliance-guide.mp4',
    studyNotes:
      '1. Five assisted deals under a senior mentor builds practical execution capability and unlocks the mentorship milestone, NOT statutory RERA authorization.\n2. Agents operating where RERA registration is legally required must upload and verify their RERA certificate before independent deal authorization.\n3. Missing checklist items must be logged with remediation advice and realistic timelines.',
    durationMinutes: 18,
    sortOrder: 2,
    passingScorePct: 70,
    questions: [
      {
        id: 'q1',
        prompt: 'Does completing 5 assisted deals replace legally required RERA registration?',
        options: [
          'Yes, 5 assisted deals exempts agents from RERA laws permanently',
          'No. Five assisted deals satisfies the mentorship milestone only; statutory RERA verification remains required where RERA applies',
          'Only if the property price exceeds budget by 10%',
        ],
        correctOptionIndex: 1,
      },
      {
        id: 'q2',
        prompt: 'What must an agent do when a required document is missing from the property-type verification checklist?',
        options: [
          'Ignore the checklist item and mark it verified',
          'Document the missing item, advise acquisition steps, and record target timelines before matching',
          'Create a fake customer login and skip consent',
        ],
        correctOptionIndex: 1,
      },
      {
        id: 'q3',
        prompt: 'What tolerance band does the Super Admin configure for price-vs-budget matching?',
        options: ['1% to 2%', '10% to 20%', '50% to 75%'],
        correctOptionIndex: 1,
      },
    ],
  },
  {
    code: 'MOD-DEAL-EXECUTION-03',
    title: 'Buyer Genuinity, Advance Verification, Registration Milestones & Commission Settlement',
    description:
      'Step-by-step operational guide to qualifying buyers/tenants, verifying advance bank transfers, managing registration delays, and closing deals cleanly.',
    mediaType: TrainingMediaType.STUDY_GUIDE,
    mediaUrl: '/guides/deal-execution-playbook.pdf',
    studyNotes:
      '1. Validate buyer/tenant budget readiness and timeline genuinity prior to submitting a requirement.\n2. Upload advance payment receipts and propose registration dates promptly once terms are mutually agreed.\n3. Delayed registrations require documented reasons; failed deals reopen verified properties/requirements for fresh matching.',
    durationMinutes: 16,
    sortOrder: 3,
    passingScorePct: 70,
    questions: [
      {
        id: 'q1',
        prompt: 'What happens to a verified property enquiry and buyer requirement if an active collaboration fails before closing?',
        options: [
          'Both records are permanently deleted',
          'Failure reasons are logged and verified property/requirement records can be reopened for fresh matching',
          'Agents receive automatic commission payout anyway',
        ],
        correctOptionIndex: 1,
      },
      {
        id: 'q2',
        prompt: 'What is required before commission settlement can be finalized?',
        options: [
          'Both agents agreed commission split terms PLUS verified bank-transfer commission receipts',
          'Verbally mentioning commission over phone without records',
          'Only Admin clicking a guess',
        ],
        correctOptionIndex: 0,
      },
    ],
  },
];

export interface AgentEligibilityComputationInput {
  track: AgentOnboardingTrack;
  trainingStatus: AgentTrainingStatus;
  averageAssessmentScore: number;
  requiresReraRegistration: boolean;
  reraVerificationStatus: VerificationStatus;
  hasActiveMentor: boolean;
  assistedDealsCount: number;
  assistedDealsMilestoneTarget: number;
  closedDealsCount?: number;
}

export function computeAgentEligibilityState(input: AgentEligibilityComputationInput): {
  mentorshipStatus: AgentMentorshipStatus;
  mentorshipMilestoneCompleted: boolean;
  legalEligibilityStatus: AgentLegalEligibilityStatus;
  legalEligible: boolean;
  independentWorkEligible: boolean;
  rankingScore: number;
  rankingTier: string;
  eligibilityNotes: string;
} {
  const mentorshipMilestoneCompleted = input.assistedDealsCount >= input.assistedDealsMilestoneTarget;

  let mentorshipStatus: AgentMentorshipStatus;
  if (input.track === AgentOnboardingTrack.EXPERIENCED_RERA) {
    mentorshipStatus = mentorshipMilestoneCompleted
      ? AgentMentorshipStatus.MILESTONE_COMPLETED
      : input.hasActiveMentor
        ? AgentMentorshipStatus.ACTIVE
        : AgentMentorshipStatus.NOT_REQUIRED;
  } else if (mentorshipMilestoneCompleted) {
    mentorshipStatus = AgentMentorshipStatus.MILESTONE_COMPLETED;
  } else if (input.hasActiveMentor) {
    mentorshipStatus = AgentMentorshipStatus.ACTIVE;
  } else {
    mentorshipStatus = AgentMentorshipStatus.PENDING_ASSIGNMENT;
  }

  // Statutory RERA authorization check: NEVER replaced by assistedDealsCount!
  let legalEligible = false;
  let legalEligibilityStatus: AgentLegalEligibilityStatus;
  if (!input.requiresReraRegistration) {
    legalEligible = true;
    legalEligibilityStatus = AgentLegalEligibilityStatus.EXEMPT_NON_RERA_JURISDICTION;
  } else if (input.reraVerificationStatus === VerificationStatus.VERIFIED) {
    legalEligible = true;
    legalEligibilityStatus = AgentLegalEligibilityStatus.LEGAL_ELIGIBLE;
  } else if (input.reraVerificationStatus === VerificationStatus.REJECTED) {
    legalEligible = false;
    legalEligibilityStatus = AgentLegalEligibilityStatus.RESTRICTED;
  } else {
    legalEligible = false;
    legalEligibilityStatus = AgentLegalEligibilityStatus.PENDING_REQUIREMENTS;
  }

  const trainingCompleted = input.trainingStatus === AgentTrainingStatus.COMPLETED;

  // Independent work gate requires BOTH training AND legal eligibility,
  // plus for inexperienced/non-RERA tracks either the mentorship milestone OR verified RERA alongside legal eligibility.
  let independentWorkEligible = false;
  if (trainingCompleted && legalEligible) {
    if (input.track === AgentOnboardingTrack.EXPERIENCED_RERA) {
      independentWorkEligible = true;
    } else {
      independentWorkEligible =
        mentorshipMilestoneCompleted || input.reraVerificationStatus === VerificationStatus.VERIFIED;
    }
  }

  // Build transparent explanation note
  const blockers: string[] = [];
  if (!trainingCompleted) blockers.push('Complete all required training modules and assessments');
  if (input.requiresReraRegistration && !legalEligible) {
    blockers.push('Upload and obtain Super Admin verification for required RERA registration');
  }
  if (
    input.track !== AgentOnboardingTrack.EXPERIENCED_RERA &&
    !mentorshipMilestoneCompleted &&
    input.reraVerificationStatus !== VerificationStatus.VERIFIED
  ) {
    blockers.push(
      `Complete senior-agent mentorship milestone (${input.assistedDealsCount}/${input.assistedDealsMilestoneTarget} assisted deals)`,
    );
  }

  const eligibilityNotes =
    blockers.length === 0
      ? 'Training, legal RERA standing, and track milestones satisfied. Authorized for independent Agent-to-Agent deals.'
      : `Independent work restricted: ${blockers.join('; ')}.`;

  // Ranking score (0 - 100) weighted honestly across verifiable facts
  const trainingWeight = Math.min(40, (Math.max(0, input.averageAssessmentScore) / 100) * 40);
  const reraWeight = input.reraVerificationStatus === VerificationStatus.VERIFIED ? 25 : !input.requiresReraRegistration ? 15 : 0;
  const mentorshipWeight = Math.min(20, (Math.min(input.assistedDealsCount, 5) / 5) * 20);
  const dealWeight = Math.min(15, (input.closedDealsCount ?? 0) * 3);
  const rankingScore = Number((trainingWeight + reraWeight + mentorshipWeight + dealWeight).toFixed(1));
  const rankingTier =
    rankingScore >= 85 ? 'PLATINUM' : rankingScore >= 70 ? 'GOLD' : rankingScore >= 50 ? 'SILVER' : 'BRONZE';

  return {
    mentorshipStatus,
    mentorshipMilestoneCompleted,
    legalEligibilityStatus,
    legalEligible,
    independentWorkEligible,
    rankingScore,
    rankingTier,
    eligibilityNotes,
  };
}

@Injectable()
export class AgentOnboardingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly integrations: IntegrationsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async ensureStarterCurriculum(): Promise<void> {
    if (process.env.SKIP_DB_CONNECT === 'true') return;
    const count = await this.prisma.trainingModule.count();
    if (count > 0) return;

    for (const mod of STARTER_CURRICULUM) {
      await this.prisma.trainingModule.upsert({
        where: { code: mod.code },
        update: {},
        create: {
          code: mod.code,
          title: mod.title,
          description: mod.description,
          mediaType: mod.mediaType,
          mediaUrl: mod.mediaUrl,
          studyNotes: mod.studyNotes,
          durationMinutes: mod.durationMinutes,
          sortOrder: mod.sortOrder,
          isRequired: true,
          passingScorePct: mod.passingScorePct,
          questionsJson: mod.questions as unknown as Prisma.InputJsonValue,
        },
      });
    }
  }

  async ensureProfile(userId: string) {
    let profile = await this.prisma.agentOnboardingProfile.findUnique({ where: { userId } });
    if (!profile) {
      const userProfile = await this.prisma.userProfile.findUnique({ where: { userId } });
      profile = await this.prisma.agentOnboardingProfile.create({
        data: {
          userId,
          track: userProfile?.reraAgentRegistration
            ? AgentOnboardingTrack.EXPERIENCED_RERA
            : AgentOnboardingTrack.NEW_NO_RERA,
          requiresReraRegistration: true,
          reraRegistrationNumber: userProfile?.reraAgentRegistration ?? null,
          yearsExperienceDeclared: userProfile?.experienceYears ?? 0,
        },
      });
    }
    return profile;
  }

  async recomputeAndPersistProfile(userId: string) {
    await this.ensureStarterCurriculum();
    const profile = await this.ensureProfile(userId);

    const [modules, progressRows, activeMentor, verifiedAssistedCount, closedDealsCount] = await Promise.all([
      this.prisma.trainingModule.findMany({
        where: { isActive: true, isRequired: true, applicableTracks: { has: profile.track } },
        select: { id: true },
      }),
      this.prisma.trainingProgress.findMany({
        where: { userId },
      }),
      this.prisma.mentorshipAssignment.findFirst({
        where: { menteeUserId: userId, status: 'ACTIVE' },
        select: { id: true },
      }),
      this.prisma.assistedDealRecord.count({
        where: { menteeUserId: userId, mentorSignedOff: true, adminVerified: true },
      }),
      this.prisma.dealCollaboration.count({
        where: {
          stage: 'DEAL_CLOSED',
          OR: [{ propertyAgentUserId: userId }, { requirementAgentUserId: userId }],
        },
      }),
    ]);

    const requiredIds = new Set(modules.map((m) => m.id));
    const passedRequired = progressRows.filter((p) => requiredIds.has(p.moduleId) && p.passed);
    const anyProgress = progressRows.filter((p) => requiredIds.has(p.moduleId));

    const requiredModulesCount = requiredIds.size;
    const completedModulesCount = passedRequired.length;
    const trainingStatus =
      requiredModulesCount > 0 && completedModulesCount >= requiredModulesCount
        ? AgentTrainingStatus.COMPLETED
        : anyProgress.length > 0
          ? AgentTrainingStatus.IN_PROGRESS
          : AgentTrainingStatus.NOT_STARTED;

    const scored = progressRows.filter((p) => p.lastScorePct !== null);
    const averageAssessmentScore =
      scored.length > 0
        ? Number((scored.reduce((acc, s) => acc + (s.lastScorePct ?? 0), 0) / scored.length).toFixed(1))
        : 0;

    const computed = computeAgentEligibilityState({
      track: profile.track,
      trainingStatus,
      averageAssessmentScore,
      requiresReraRegistration: profile.requiresReraRegistration,
      reraVerificationStatus: profile.reraVerificationStatus,
      hasActiveMentor: Boolean(activeMentor),
      assistedDealsCount: verifiedAssistedCount,
      assistedDealsMilestoneTarget: profile.assistedDealsMilestoneTarget,
      closedDealsCount,
    });

    const updated = await this.prisma.agentOnboardingProfile.update({
      where: { userId },
      data: {
        trainingStatus,
        completedModulesCount,
        requiredModulesCount,
        averageAssessmentScore,
        trainingCompletedAt:
          trainingStatus === AgentTrainingStatus.COMPLETED ? profile.trainingCompletedAt ?? new Date() : null,
        mentorshipStatus: computed.mentorshipStatus,
        assistedDealsCount: verifiedAssistedCount,
        mentorshipMilestoneCompleted: computed.mentorshipMilestoneCompleted,
        mentorshipMilestoneCompletedAt: computed.mentorshipMilestoneCompleted
          ? profile.mentorshipMilestoneCompletedAt ?? new Date()
          : null,
        legalEligibilityStatus: computed.legalEligibilityStatus,
        legalEligible: computed.legalEligible,
        independentWorkEligible: computed.independentWorkEligible,
        eligibilityNotes: computed.eligibilityNotes,
        rankingScore: computed.rankingScore,
        rankingTier: computed.rankingTier,
      },
    });

    return updated;
  }

  async getMyOnboardingOverview(userId: string) {
    const profile = await this.recomputeAndPersistProfile(userId);
    const [activeMentorship, assistedDeals, rankingLeaderboard] = await Promise.all([
      this.prisma.mentorshipAssignment.findFirst({
        where: { menteeUserId: userId, status: 'ACTIVE' },
        include: {
          mentor: {
            select: {
              id: true,
              fullName: true,
              slug: true,
              agentOnboardingProfile: {
                select: { rankingTier: true, rankingScore: true, reraRegistrationNumber: true, reraVerificationStatus: true },
              },
            },
          },
        },
      }),
      this.prisma.assistedDealRecord.findMany({
        where: { menteeUserId: userId },
        include: { mentor: { select: { id: true, fullName: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.agentOnboardingProfile.count({
        where: { rankingScore: { gt: profile.rankingScore } },
      }),
    ]);

    return {
      profile,
      activeMentorship,
      assistedDeals,
      platformRankPosition: rankingLeaderboard + 1,
    };
  }

  async selectTrack(userId: string, dto: ReturnType<typeof selectOnboardingTrackSchema.parse>) {
    await this.ensureProfile(userId);
    await this.prisma.agentOnboardingProfile.update({
      where: { userId },
      data: {
        track: dto.track as AgentOnboardingTrack,
        requiresReraRegistration: dto.requiresReraRegistration,
        yearsExperienceDeclared: dto.yearsExperienceDeclared,
        ...(dto.reraRegistrationNumber !== undefined ? { reraRegistrationNumber: dto.reraRegistrationNumber } : {}),
        ...(dto.reraStateCode !== undefined ? { reraStateCode: dto.reraStateCode } : {}),
        serviceCityIds: dto.serviceCityIds,
        serviceLocalityIds: dto.serviceLocalityIds,
        ...(dto.bio !== undefined ? { bio: dto.bio } : {}),
      },
    });
    if (dto.reraRegistrationNumber) {
      await this.prisma.userProfile.updateMany({
        where: { userId },
        data: { reraAgentRegistration: dto.reraRegistrationNumber, experienceYears: dto.yearsExperienceDeclared },
      });
    }
    await this.audit.log({
      actorUserId: userId,
      action: 'AGENT_TRACK_SELECTED',
      resourceType: 'AGENT_ONBOARDING',
      resourceId: userId,
      metadata: { track: dto.track, requiresReraRegistration: dto.requiresReraRegistration },
    });
    return this.recomputeAndPersistProfile(userId);
  }

  async presignReraCertificate(
    userId: string,
    dto: ReturnType<typeof presignVerificationUploadSchema.parse>,
  ) {
    const cleanName = dto.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const objectKey = `verification/${userId}/rera-${Date.now()}-${cleanName}`;
    return this.integrations.createPresignedUpload({
      objectKey,
      contentType: dto.contentType,
      visibility: 'private',
    });
  }

  async submitReraCertificate(userId: string, dto: ReturnType<typeof submitReraCertificateSchema.parse>) {
    const cleanKey = dto.reraCertificateObjectKey.replace(/\\/g, '/').replace(/^\/+/, '').trim();
    if (!cleanKey || cleanKey.includes('..') || !cleanKey.startsWith(`verification/${userId}/`)) {
      throw new ForbiddenException({
        code: 'INVALID_DOCUMENT_SCOPE',
        message: `RERA certificate objectKey must belong strictly to verification/${userId}/`,
      });
    }

    await this.ensureProfile(userId);
    await this.prisma.$transaction(async (tx) => {
      await tx.agentOnboardingProfile.update({
        where: { userId },
        data: {
          reraRegistrationNumber: dto.reraRegistrationNumber,
          reraStateCode: dto.reraStateCode,
          reraCertificateObjectKey: cleanKey,
          reraCertificateFileName: dto.reraCertificateFileName,
          reraVerificationStatus: VerificationStatus.PENDING,
        },
      });
      await tx.userProfile.updateMany({
        where: { userId },
        data: { reraAgentRegistration: dto.reraRegistrationNumber, verificationStatus: VerificationStatus.PENDING },
      });
      await tx.verificationCase.create({
        data: {
          subjectType: 'AGENT',
          subjectUserId: userId,
          status: VerificationStatus.PENDING,
          documents: {
            create: {
              docType: 'RERA_AGENT_CERTIFICATE',
              objectKey: cleanKey,
              fileName: dto.reraCertificateFileName,
              isPrivate: true,
            },
          },
        },
      });
    });

    await this.audit.log({
      actorUserId: userId,
      action: 'AGENT_RERA_SUBMITTED',
      resourceType: 'AGENT_ONBOARDING',
      resourceId: userId,
      metadata: { reraRegistrationNumber: dto.reraRegistrationNumber, reraStateCode: dto.reraStateCode },
    });

    return this.recomputeAndPersistProfile(userId);
  }

  async listTrainingModulesForAgent(userId: string) {
    await this.ensureStarterCurriculum();
    const profile = await this.ensureProfile(userId);
    const [modules, progressRows] = await Promise.all([
      this.prisma.trainingModule.findMany({
        where: { isActive: true, applicableTracks: { has: profile.track } },
        orderBy: { sortOrder: 'asc' },
      }),
      this.prisma.trainingProgress.findMany({ where: { userId } }),
    ]);

    const progressMap = new Map(progressRows.map((p) => [p.moduleId, p]));
    return modules.map((m) => {
      const rawQuestions = (Array.isArray(m.questionsJson) ? m.questionsJson : []) as unknown as TrainingQuestionDef[];
      return {
        id: m.id,
        code: m.code,
        title: m.title,
        description: m.description,
        mediaType: m.mediaType,
        mediaUrl: m.mediaUrl,
        studyNotes: m.studyNotes,
        durationMinutes: m.durationMinutes,
        sortOrder: m.sortOrder,
        isRequired: m.isRequired,
        passingScorePct: m.passingScorePct,
        questions: rawQuestions.map((q) => ({
          id: q.id,
          prompt: q.prompt,
          options: q.options,
        })),
        progress: progressMap.get(m.id) ?? null,
      };
    });
  }

  async markModuleMediaCompleted(userId: string, moduleId: string) {
    const mod = await this.prisma.trainingModule.findUnique({ where: { id: moduleId } });
    if (!mod || !mod.isActive) throw new NotFoundException('Training module not found');

    const progress = await this.prisma.trainingProgress.upsert({
      where: { userId_moduleId: { userId, moduleId } },
      update: { mediaCompleted: true },
      create: { userId, moduleId, mediaCompleted: true },
    });
    return progress;
  }

  async submitModuleAssessment(
    userId: string,
    moduleId: string,
    dto: ReturnType<typeof submitAssessmentSchema.parse>,
  ) {
    const mod = await this.prisma.trainingModule.findUnique({ where: { id: moduleId } });
    if (!mod || !mod.isActive) throw new NotFoundException('Training module not found');

    const questions = (Array.isArray(mod.questionsJson) ? mod.questionsJson : []) as unknown as TrainingQuestionDef[];
    if (questions.length === 0) {
      throw new BadRequestException('Assessment has no configured questions');
    }

    const answerMap = new Map(dto.answers.map((a) => [a.questionId, a.selectedOptionIndex]));
    let correct = 0;
    for (const q of questions) {
      if (answerMap.get(q.id) === q.correctOptionIndex) {
        correct += 1;
      }
    }
    const scorePct = Number(((correct / questions.length) * 100).toFixed(1));
    const passed = scorePct >= mod.passingScorePct;

    await this.prisma.$transaction(async (tx) => {
      await tx.assessmentAttempt.create({
        data: {
          userId,
          moduleId,
          answersJson: dto.answers as unknown as Prisma.InputJsonValue,
          scorePct,
          passed,
        },
      });
      const existing = await tx.trainingProgress.findUnique({
        where: { userId_moduleId: { userId, moduleId } },
      });
      await tx.trainingProgress.upsert({
        where: { userId_moduleId: { userId, moduleId } },
        update: {
          mediaCompleted: true,
          lastScorePct: scorePct,
          passed: existing?.passed || passed,
          attemptCount: { increment: 1 },
          completedAt: passed && !existing?.completedAt ? new Date() : existing?.completedAt ?? null,
        },
        create: {
          userId,
          moduleId,
          mediaCompleted: true,
          lastScorePct: scorePct,
          passed,
          attemptCount: 1,
          completedAt: passed ? new Date() : null,
        },
      });
    });

    const updatedProfile = await this.recomputeAndPersistProfile(userId);
    if (passed && updatedProfile.trainingStatus === AgentTrainingStatus.COMPLETED) {
      await this.prisma.notification.create({
        data: {
          userId,
          title: 'Agent Training & Assessment Qualified',
          body: `Initial ranking assigned: ${updatedProfile.rankingTier} (${updatedProfile.rankingScore}). Check your RERA & mentorship status.`,
          category: 'ONBOARDING',
          actionUrl: '/onboarding',
        },
      });
      this.realtime.emitToUser(userId, 'agent.track_updated', updatedProfile);
    }

    return {
      scorePct,
      passed,
      passingScorePct: mod.passingScorePct,
      correctCount: correct,
      totalQuestions: questions.length,
      profile: updatedProfile,
    };
  }

  async getMentorshipWorkspace(userId: string) {
    const profile = await this.recomputeAndPersistProfile(userId);
    const [asMentee, asMentor, menteeAssistedDeals, pendingMentorReviews] = await Promise.all([
      this.prisma.mentorshipAssignment.findMany({
        where: { menteeUserId: userId },
        include: {
          mentor: {
            select: {
              id: true,
              fullName: true,
              agentOnboardingProfile: { select: { rankingTier: true, rankingScore: true, reraRegistrationNumber: true } },
            },
          },
        },
        orderBy: { startedAt: 'desc' },
      }),
      this.prisma.mentorshipAssignment.findMany({
        where: { mentorUserId: userId, status: 'ACTIVE' },
        include: {
          mentee: {
            select: {
              id: true,
              fullName: true,
              agentOnboardingProfile: true,
            },
          },
        },
      }),
      this.prisma.assistedDealRecord.findMany({
        where: { menteeUserId: userId },
        include: { mentor: { select: { id: true, fullName: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.assistedDealRecord.findMany({
        where: { mentorUserId: userId, mentorSignedOff: false },
        include: { mentee: { select: { id: true, fullName: true } } },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      profile,
      asMentee,
      asMentor,
      menteeAssistedDeals,
      pendingMentorReviews,
    };
  }

  async submitAssistedDeal(userId: string, dto: ReturnType<typeof submitAssistedDealSchema.parse>) {
    const activeMentor = await this.prisma.mentorshipAssignment.findFirst({
      where: { menteeUserId: userId, status: 'ACTIVE' },
    });
    if (!activeMentor) {
      throw new BadRequestException({
        code: 'NO_ACTIVE_MENTOR',
        message: 'You must have an assigned Senior Mentor before logging an assisted deal.',
      });
    }
    const created = await this.prisma.assistedDealRecord.create({
      data: {
        menteeUserId: userId,
        mentorUserId: activeMentor.mentorUserId,
        dealCollaborationId: dto.dealCollaborationId ?? null,
        propertyListingId: dto.propertyListingId ?? null,
        buyerRequirementId: dto.buyerRequirementId ?? null,
        summary: dto.summary,
      },
    });
    await this.prisma.notification.create({
      data: {
        userId: activeMentor.mentorUserId,
        title: 'Mentee Assisted Deal Awaiting Sign-Off',
        body: `Your mentee logged an assisted deal: ${dto.summary.slice(0, 80)}`,
        category: 'MENTORSHIP',
        actionUrl: '/mentorship',
      },
    });
    return created;
  }

  async mentorSignOffAssistedDeal(
    mentorUserId: string,
    recordId: string,
    dto: ReturnType<typeof reviewAssistedDealSchema.parse>,
  ) {
    const rec = await this.prisma.assistedDealRecord.findUnique({ where: { id: recordId } });
    if (!rec) throw new NotFoundException('Assisted deal record not found');
    if (rec.mentorUserId !== mentorUserId) {
      throw new ForbiddenException('Only the assigned Senior Mentor can sign off this assisted deal');
    }
    const updated = await this.prisma.assistedDealRecord.update({
      where: { id: recordId },
      data: {
        mentorSignedOff: dto.approved,
        signedOffAt: dto.approved ? new Date() : null,
      },
    });
    await this.recomputeAndPersistProfile(rec.menteeUserId);
    return updated;
  }

  // Admin Operations
  async listAllAgentsForAdmin() {
    await this.ensureStarterCurriculum();
    const agents = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        OR: [
          { agentOnboardingProfile: { isNot: null } },
          {
            userRoles: {
              some: {
                role: {
                  code: {
                    in: [SystemRole.INDEPENDENT_AGENT, SystemRole.AGENCY_OWNER, SystemRole.AGENCY_MANAGER, SystemRole.AGENCY_AGENT],
                  },
                },
              },
            },
          },
        ],
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        emailVerified: true,
        status: true,
        userRoles: { include: { role: { select: { code: true } } } },
        agentOnboardingProfile: true,
        mentorshipAsMentee: {
          where: { status: 'ACTIVE' },
          include: { mentor: { select: { id: true, fullName: true } } },
        },
        _count: { select: { submittedPropEnquiries: true, submittedRequirements: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    const pendingAssistedDeals = await this.prisma.assistedDealRecord.findMany({
      where: { mentorSignedOff: true, adminVerified: false },
      include: {
        mentee: { select: { id: true, fullName: true, email: true } },
        mentor: { select: { id: true, fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const modules = await this.prisma.trainingModule.findMany({ orderBy: { sortOrder: 'asc' } });

    return { agents, pendingAssistedDeals, trainingModules: modules };
  }

  async adminReviewRera(
    adminId: string,
    agentUserId: string,
    dto: ReturnType<typeof reviewAgentReraSchema.parse>,
  ) {
    const existingCore = await this.prisma.agentProfile.findUnique({
      where: { userId: agentUserId },
      select: { approvalStatus: true },
    });
    if (
      existingCore &&
      (existingCore.approvalStatus === 'REJECTED' || existingCore.approvalStatus === 'CHANGES_REQUESTED')
    ) {
      throw new ConflictException({
        code: 'CLEAN_CORE_AUTHORITATIVE_LOCK',
        message:
          'This agent has an authoritative Clean Core review decision. Use /core/admin/agents/:userId/review instead of the legacy RERA queue.',
      });
    }
    const profile = await this.ensureProfile(agentUserId);
    await this.prisma.$transaction(async (tx) => {
      await tx.agentOnboardingProfile.update({
        where: { userId: agentUserId },
        data: {
          reraVerificationStatus: dto.status as VerificationStatus,
          reraVerifiedAt: dto.status === 'VERIFIED' ? new Date() : null,
          reraReviewerUserId: adminId,
          reraReviewerNotes: dto.reviewNotes,
          ...(dto.requiresReraRegistration !== undefined
            ? { requiresReraRegistration: dto.requiresReraRegistration }
            : {}),
        },
      });
      await tx.userProfile.updateMany({
        where: { userId: agentUserId },
        data: {
          verificationStatus: dto.status as VerificationStatus,
          verifiedAt: dto.status === 'VERIFIED' ? new Date() : null,
        },
      });
      await tx.verificationCase.updateMany({
        where: { subjectUserId: agentUserId, subjectType: 'AGENT', status: VerificationStatus.PENDING },
        data: {
          status: dto.status as VerificationStatus,
          reviewerUserId: adminId,
          reviewNotes: dto.reviewNotes,
        },
      });
    });

    const recomputed = await this.recomputeAndPersistProfile(agentUserId);
    await this.audit.log({
      actorUserId: adminId,
      action: `AGENT_RERA_${dto.status}`,
      resourceType: 'AGENT_ONBOARDING',
      resourceId: profile.id,
      metadata: {
        agentUserId,
        requiresReraRegistration: recomputed.requiresReraRegistration,
        legalEligible: recomputed.legalEligible,
        independentWorkEligible: recomputed.independentWorkEligible,
      },
    });
    await this.prisma.notification.create({
      data: {
        userId: agentUserId,
        title: `RERA Verification ${dto.status}`,
        body: recomputed.eligibilityNotes || dto.reviewNotes,
        category: 'RERA',
        actionUrl: '/onboarding',
      },
    });
    this.realtime.emitToUser(agentUserId, 'rera.verified', recomputed);
    return recomputed;
  }

  async adminToggleSeniorMentor(
    adminId: string,
    agentUserId: string,
    dto: ReturnType<typeof toggleSeniorMentorSchema.parse>,
  ) {
    const profile = await this.ensureProfile(agentUserId);
    if (dto.isApprovedSeniorMentor && profile.requiresReraRegistration && profile.reraVerificationStatus !== VerificationStatus.VERIFIED) {
      throw new BadRequestException({
        code: 'RERA_REQUIRED_FOR_MENTOR',
        message: 'A Senior Mentor requiring RERA must hold verified RERA status first.',
      });
    }
    const updated = await this.prisma.agentOnboardingProfile.update({
      where: { userId: agentUserId },
      data: {
        isApprovedSeniorMentor: dto.isApprovedSeniorMentor,
        maxMenteeCapacity: dto.maxMenteeCapacity,
      },
    });
    await this.audit.log({
      actorUserId: adminId,
      action: dto.isApprovedSeniorMentor ? 'SENIOR_MENTOR_APPROVED' : 'SENIOR_MENTOR_REVOKED',
      resourceType: 'AGENT_ONBOARDING',
      resourceId: updated.id,
      metadata: { agentUserId },
    });
    return updated;
  }

  async adminAssignMentor(adminId: string, dto: ReturnType<typeof assignMentorSchema.parse>) {
    if (dto.menteeUserId === dto.mentorUserId) {
      throw new BadRequestException('Agent cannot mentor themselves');
    }
    const mentorProfile = await this.ensureProfile(dto.mentorUserId);
    if (!mentorProfile.isApprovedSeniorMentor) {
      throw new BadRequestException({
        code: 'MENTOR_NOT_APPROVED',
        message: 'Selected mentor is not approved as a Senior Mentor.',
      });
    }
    const activeCount = await this.prisma.mentorshipAssignment.count({
      where: { mentorUserId: dto.mentorUserId, status: 'ACTIVE' },
    });
    if (activeCount >= mentorProfile.maxMenteeCapacity) {
      throw new BadRequestException('Selected Senior Mentor has reached mentee capacity');
    }

    await this.ensureProfile(dto.menteeUserId);
    const assignment = await this.prisma.$transaction(async (tx) => {
      await tx.mentorshipAssignment.updateMany({
        where: { menteeUserId: dto.menteeUserId, status: 'ACTIVE' },
        data: { status: 'REASSIGNED', endedAt: new Date() },
      });
      return tx.mentorshipAssignment.create({
        data: {
          mentorUserId: dto.mentorUserId,
          menteeUserId: dto.menteeUserId,
          assignedByUserId: adminId,
          notes: dto.notes ?? null,
          status: 'ACTIVE',
        },
      });
    });

    await this.recomputeAndPersistProfile(dto.menteeUserId);
    await this.audit.log({
      actorUserId: adminId,
      action: 'MENTOR_ASSIGNED',
      resourceType: 'MENTORSHIP',
      resourceId: assignment.id,
      metadata: { mentorUserId: dto.mentorUserId, menteeUserId: dto.menteeUserId },
    });
    await this.prisma.notification.create({
      data: {
        userId: dto.menteeUserId,
        title: 'Senior Mentor Assigned',
        body: 'A Senior Agent Mentor has been assigned for your assisted deal training.',
        category: 'MENTORSHIP',
        actionUrl: '/mentorship',
      },
    });
    return assignment;
  }

  async adminVerifyAssistedDeal(
    adminId: string,
    recordId: string,
    dto: ReturnType<typeof reviewAssistedDealSchema.parse>,
  ) {
    const rec = await this.prisma.assistedDealRecord.findUnique({ where: { id: recordId } });
    if (!rec) throw new NotFoundException('Assisted deal record not found');
    const updated = await this.prisma.assistedDealRecord.update({
      where: { id: recordId },
      data: { adminVerified: dto.approved },
    });
    const profile = await this.recomputeAndPersistProfile(rec.menteeUserId);
    await this.audit.log({
      actorUserId: adminId,
      action: dto.approved ? 'ASSISTED_DEAL_VERIFIED' : 'ASSISTED_DEAL_UNVERIFIED',
      resourceType: 'ASSISTED_DEAL',
      resourceId: recordId,
      metadata: {
        menteeUserId: rec.menteeUserId,
        assistedDealsCount: profile.assistedDealsCount,
        mentorshipMilestoneCompleted: profile.mentorshipMilestoneCompleted,
        legalEligible: profile.legalEligible,
      },
    });
    return { record: updated, profile };
  }

  async adminUpsertTrainingModule(adminId: string, dto: ReturnType<typeof createTrainingModuleSchema.parse>) {
    const mod = await this.prisma.trainingModule.upsert({
      where: { code: dto.code.toUpperCase() },
      update: {
        title: dto.title,
        description: dto.description,
        mediaType: dto.mediaType as TrainingMediaType,
        mediaUrl: dto.mediaUrl,
        studyNotes: dto.studyNotes,
        durationMinutes: dto.durationMinutes,
        applicableTracks: dto.applicableTracks as AgentOnboardingTrack[],
        sortOrder: dto.sortOrder,
        isRequired: dto.isRequired,
        passingScorePct: dto.passingScorePct,
        questionsJson: dto.questions as unknown as Prisma.InputJsonValue,
        isActive: true,
      },
      create: {
        code: dto.code.toUpperCase(),
        title: dto.title,
        description: dto.description,
        mediaType: dto.mediaType as TrainingMediaType,
        mediaUrl: dto.mediaUrl,
        studyNotes: dto.studyNotes,
        durationMinutes: dto.durationMinutes,
        applicableTracks: dto.applicableTracks as AgentOnboardingTrack[],
        sortOrder: dto.sortOrder,
        isRequired: dto.isRequired,
        passingScorePct: dto.passingScorePct,
        questionsJson: dto.questions as unknown as Prisma.InputJsonValue,
      },
    });
    await this.audit.log({
      actorUserId: adminId,
      action: 'TRAINING_MODULE_UPSERTED',
      resourceType: 'TRAINING_MODULE',
      resourceId: mod.id,
      metadata: { code: mod.code },
    });
    return mod;
  }

  async getSignedReraCertificateForAdmin(adminId: string, agentUserId: string) {
    const profile = await this.prisma.agentOnboardingProfile.findUnique({ where: { userId: agentUserId } });
    if (!profile?.reraCertificateObjectKey) {
      throw new NotFoundException('RERA certificate not uploaded for this agent');
    }
    await this.audit.log({
      actorUserId: adminId,
      action: 'ADMIN_RERA_CERT_DOWNLOADED',
      resourceType: 'AGENT_ONBOARDING',
      resourceId: profile.id,
    });
    return this.integrations.createPresignedDownload({
      objectKey: profile.reraCertificateObjectKey,
      visibility: 'private',
    });
  }
}

@ApiTags('Agent Onboarding, Training, RERA & Mentorship')
@ApiBearerAuth()
@Controller('agent-onboarding')
export class AgentOnboardingController {
  constructor(private readonly service: AgentOnboardingService) {}

  @Get('me')
  getMyOverview(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.service.getMyOnboardingOverview(user.userId);
  }

  @Post('track')
  selectTrack(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(selectOnboardingTrackSchema))
    dto: ReturnType<typeof selectOnboardingTrackSchema.parse>,
  ) {
    return this.service.selectTrack(user.userId, dto);
  }

  @Post('rera/presign')
  presignRera(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(presignVerificationUploadSchema))
    dto: ReturnType<typeof presignVerificationUploadSchema.parse>,
  ) {
    return this.service.presignReraCertificate(user.userId, dto);
  }

  @Post('rera')
  submitRera(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(submitReraCertificateSchema))
    dto: ReturnType<typeof submitReraCertificateSchema.parse>,
  ) {
    return this.service.submitReraCertificate(user.userId, dto);
  }

  @Get('training/modules')
  listModules(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.service.listTrainingModulesForAgent(user.userId);
  }

  @Post('training/modules/:moduleId/complete-media')
  completeMedia(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('moduleId', new ParseUUIDPipe()) moduleId: string,
  ) {
    return this.service.markModuleMediaCompleted(user.userId, moduleId);
  }

  @Post('training/modules/:moduleId/attempts')
  submitAttempt(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('moduleId', new ParseUUIDPipe()) moduleId: string,
    @Body(new ZodValidationPipe(submitAssessmentSchema)) dto: ReturnType<typeof submitAssessmentSchema.parse>,
  ) {
    return this.service.submitModuleAssessment(user.userId, moduleId, dto);
  }

  @Get('mentorship/me')
  getMentorship(@CurrentUser() user: AuthenticatedRequestUser) {
    return this.service.getMentorshipWorkspace(user.userId);
  }

  @Post('mentorship/assisted-deals')
  logAssistedDeal(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(submitAssistedDealSchema)) dto: ReturnType<typeof submitAssistedDealSchema.parse>,
  ) {
    return this.service.submitAssistedDeal(user.userId, dto);
  }

  @Post('mentorship/assisted-deals/:id/mentor-signoff')
  mentorSignOff(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(reviewAssistedDealSchema)) dto: ReturnType<typeof reviewAssistedDealSchema.parse>,
  ) {
    return this.service.mentorSignOffAssistedDeal(user.userId, id, dto);
  }

  // Super Admin & Verification Endpoints
  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.MODERATION_STAFF, SystemRole.SUPPORT_ADMIN)
  @RequirePermissions(PERMISSIONS.VERIFICATION_REVIEW)
  @Get('admin/agents')
  adminListAgents() {
    return this.service.listAllAgentsForAdmin();
  }

  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.MODERATION_STAFF)
  @RequirePermissions(PERMISSIONS.VERIFICATION_REVIEW)
  @Get('admin/agents/:userId/rera-certificate')
  adminDownloadReraCert(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('userId', new ParseUUIDPipe()) userId: string,
  ) {
    return this.service.getSignedReraCertificateForAdmin(user.userId, userId);
  }

  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.MODERATION_STAFF)
  @RequirePermissions(PERMISSIONS.VERIFICATION_REVIEW)
  @Patch('admin/agents/:userId/rera')
  adminReviewRera(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body(new ZodValidationPipe(reviewAgentReraSchema)) dto: ReturnType<typeof reviewAgentReraSchema.parse>,
  ) {
    return this.service.adminReviewRera(user.userId, userId, dto);
  }

  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.SUPPORT_ADMIN)
  @RequirePermissions(PERMISSIONS.ADMIN_USERS_MANAGE)
  @Patch('admin/agents/:userId/senior-mentor')
  adminToggleSeniorMentor(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body(new ZodValidationPipe(toggleSeniorMentorSchema)) dto: ReturnType<typeof toggleSeniorMentorSchema.parse>,
  ) {
    return this.service.adminToggleSeniorMentor(user.userId, userId, dto);
  }

  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.SUPPORT_ADMIN)
  @RequirePermissions(PERMISSIONS.ADMIN_USERS_MANAGE)
  @Post('admin/mentorship/assign')
  adminAssignMentor(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(assignMentorSchema)) dto: ReturnType<typeof assignMentorSchema.parse>,
  ) {
    return this.service.adminAssignMentor(user.userId, dto);
  }

  @RequirePlatformRoles(SystemRole.SUPER_ADMIN, SystemRole.MODERATION_STAFF)
  @RequirePermissions(PERMISSIONS.VERIFICATION_REVIEW)
  @Patch('admin/assisted-deals/:id/verify')
  adminVerifyAssistedDeal(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(reviewAssistedDealSchema)) dto: ReturnType<typeof reviewAssistedDealSchema.parse>,
  ) {
    return this.service.adminVerifyAssistedDeal(user.userId, id, dto);
  }

  @RequirePlatformRoles(SystemRole.SUPER_ADMIN)
  @RequirePermissions(PERMISSIONS.ADMIN_SETTINGS_MANAGE)
  @Post('admin/training/modules')
  adminUpsertModule(
    @CurrentUser() user: AuthenticatedRequestUser,
    @Body(new ZodValidationPipe(createTrainingModuleSchema))
    dto: ReturnType<typeof createTrainingModuleSchema.parse>,
  ) {
    return this.service.adminUpsertTrainingModule(user.userId, dto);
  }
}

@Module({
  imports: [IntegrationsModule],
  controllers: [AgentOnboardingController],
  providers: [AgentOnboardingService],
  exports: [AgentOnboardingService],
})
export class AgentOnboardingModule {}
