'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  GitCompareArrows,
  Lock,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { Badge, Card, CardContent, buttonVariants } from '@aod/ui';
import { apiClient } from '@/lib/store';

interface HomepagePayload {
  faqs: Array<{ id: string; category: string; question: string; answer: string }>;
}

const WORKFLOW_STEPS = [
  {
    icon: ShieldCheck,
    title: '1. Verified Agent Account',
    desc: 'Register once as an Independent Agent and submit your RERA & identity credentials for Super Admin verification.',
  },
  {
    icon: Lock,
    title: '2. Private Intake Only',
    desc: 'Add Sell Inventory or Buyer Requirements privately. Other agents can never browse or view your inventory list.',
  },
  {
    icon: GitCompareArrows,
    title: '3. Internal Auto-Matching',
    desc: 'Our matching engine pairs compatible sell and buy mandates internally, presenting one match at a time and alerting both agents.',
  },
  {
    icon: MessageSquare,
    title: '4. Interested, Chat & Re-Match',
    desc: 'Click Interested to unlock Messages. Partner has 2 business days to confirm—if not a fit, auto-move to the next match.',
  },
];

const SYSTEM_RULES = [
  {
    icon: Lock,
    badge: '100% Private',
    title: 'Zero Inventory Exposure',
    desc: 'Agents never see another agent’s full inventory, client contacts, or partner profile directory. Only your own mandate title and market compatibility are shown.',
  },
  {
    icon: CheckCircle2,
    badge: 'Interest-Gated',
    title: 'Messages Unlock on Interest',
    desc: 'Matched agents review compatibility first. Clicking Interested — Confirm Deal unlocks 1-on-1 Messages so only serious pairs communicate.',
  },
  {
    icon: Clock,
    badge: '2 Business Days',
    title: 'Automatic Re-Match Failsafe',
    desc: 'If the partner does not respond within 2 business days—or if the deal does not work out after chatting—the system automatically moves both sides to the next match.',
  },
];

export default function AgentNetworkLandingPage() {
  const [openFaqId, setOpenFaqId] = React.useState<string | null>(null);
  const [selectedPathway, setSelectedPathway] = React.useState<'ALL' | 'SELL' | 'BUY' | 'MATCH'>('ALL');
  const businessUrl = '/workspace';

  const { data: homepage } = useQuery({
    queryKey: ['homepage'],
    queryFn: async () => (await apiClient.get<HomepagePayload>('/cms/homepage')).data,
  });

  return (
    <main className="bg-white text-[#101010]">
      <section className="mx-auto max-w-7xl px-4 pt-3 pb-8 sm:px-6 lg:px-8">
        <div className="relative flex min-h-[400px] flex-col justify-between overflow-hidden rounded-[12px] bg-[#111111] sm:min-h-[460px] lg:min-h-[500px]">
          <img
            src="/images/hero-villa.jpg"
            alt="Modern residential architecture representing private real estate matching"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[rgba(5,10,8,0.86)] via-[rgba(5,10,8,0.52)] to-[rgba(5,10,8,0.34)]" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/20" />

          <div className="relative z-10 my-auto flex flex-col justify-between gap-6 p-6 pb-28 sm:p-12 sm:pb-36 lg:flex-row lg:items-end lg:p-14">
            <div className="max-w-2xl space-y-4">
              <p className="text-[11px] font-semibold uppercase tracking-[2px] text-white/95">
                Private Agent-to-Agent Matching System
              </p>
              <h1 className="text-4xl font-medium leading-[1.08] tracking-[-0.03em] text-white sm:text-[54px] lg:text-[62px]">
                Private mandates.
                <br />
                Smart internal matching.
              </h1>
              <p className="max-w-xl text-sm leading-relaxed text-white/90 sm:text-[17px]">
                Add your Sell Inventory or Buyer Requirements privately. The system automatically pairs compatible
                agents one match at a time—and unlocks direct chat when you&apos;re interested.
              </p>
            </div>

            <div className="hidden max-w-[290px] pb-4 text-left text-white/95 lg:block">
              <p className="text-[10px] font-semibold uppercase tracking-[1.2px] text-[#FCA5A5]">
                Zero Public Browsing
              </p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-white/90">
                No agent can view another agent&apos;s inventory. Only system-matched pairs communicate.
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-20 mx-2 -mt-20 sm:mx-8 sm:-mt-28 lg:mx-12">
          <div className="inline-flex flex-wrap overflow-hidden rounded-t-[8px] bg-white shadow-xs">
            {[
              { id: 'ALL' as const, label: 'Unified Agent Account' },
              { id: 'SELL' as const, label: 'Sell Inventory' },
              { id: 'BUY' as const, label: 'Buyer Requirements' },
              { id: 'MATCH' as const, label: 'Auto-Match & Chat' },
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
                  ? 'Private Sell Mandates'
                  : selectedPathway === 'BUY'
                    ? 'Private Buyer Briefs'
                    : selectedPathway === 'MATCH'
                      ? 'One-at-a-Time System Pairing'
                      : 'Independent Agent Workspace'}
              </p>
              <p className="text-sm sm:text-[15px] font-semibold text-[#101010]">
                {selectedPathway === 'SELL'
                  ? 'Submit sell inventory privately—only compatible buyer agents are matched internally after verification.'
                  : selectedPathway === 'BUY'
                    ? 'Post buyer criteria privately and get automatically paired with matching verified mandates.'
                    : selectedPathway === 'MATCH'
                      ? 'Confirm Interested to unlock Messages, or click Not a Fit to auto-move to the next match.'
                      : 'Register once as an Independent Agent to post mandates, receive system matches, and message partners.'}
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
        <section id="workflow" className="scroll-mt-24 space-y-6">
          <div className="max-w-2xl">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#DC2626]">
              Matrimony-Style Deal Flow
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#101010] sm:text-3xl">
              How Internal Matching Works
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#525252]">
              From private mandate entry to one-at-a-time system pairing, interest-gated chat, and automatic re-matching.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {WORKFLOW_STEPS.map((step) => {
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

        <section id="privacy" className="scroll-mt-24 space-y-6">
          <div className="max-w-2xl">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#DC2626]">
              Built-In Safeguards
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#101010] sm:text-3xl">
              Privacy &amp; Deal Progression Rules
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#525252]">
              Designed so agents stay focused on one qualified match at a time without exposing their inventory.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {SYSTEM_RULES.map((rule) => {
              const Icon = rule.icon;
              return (
                <Card key={rule.title} className="hover:border-[#A3A3A3] transition-colors">
                  <CardContent className="space-y-3.5 p-6">
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#DC2626]">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <Badge tone="red">{rule.badge}</Badge>
                    </div>
                    <h3 className="text-base font-bold text-[#101010] leading-snug">{rule.title}</h3>
                    <p className="text-xs leading-relaxed text-[#525252]">{rule.desc}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>

        <section className="rounded-[12px] bg-[#111111] p-7 text-white sm:p-10">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-6">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#FCA5A5]">
                Agent On Deal Workspace
              </p>
              <h2 className="text-2xl font-bold tracking-tight sm:text-4xl leading-tight">
                One match at a time. Direct communication when it fits.
              </h2>
              <p className="text-xs sm:text-sm leading-relaxed text-[#D4D4D8]">
                Manage your own Sell Inventory and Buyer Requirements in one place. When the system finds a match,
                confirm Interested to unlock Messages—or close and move straight to your next compatible agent.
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
              <div className="mx-auto max-w-md rounded-2xl border border-[#2A2A2A] bg-white p-6 text-center text-[#101010] shadow-xl space-y-4">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]">
                  <Building2 className="h-6 w-6" />
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <Badge tone="success">System Matched</Badge>
                  <Badge tone="neutral">Score 94%</Badge>
                  <Badge tone="neutral">Your Sell Mandate</Badge>
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#101010]">
                    Sea-Facing 4 BHK Penthouse Suite in Bandra West
                  </h3>
                  <p className="mt-1 text-xs text-[#525252]">
                    Market Area: <strong>Bandra West</strong> · Compatibility: <strong>94%</strong>
                  </p>
                </div>
                <div className="space-y-2 border-t border-[#E6E6E6] pt-4">
                  <div className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#DC2626] px-4 py-2.5 text-xs font-semibold text-white">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Interested — Confirm Deal
                  </div>
                  <div className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-4 py-2 text-xs font-semibold text-[#101010]">
                    <RefreshCw className="h-3.5 w-3.5" /> Not a Fit — Find Next Match
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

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

        <section className="rounded-[10px] bg-[#DC2626] p-8 text-white sm:p-12">
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-semibold tracking-tight sm:text-[34px]">
                Private mandates. Effortless 2-agent deals.
              </h2>
              <p className="mt-2 text-xs sm:text-[15px] text-white">
                Register as an Independent Agent to submit inventory or buyer requirements and let internal matching connect you.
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
