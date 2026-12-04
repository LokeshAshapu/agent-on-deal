import { ProtectedDirectoryGate } from '@/components/protected-directory-gate';

export default function AgencyProfilePage() {
  return (
    <ProtectedDirectoryGate
      title="Brokerage Profile Access Restricted"
      description="Brokerage rosters, branch details, and member profiles are only accessible to authenticated platform members."
    />
  );
}
