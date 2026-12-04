import { ProtectedDirectoryGate } from '@/components/protected-directory-gate';

export default function AgentProfilePage() {
  return (
    <ProtectedDirectoryGate
      title="Agent Profile Access Restricted"
      description="Individual agent profiles, credentials, and direct contact details are hidden from public browsing. Sign in and connect with the agent in your workspace to view their full profile."
    />
  );
}
