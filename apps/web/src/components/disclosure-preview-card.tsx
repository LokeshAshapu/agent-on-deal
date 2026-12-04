'use client';

import * as React from 'react';
import { CheckCircle2, Eye, Handshake, Lock, ShieldCheck } from 'lucide-react';
import { Badge } from '@aod/ui';

type StageKey = 1 | 2 | 3;

interface StageDetail {
  stage: StageKey;
  code: string;
  label: string;
  shortDesc: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  unlockedTitle: string;
  unlockedItems: string[];
  lockedTitle: string;
  lockedItems: string[];
  badgeText: string;
  accentBorder: string;
}

const DISCLOSURE_STAGES: StageDetail[] = [
  {
    stage: 1,
    code: 'Step 1',
    label: 'Anonymized Discovery',
    shortDesc: 'Score & compare fit',
    icon: Eye,
    unlockedTitle: 'Visible during discovery',
    unlockedItems: ['City & micro-locality', 'Budget band & area', 'Configuration & score'],
    lockedTitle: 'Protected during discovery',
    lockedItems: ['Partner name & phone', 'Exact plot / street address', 'Owner identity & documents'],
    badgeText: 'Anonymized',
    accentBorder: 'border-[#525252]',
  },
  {
    stage: 2,
    code: 'Step 2',
    label: 'Partner Connect',
    shortDesc: 'Mutual match accepted',
    icon: Handshake,
    unlockedTitle: 'Unlocked on acceptance',
    unlockedItems: ['Verified agent name', 'Direct phone & email', 'Deal Room messaging'],
    lockedTitle: 'Protected until approved',
    lockedItems: ['Exact street & unit number', 'GPS pin coordinates', 'Title & owner documents'],
    badgeText: 'Partner Verified',
    accentBorder: 'border-[#16A34A]',
  },
  {
    stage: 3,
    code: 'Step 3',
    label: 'Confidential Vault',
    shortDesc: 'Seller & policy approval',
    icon: Lock,
    unlockedTitle: 'Unlocked after approval',
    unlockedItems: ['Exact property address', 'Unit / plot coordinates', 'Confidential mandate docs'],
    lockedTitle: 'Governance requirement',
    lockedItems: ['Selling agent approval', 'Admin policy active', 'Full audit log recorded'],
    badgeText: 'Policy Guarded',
    accentBorder: 'border-[#DC2626]',
  },
];

const GOVERNANCE_GUARANTEES = [
  { title: 'Dual-Role Mandate Access', status: 'Enabled', tone: 'bg-[#14532D] text-[#DCFCE7]' },
  { title: 'RERA Verification Audit Trail', status: 'Logged', tone: 'bg-[#262626] text-[#F5F5F5]' },
  { title: 'Exact Address & Seller Guard', status: 'Enforced', tone: 'bg-[#7F1D1D] text-[#FEE2E2]' },
];

function StageSelectorButton({
  item,
  active,
  onSelect,
}: {
  item: StageDetail;
  active: boolean;
  onSelect: () => void;
}) {
  const Icon = item.icon;
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onSelect}
      className={`group flex flex-col items-start rounded-xl border p-3 text-left motion-safe:transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626] cursor-pointer ${
        active
          ? `bg-[#111111] ${item.accentBorder} shadow-[0_0_0_1px_rgba(255,255,255,0.08)]`
          : 'border-[#262626] bg-[#161616] hover:border-[#404040] hover:bg-[#191919]'
      }`}
    >
      <div className="flex w-full items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[#FCA5A5]">{item.code}</span>
        <Icon
          className={`h-3.5 w-3.5 ${active ? 'text-white' : 'text-[#A3A3A3] group-hover:text-white'}`}
          aria-hidden={true}
        />
      </div>
      <p className="mt-1.5 text-sm font-bold text-white leading-snug">{item.label}</p>
      <p className="mt-0.5 text-[11px] text-[#D4D4D8]">{item.shortDesc}</p>
    </button>
  );
}

function VisibilityComparisonRow({ detail }: { detail: StageDetail }) {
  return (
    <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#262626] bg-[#141414] p-4 sm:grid-cols-2">
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#86EFAC]">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{detail.unlockedTitle}</span>
        </div>
        <ul className="space-y-1.5 text-xs text-[#F5F5F5]">
          {detail.unlockedItems.map((entry) => (
            <li key={entry} className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E] shrink-0" aria-hidden="true" />
              <span>{entry}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-2 border-t border-[#262626] pt-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#FCA5A5]">
          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{detail.lockedTitle}</span>
        </div>
        <ul className="space-y-1.5 text-xs text-[#D4D4D8]">
          {detail.lockedItems.map((entry) => (
            <li key={entry} className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-[#EF4444] shrink-0" aria-hidden="true" />
              <span>{entry}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function DisclosurePreviewCard() {
  const [activeStage, setActiveStage] = React.useState<StageKey>(1);
  const stageByKey: Record<StageKey, StageDetail> = {
    1: DISCLOSURE_STAGES[0] as StageDetail,
    2: DISCLOSURE_STAGES[1] as StageDetail,
    3: DISCLOSURE_STAGES[2] as StageDetail,
  };
  const current = stageByKey[activeStage];

  return (
    <div className="rounded-2xl border border-[#262626] bg-[#1C1C1C] p-5 sm:p-6 space-y-4 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#262626] pb-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#262626] text-[#FCA5A5]">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-bold text-white">Deal Room Disclosure Preview</p>
            <p className="text-[11px] text-[#D4D4D8]">Select a disclosure level to inspect data visibility</p>
          </div>
        </div>
        <Badge tone="success">Clean Core Verified</Badge>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3" role="group" aria-label="Disclosure levels">
        {DISCLOSURE_STAGES.map((item) => (
          <StageSelectorButton
            key={item.stage}
            item={item}
            active={item.stage === activeStage}
            onSelect={() => setActiveStage(item.stage)}
          />
        ))}
      </div>

      <VisibilityComparisonRow detail={current} />

      <div className="divide-y divide-[#262626] rounded-xl border border-[#262626] bg-[#141414] px-3.5 text-xs">
        {GOVERNANCE_GUARANTEES.map((row) => (
          <div key={row.title} className="flex items-center justify-between py-2.5">
            <span className="text-[#F5F5F5]">{row.title}</span>
            <span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${row.tone}`}>{row.status}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
