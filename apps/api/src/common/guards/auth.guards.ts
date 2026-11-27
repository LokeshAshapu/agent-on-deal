import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { PERMISSIONS, SystemRole } from '@aod/types';
import { PrismaService } from '../prisma/prisma.service';
import {
  AuthenticatedRequestUser,
  IS_PUBLIC_KEY,
  REQUIRED_PERMISSIONS_KEY,
  REQUIRED_ROLES_KEY,
  REQUIRE_ORG_CONTEXT_KEY,
  REQUIRE_PLATFORM_ROLES_KEY,
} from '../decorators/auth.decorators';

const PLATFORM_ROLE_CODES = new Set<string>([
  SystemRole.SUPER_ADMIN,
  SystemRole.SUPPORT_ADMIN,
  SystemRole.MODERATION_STAFF,
]);

function isPlatformOnlyPermission(perm: string): boolean {
  return (
    perm.startsWith('admin:') ||
    perm.startsWith('verification:') ||
    perm === PERMISSIONS.LISTING_MODERATE_PLATFORM
  );
}

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  override canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }
    return super.canActivate(context);
  }

  override handleRequest<TUser = AuthenticatedRequestUser>(err: unknown, user: TUser) {
    if (err || !user) {
      throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'Valid authentication required' });
    }
    return user;
  }
}

@Injectable()
export class RbacAndOrgGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<{
      user?: AuthenticatedRequestUser;
      headers: Record<string, string | string[] | undefined>;
      params?: Record<string, string>;
    }>();
    const user = req.user;
    if (!user) return false;

    const rawOrgHeader = req.headers['x-organisation-id'];
    const requestedOrgId =
      (Array.isArray(rawOrgHeader) ? rawOrgHeader[0] : rawOrgHeader) || req.params?.organisationId;

    const requireOrg = this.reflector.getAllAndOverride<boolean>(REQUIRE_ORG_CONTEXT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (requestedOrgId) {
      const membership = await this.prisma.organisationMember.findUnique({
        where: {
          organisationId_userId: {
            organisationId: requestedOrgId,
            userId: user.userId,
          },
        },
      });

      const isSuperAdmin = user.roles.includes(SystemRole.SUPER_ADMIN);
      if ((!membership || membership.status !== 'ACTIVE') && !isSuperAdmin) {
        throw new ForbiddenException({
          code: 'ORG_ACCESS_DENIED',
          message: 'You do not have active membership in this organisation',
        });
      }

      if (membership && membership.status === 'ACTIVE') {
        user.activeOrganisation = {
          organisationId: membership.organisationId,
          memberRole: membership.memberRole,
          permissions: membership.permissions,
        };
      }
    } else if (requireOrg) {
      throw new ForbiddenException({
        code: 'ORG_CONTEXT_REQUIRED',
        message: 'x-organisation-id header is required for organisation workspace operations',
      });
    }

    const requiredRoles = this.reflector.getAllAndOverride<string[]>(REQUIRED_ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (requiredRoles && requiredRoles.length > 0) {
      const requiresPlatformRole = requiredRoles.some((r) => PLATFORM_ROLE_CODES.has(r));
      const hasRole =
        user.roles.includes(SystemRole.SUPER_ADMIN) ||
        requiredRoles.some(
          (r) => user.roles.includes(r) || (!requiresPlatformRole && user.activeOrganisation?.memberRole === r),
        );
      if (!hasRole) {
        throw new ForbiddenException({
          code: 'ROLE_FORBIDDEN',
          message: `Requires one of roles: ${requiredRoles.join(', ')}`,
        });
      }
    }

    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(REQUIRED_PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (requiredPermissions && requiredPermissions.length > 0) {
      const globalUserPerms = new Set(user.permissions);
      const effectivePerms = new Set([
        ...user.permissions,
        ...(user.activeOrganisation?.permissions ?? []),
      ]);
      const allowed =
        user.roles.includes(SystemRole.SUPER_ADMIN) ||
        requiredPermissions.every((p) =>
          isPlatformOnlyPermission(p) ? globalUserPerms.has(p) : effectivePerms.has(p),
        );
      if (!allowed) {
        throw new ForbiddenException({
          code: 'PERMISSION_DENIED',
          message: `Missing required permission(s): ${requiredPermissions.join(', ')}`,
        });
      }
    }

    const requiredPlatformRoles = this.reflector.getAllAndOverride<string[]>(REQUIRE_PLATFORM_ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (requiredPlatformRoles && requiredPlatformRoles.length > 0) {
      const hasPlatformRole =
        user.roles.includes(SystemRole.SUPER_ADMIN) ||
        requiredPlatformRoles.some((r) => PLATFORM_ROLE_CODES.has(r) && user.roles.includes(r));
      if (!hasPlatformRole) {
        throw new ForbiddenException({
          code: 'PLATFORM_ROLE_REQUIRED',
          message: `Requires platform role: ${requiredPlatformRoles.join(', ')}`,
        });
      }
    }

    return true;
  }
}
