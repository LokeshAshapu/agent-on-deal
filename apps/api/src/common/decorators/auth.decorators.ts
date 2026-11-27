import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';
export const REQUIRED_PERMISSIONS_KEY = 'requiredPermissions';
export const REQUIRED_ROLES_KEY = 'requiredRoles';
export const REQUIRE_ORG_CONTEXT_KEY = 'requireOrgContext';
export const REQUIRE_PLATFORM_ROLES_KEY = 'requirePlatformRoles';

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(REQUIRED_PERMISSIONS_KEY, permissions);
export const RequireRoles = (...roles: string[]) => SetMetadata(REQUIRED_ROLES_KEY, roles);
export const RequirePlatformRoles = (...roles: string[]) => SetMetadata(REQUIRE_PLATFORM_ROLES_KEY, roles);
export const RequireOrgContext = () => SetMetadata(REQUIRE_ORG_CONTEXT_KEY, true);

export interface AuthenticatedRequestUser {
  userId: string;
  email: string;
  roles: string[];
  permissions: string[];
  sessionId?: string;
  activeOrganisation?: {
    organisationId: string;
    memberRole: string;
    permissions: string[];
  };
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedRequestUser => {
    const req = ctx.switchToHttp().getRequest<{ user: AuthenticatedRequestUser }>();
    return req.user;
  },
);
