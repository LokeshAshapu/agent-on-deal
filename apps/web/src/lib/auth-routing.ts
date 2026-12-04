import { SystemRole, type AuthUserSession } from '@aod/types';

/**
 * Resolves the post-authentication destination path based on the user's roles.
 */
export function getPostSignInDestination(user: AuthUserSession): {
  path: string;
  fullReload: boolean;
} {
  if (
    user.roles.some((r) =>
      [SystemRole.SUPER_ADMIN, SystemRole.MODERATION_STAFF, SystemRole.SUPPORT_ADMIN].includes(r as SystemRole),
    )
  ) {
    return { path: '/admin', fullReload: true };
  }

  if (
    user.roles.some((r) =>
      [
        SystemRole.INDEPENDENT_AGENT,
        SystemRole.AGENCY_OWNER,
        SystemRole.AGENCY_MANAGER,
        SystemRole.AGENCY_AGENT,
        SystemRole.DEVELOPER,
        SystemRole.PROPERTY_MANAGER_ORG,
      ].includes(r as SystemRole),
    )
  ) {
    return { path: '/workspace', fullReload: true };
  }

  return { path: '/dashboard', fullReload: false };
}
