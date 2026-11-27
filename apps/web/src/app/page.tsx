'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Award,
  BookOpenCheck,
  Building2,
  CheckCircle2,
  ChevronDown,
  GitCompareArrows,
  Handshake,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { Badge, Card, CardContent, buttonVariants } from '@aod/ui';
import { apiClient } from '@/lib/store';

interface HomepagePayload {
  featuredAgencies: Array<{
    id: string;
    slug: string;
    name: string;
    tagline?: string | null;
    verificationStatus: string;
    city?: { name: string } | null;
    _count: { listings: number; members: number };
  }>;
  blogs: Array<{ id: string; slug: string; title: string; excerpt: string; category: string }>;
  faqs: Array<{ id: string; category: string; question: string; answer: string }>;
}

const ONBOARDING_TRACKS = [
  {
    code: 'Track 1',
    title: 'New Agent Without Experience or RERA',
    badge: 'Guided Apprenticeship',
    steps: [
      'Register & complete mandatory AOD audio/video podcasts + assessments',
      'Receive initial platform ranking & RERA application guidance',
      'Work under an approved Senior Agent Mentor (5 assisted deals milestone)',
      'Upload verified RERA certificate before independent deal authorization',
    ],
  },
  {
    code: 'Track 2',
    title: 'Experienced Agent Without RERA',
    badge: 'Compliance Transition',
    steps: [
      'Declare prior market experience & complete assessment modules',
      'Receive RERA certification preparation & verification support',
      'Collaborate under Senior Mentor supervision until statutory RERA check',
      'Track training, mentorship milestone, legal status & independent status separately',
    ],
  },
  {
    code: 'Track 3',
    title: 'Experienced RERA-Registered Agent',
    badge: 'Direct Verification Path',
    steps: [
      'Submit active RERA registration number & private certificate upload',
      'Complete AOD ethics, mandate & deal-room training assessments',
      'Earn verified ranking tier upon Super Admin RERA approval',
      'Submit property enquiries, buyer requirements & close collaborative deals independently',
    ],
  },
];

const DEAL_LIFECYCLE_STEPS = [
  {
    icon: ShieldCheck,
    title: '1. Agent Intake & Checklists',
    desc: 'Agents submit verified Property Sale/Lease Enquiries (with property-type checklist + seller commission mandate) and validated Buyer/Tenant Requirements (with genuinity check + buyer mandate). Seller & buyer contacts never create customer accounts.',
  },
  {
    icon: GitCompareArrows,
    title: '2. Configurable 10–20% Matching',
    desc: 'Matches verified properties with verified buyer requirements using admin-configurable 10%–20% price tolerance, purpose, property type, city/localities & size—surfacing transparent compatibility scores, matching reasons & differences.',
  },
  {
    icon: Handshake,
    title: '3. Authorized Deal Room & Agreed Splits',
    desc: 'Matched agents accept/reject collaborations, message securely inside authorized Deal Rooms, log negotiation terms & party coordination, and mutually record deal-specific commission-sharing percentages.',
  },
  {
    icon: Award,
    title: '4. Advance, Registration & Settlement',
    desc: 'Upload advance receipts for verification, schedule or log delayed registration milestones, verify bank-transfer commission proofs, calculate payouts strictly from agreed deal splits, or handle failed-deal reopening & inter-agent disputes.',
  },
];

export default function AgentNetworkLandingPage() {
  const [openFaqId, setOpenFaqId] = React.useState<string | null>(null);
  const businessUrl = process.env.NEXT_PUBLIC_BUSINESS_URL || 'http://localhost:3001';

  const { data: homepage } = useQuery({
    queryKey: ['homepage'],
    queryFn: async () => (await apiClient.get<HomepagePayload>('/cms/homepage')).data,
  });

  return (
    <main>
      {/* Hero Band — Exclusive Phase 1 Agent-to-Agent Network */}
      <section className="border-b border-[#E5E5E5] bg-white">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7 space-y-5">
              <Badge tone="red">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Phase 1 • Agent-to-Agent B2B Collaboration Platform
              </Badge>
              <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#101010] sm:text-5xl">
                Qualified Real-Estate Agents Collaborating to Close Verified Deals
              </h1>
              <p className="max-w-2xl text-base leading-relaxed text-[#525252] sm:text-lg">
                AGENT ON DEAL connects RERA-verified consultants, mentored newcomers, and experienced brokerages in one
                trusted B2B workspace—protecting seller and buyer mandates while streamlining matching, negotiation,
                registration, and commission settlement.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link href="/auth/register" className={buttonVariants({ size: 'lg', variant: 'primary' })}>
                  Register as an Agent <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link href="/auth/login" className={buttonVariants({ size: 'lg', variant: 'dark' })}>
                  Agent Login
                </Link>
                <a href={businessUrl} className={buttonVariants({ size: 'lg', variant: 'outline' })}>
                  Open Agent Portal
                </a>
              </div>
            </div>

            <div className="lg:col-span-5">
              <Card className="bg-[#181818] text-white border-[#222222]">
                <CardContent className="p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#F87171]">
                      Eligibility &amp; Compliance Separation
                    </span>
                    <BookOpenCheck className="h-4 w-4 text-[#F87171]" aria-hidden="true" />
                  </div>
                  <ul className="space-y-3 text-xs text-white/85">
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2 className="h-4 w-4 text-[#16A34A] shrink-0 mt-0.5" aria-hidden="true" />
                      <span>
                        <strong className="text-white">Structured Training &amp; Rankings:</strong> Study podcasts, modules &amp; scored assessments before participating.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2 className="h-4 w-4 text-[#16A34A] shrink-0 mt-0.5" aria-hidden="true" />
                      <span>
                        <strong className="text-white">RERA Never Bypassed:</strong> Five assisted deals marks the mentorship milestone; statutory RERA certification stays strictly verified where required.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2 className="h-4 w-4 text-[#16A34A] shrink-0 mt-0.5" aria-hidden="true" />
                      <span>
                        <strong className="text-white">Deal-Specific Commission Terms:</strong> Collaborating agents explicitly agree sharing ratios on every deal prior to verified bank settlement.
                      </span>
                    </li>
                  </ul>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-16 px-4 py-14 sm:px-6 lg:px-8">
        {/* 3 Mandatory Onboarding Tracks */}
        <section id="tracks" className="space-y-6">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-extrabold tracking-tight text-[#101010]">
              Three Structured Agent Onboarding Tracks
            </h2>
            <p className="mt-1 text-sm text-[#525252]">
              Every consultant enters through a qualification pathway aligned with their experience and RERA status.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {ONBOARDING_TRACKS.map((t) => (
              <Card key={t.code} className="h-full">
                <CardContent className="p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <Badge tone="dark">{t.code}</Badge>
                    <Badge tone="red">{t.badge}</Badge>
                  </div>
                  <h3 className="text-base font-extrabold text-[#101010]">{t.title}</h3>
                  <ul className="space-y-2 text-xs text-[#525252] list-disc pl-4">
                    {t.steps.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* Agent-to-Agent Transaction Lifecycle */}
        <section id="workflow" className="space-y-6">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-extrabold tracking-tight text-[#101010]">
              Verified Agent-to-Agent Transaction Lifecycle
            </h2>
            <p className="mt-1 text-sm text-[#525252]">
              From seller/buyer mandate capture to 10%–20% tolerance matching and commission settlement.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
            {DEAL_LIFECYCLE_STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <Card key={step.title} className="bg-white">
                  <CardContent className="p-5 space-y-3">
                    <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#FEF2F2] text-[#991B1B]">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h3 className="text-sm font-extrabold text-[#101010]">{step.title}</h3>
                    <p className="text-xs leading-relaxed text-[#525252]">{step.desc}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>

        {/* Featured Partner Brokerages & FAQs */}
        {homepage && (homepage.featuredAgencies.length > 0 || homepage.faqs.length > 0) && (
          <section className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="lg:col-span-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-extrabold text-[#101010]">Verified Partner Brokerages</h2>
                <Link href="/agencies" className="text-xs font-bold text-[#991B1B] hover:underline">
                  View directory
                </Link>
              </div>
              <div className="space-y-3">
                {homepage.featuredAgencies.map((agency) => (
                  <Link key={agency.id} href={`/agencies/${agency.slug}`} className="block">
                    <Card className="hover:border-[#101010] transition-colors">
                      <CardContent className="flex items-center justify-between p-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#181818] text-white">
                            <Building2 className="h-5 w-5" aria-hidden="true" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-[#101010]">{agency.name}</span>
                              {agency.verificationStatus === 'VERIFIED' && (
                                <CheckCircle2 className="h-4 w-4 text-[#16A34A]" aria-label="Verified agency" />
                              )}
                            </div>
                            <p className="text-xs text-[#525252]">{agency.tagline || agency.city?.name}</p>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#525252]">
                          <UserCheck className="h-3.5 w-3.5 text-[#991B1B]" aria-hidden="true" />
                          {agency._count.members} agents
                        </span>
                      </CardContent>
                    </Card>
                  </Link>
                ))}
              </div>
            </div>

            <div className="lg:col-span-6 space-y-4">
              <h2 className="text-xl font-extrabold text-[#101010]">Frequently Asked Questions</h2>
              <div className="space-y-2">
                {homepage.faqs.map((faq) => {
                  const open = openFaqId === faq.id;
                  return (
                    <div key={faq.id} className="rounded-xl border border-[#E5E5E5] bg-white">
                      <button
                        type="button"
                        onClick={() => setOpenFaqId(open ? null : faq.id)}
                        className="flex w-full items-center justify-between px-4 py-3.5 text-left text-sm font-bold text-[#101010] cursor-pointer"
                      >
                        <span>{faq.question}</span>
                        <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
                      </button>
                      {open && <p className="border-t border-[#E5E5E5] px-4 py-3 text-xs leading-relaxed text-[#525252]">{faq.answer}</p>}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* Ecosystem CTA Banner */}
        <section className="rounded-2xl bg-[#101010] p-8 text-white sm:p-10">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F87171]">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                For Verified Consultants, New Entrants &amp; Senior Mentors
              </div>
              <h2 className="mt-2 text-2xl font-extrabold sm:text-3xl">
                Qualify your track and collaborate inside AGENT ON DEAL
              </h2>
              <p className="mt-2 text-sm text-white/80">
                Complete your onboarding curriculum, verify RERA credentials, match qualified enquiries, and settle negotiated commissions cleanly.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/auth/register" className={buttonVariants({ size: 'lg', variant: 'primary' })}>
                Start Agent Registration
              </Link>
              <a href={businessUrl} className={buttonVariants({ size: 'lg', variant: 'outlineDark' })}>
                Open Agent Portal
              </a>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
