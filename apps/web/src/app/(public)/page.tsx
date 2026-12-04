'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Award,
  Building2,
  CheckCircle2,
  ChevronDown,
  GitCompareArrows,
  Handshake,
  Lock,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { Badge, Card, CardContent, buttonVariants } from '@aod/ui';
import { DisclosurePreviewCard } from '@/components/disclosure-preview-card';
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
    img: '/images/track-1-apprenticeship.jpg',
    steps: [
      'Register unified account & complete Agent On Deal ethics modules and assessments',
      'Receive initial platform ranking & RERA application readiness guidance',
      'Collaborate under an approved Senior Agent Mentor (5 assisted deals milestone)',
      'Upload verified RERA certificate before independent deal authorization',
    ],
  },
  {
    code: 'Track 2',
    title: 'Experienced Agent Without RERA',
    badge: 'Compliance Transition',
    img: '/images/track-2-compliance.jpg',
    steps: [
      'Submit market track record & complete Clean Core compliance verification',
      'Receive statutory RERA registration & mandate documentation support',
      'Operate cleanly across Partner Directory & supervised deal workflows',
      'Track verification status and compliance audit logs transparently',
    ],
  },
  {
    code: 'Track 3',
    title: 'Experienced RERA-Registered Agent',
    badge: 'Direct Verification Path',
    img: '/images/track-3-verified-rera.jpg',
    steps: [
      'Submit active RERA registration number, Gov ID & private certificate upload',
      'Earn verified ranking tier upon Super Admin Clean Core approval',
      'Operate both Seller Inventory and Buyer Requirement mandates from one account',
      'Unlock partner contacts on accepted matches while confidential details stay locked',
    ],
  },
];

const DEAL_LIFECYCLE_STEPS = [
  {
    icon: ShieldCheck,
    title: '1. Unified Agent Intake',
    desc: 'Every approved agent submits verified Sell Inventory and Buyer Requirement briefs from one account—never exposing client PII publicly.',
  },
  {
    icon: GitCompareArrows,
    title: '2. Compatibility Scoring',
    desc: 'Automated compatibility matching ranks city, locality, budget band, and property configuration with transparent match reasons.',
  },
  {
    icon: Handshake,
    title: '3. Partner Collaboration',
    desc: 'Mutual match acceptance unlocks verified partner agent identity, phone/email contact, commission share, and live B2B messaging.',
  },
  {
    icon: Lock,
    title: '4. Confidential Vault Lock',
    desc: 'Exact street addresses, unit numbers, coordinates, and legal documents stay permanently protected until an approved client policy exists.',
  },
];

export default function AgentNetworkLandingPage() {
  const [openFaqId, setOpenFaqId] = React.useState<string | null>(null);
  const [selectedPathway, setSelectedPathway] = React.useState<'ALL' | 'SELL' | 'BUY' | 'RERA'>('ALL');
  const businessUrl = '/workspace';

  const { data: homepage } = useQuery({
    queryKey: ['homepage'],
    queryFn: async () => (await apiClient.get<HomepagePayload>('/cms/homepage')).data,
  });

  return (
    <main className="bg-white text-[#101010]">
      {/* Reference Editorial Hero + Overhanging White Module */}
      <section className="mx-auto max-w-7xl px-4 pt-3 pb-8 sm:px-6 lg:px-8">
        <div className="relative flex min-h-[400px] flex-col justify-between overflow-hidden rounded-[12px] bg-[#111111] sm:min-h-[460px] lg:min-h-[500px]">
          <img
            src="/images/hero-villa.png"
            alt="Architectural glass villa backdrop representing verified real estate partnerships"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[rgba(5,10,8,0.86)] via-[rgba(5,10,8,0.52)] to-[rgba(5,10,8,0.34)]" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/20" />

          <div className="relative z-10 my-auto flex flex-col justify-between gap-6 p-6 pb-28 sm:p-12 sm:pb-36 lg:flex-row lg:items-end lg:p-14">
            <div className="max-w-2xl space-y-4">
              <p className="text-[11px] font-semibold uppercase tracking-[2px] text-white/95">
                Agent-to-Agent Collaboration Network
              </p>
              <h1 className="text-4xl font-medium leading-[1.08] tracking-[-0.03em] text-white sm:text-[54px] lg:text-[62px]">
                Verified agents.
                <br />
                Structured deal flow.
              </h1>
              <p className="max-w-xl text-sm leading-relaxed text-white/90 sm:text-[17px]">
                Qualified real-estate agents collaborating to close verified deals—protecting seller &amp; buyer
                mandates with progressive disclosure.
              </p>
            </div>

            <div className="hidden max-w-[290px] pb-4 text-left text-white/95 lg:block">
              <p className="text-[10px] font-semibold uppercase tracking-[1.2px] text-[#FCA5A5]">
                Single Unified Account Rule
              </p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-white/90">
                One approved agent account handles both Sell Inventory and Buyer Requirement mandates cleanly.
              </p>
            </div>
          </div>
        </div>

        {/* Overhanging White B2B Entry Bar (Adapted from Reference LandingPage Hero Card) */}
        <div className="relative z-20 mx-2 -mt-20 sm:mx-8 sm:-mt-28 lg:mx-12">
          <div className="inline-flex flex-wrap overflow-hidden rounded-t-[8px] bg-white shadow-xs">
            {[
              { id: 'ALL' as const, label: 'Unified Agent Workspace' },
              { id: 'SELL' as const, label: 'Sell Inventory Mandates' },
              { id: 'BUY' as const, label: 'Buyer Requirement Briefs' },
              { id: 'RERA' as const, label: 'RERA Verification' },
            ].map((tab) => {
              const active = selectedPathway === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedPathway(tab.id)}
                  className={`relative px-5 py-3.5 text-xs sm:text-[14px] transition-colors ${
                    active ? 'font-semibold text-[#DC2626]' : 'font-medium text-[#525252] hover:text-[#101010]'
                  }`}
                >
                  {tab.label}
                  {active && <span className="absolute bottom-0 left-5 right-5 h-[3px] bg-[#DC2626]" />}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 items-center gap-4 rounded-[8px] rounded-tl-none border border-[#E5E5E5] bg-white p-5 shadow-[0px_12px_32px_0px_rgba(0,0,0,0.09)] lg:grid-cols-12">
            <div className="lg:col-span-6 space-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-[1px] text-[#525252]">
                {selectedPathway === 'SELL'
                  ? 'Seller Hat · Confidential Vault Isolated'
                  : selectedPathway === 'BUY'
                    ? 'Buyer Hat · Privacy Protected'
                    : selectedPathway === 'RERA'
                      ? 'Clean Core Governance'
                      : 'Unified B2B Qualification'}
              </p>
              <p className="text-sm sm:text-[15px] font-semibold text-[#101010]">
                {selectedPathway === 'SELL'
                  ? 'Publish verified property mandates with exact street/unit details kept confidential.'
                  : selectedPathway === 'BUY'
                    ? 'Submit multi-locality buyer demand briefs and discover scored partner opportunities.'
                    : selectedPathway === 'RERA'
                      ? 'Upload RERA & government credentials privately for Super Admin review in minutes.'
                      : 'Register once to manage inventory, buyer requirements, partner collaborations & Deal Rooms.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 lg:col-span-6">
              <Link
                href="/auth/register"
                className={buttonVariants({ size: 'md', variant: 'primary', className: 'rounded-[6px]' })}
              >
                Register as an Agent <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link href="/auth/login" className={buttonVariants({ size: 'md', variant: 'dark', className: 'rounded-[6px]' })}>
                Agent Login
              </Link>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-16 px-4 py-10 sm:px-6 lg:px-8">
        {/* 4-Card Quick Value Strip (Reference Layout) */}
        <section id="workflow" className="scroll-mt-24 space-y-6">
          <div className="max-w-2xl">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#DC2626]">
              Controlled Progressive Disclosure
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#101010] sm:text-3xl">
              Verified Agent-to-Agent Transaction Lifecycle
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#525252]">
              From unified seller &amp; buyer intake to compatibility scoring and protected partner collaboration.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {DEAL_LIFECYCLE_STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <Card key={step.title} className="hover:border-[#A3A3A3] transition-colors">
                  <CardContent className="p-5 space-y-3">
                    <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#DC2626]">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h3 className="text-sm font-bold text-[#101010]">{step.title}</h3>
                    <p className="text-xs leading-relaxed text-[#525252]">{step.desc}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>

        {/* 3 Structured Agent Onboarding Tracks with Reference Editorial Card Photography */}
        <section id="tracks" className="scroll-mt-24 space-y-6">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#DC2626]">
                Structured Qualification Pathways
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#101010] sm:text-3xl">
                Three Agent Onboarding Tracks
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-[#525252]">
                Every consultant enters through a clear verification workflow aligned with RERA compliance.
              </p>
            </div>
            <Link href="/agents" className="text-xs font-semibold text-[#DC2626] hover:underline">
              Explore verified agents →
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {ONBOARDING_TRACKS.map((t) => (
              <Card key={t.code} className="overflow-hidden hover:border-[#A3A3A3] transition-colors">
                <div className="h-44 overflow-hidden bg-[#111111]">
                  <img
                    src={t.img}
                    alt={t.title}
                    className="h-full w-full object-cover transition-transform duration-500 hover:scale-105"
                  />
                </div>
                <CardContent className="space-y-3.5 p-5">
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone="dark">{t.code}</Badge>
                    <Badge tone="red">{t.badge}</Badge>
                  </div>
                  <h3 className="text-base font-bold text-[#101010] leading-snug">{t.title}</h3>
                  <ul className="space-y-1.5 text-xs text-[#525252] list-disc pl-4">
                    {t.steps.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* Reference #111111 Dark Business Workspace Preview Band */}
        <section className="rounded-[12px] bg-[#111111] p-7 text-white sm:p-10">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-6">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#FCA5A5]">
                Agent On Deal Clean Core B2B Workspace
              </p>
              <h2 className="text-2xl font-bold tracking-tight sm:text-4xl leading-tight">
                Your mandates. Your requirements. One powerful workspace.
              </h2>
              <p className="text-xs sm:text-sm leading-relaxed text-[#D4D4D8]">
                Manage Seller Inventory, Buyer Demand Briefs, compatibility scoring, and partner chat
                from a single verified agent identity—with confidential property data strictly protected.
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <a
                  href={businessUrl}
                  className={buttonVariants({ size: 'md', variant: 'primary', className: 'rounded-[6px]' })}
                >
                  Open Agent Workspace <ArrowRight className="h-4 w-4" />
                </a>
                <Link
                  href="/auth/register"
                  className={buttonVariants({ size: 'md', variant: 'outlineDark', className: 'rounded-[6px]' })}
                >
                  Create Agent Account
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6">
              <DisclosurePreviewCard />
            </div>
          </div>
        </section>

        {/* Frequently Asked Questions */}
        {homepage && homepage.faqs.length > 0 && (
          <section className="space-y-4">
            <div className="max-w-2xl">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#DC2626]">
                Platform &amp; Compliance
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#101010]">Frequently Asked Questions</h2>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {homepage.faqs.map((faq) => {
                const open = openFaqId === faq.id;
                return (
                  <div key={faq.id} className="rounded-2xl border border-[#E5E5E5] bg-white self-start">
                    <button
                      type="button"
                      onClick={() => setOpenFaqId(open ? null : faq.id)}
                      className="flex w-full items-center justify-between px-5 py-4 text-left text-sm font-bold text-[#101010] cursor-pointer"
                    >
                      <span>{faq.question}</span>
                      <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
                    </button>
                    {open && (
                      <p className="border-t border-[#F1F1F1] px-5 py-3.5 text-xs leading-relaxed text-[#525252]">
                        {faq.answer}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Reference Crimson Red Bottom CTA Banner */}
        <section className="rounded-[10px] bg-[#DC2626] p-8 text-white sm:p-12">
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-semibold tracking-tight sm:text-[34px]">
                Verified mandates. Trusted partner deals.
              </h2>
              <p className="mt-2 text-xs sm:text-[15px] text-white">
                Create one unified agent account to submit inventory, register buyer briefs, and collaborate cleanly.
              </p>
            </div>
            <Link
              href="/auth/register"
              className="inline-flex shrink-0 items-center gap-3 rounded-[6px] bg-white px-7 py-4 text-[15px] font-semibold text-[#DC2626] hover:bg-[#FAFAFA] transition-colors"
            >
              Start Agent Registration <ArrowRight className="h-4 w-4 text-[#DC2626]" />
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
