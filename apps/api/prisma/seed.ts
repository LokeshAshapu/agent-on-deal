import * as path from 'node:path';
import { loadRootEnv } from '@aod/config/load-env';

loadRootEnv({ appDir: path.resolve(__dirname, '..') });

import {
  BillingInterval,
  CmsPublishStatus,
  ConstructionStatus,
  CoreAgentApprovalStatus,
  CoreCollaborationStatus,
  CoreInventoryStatus,
  CoreMatchStatus,
  CoreRequirementStatus,
  DisclosureStage,
  FacingDirection,
  FurnishingStatus,
  LeadPriority,
  LeadStatus,
  ListingPurpose,
  ListingStatus,
  MaintenanceStatus,
  OrganisationType,
  OrgMemberStatus,
  PostedByType,
  PropertyCategory,
  PropertyTypeCode,
  PrismaClient,
  SiteVisitStatus,
  SubscriptionPlanTier,
  SubscriptionStatus,
  TicketStatus,
  UnitStatus,
  VerificationStatus,
} from '@prisma/client';
import { INDIA_STATES_AND_CITIES } from './india-locations';
import * as bcrypt from 'bcryptjs';
import { PERMISSIONS, SystemRole } from '@aod/types';

const prisma = new PrismaClient();

async function main() {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_SEED_IN_PRODUCTION !== 'true') {
    throw new Error('Refusing to run demo seed in production without ALLOW_SEED_IN_PRODUCTION=true');
  }

  console.log('Seeding AGENT ON DEAL database...');

  // 1. Permissions & System Roles
  const allPermissionCodes = Object.values(PERMISSIONS);
  for (const code of allPermissionCodes) {
    const [mod] = code.split(':');
    await prisma.permission.upsert({
      where: { code },
      update: {},
      create: { code, module: mod || 'general', description: `Permission ${code}` },
    });
  }

  const roleDefs: Array<{ code: string; name: string; perms: string[] }> = [
    { code: SystemRole.BUYER, name: 'Buyer / Home Seeker', perms: [] },
    { code: SystemRole.TENANT, name: 'Tenant', perms: [] },
    { code: SystemRole.INVESTOR, name: 'Property Investor', perms: [] },
    { code: SystemRole.OWNER, name: 'Property Owner', perms: [PERMISSIONS.LISTING_CREATE, PERMISSIONS.LISTING_UPDATE_OWN] },
    { code: SystemRole.SELLER, name: 'Seller', perms: [PERMISSIONS.LISTING_CREATE, PERMISSIONS.LISTING_UPDATE_OWN] },
    { code: SystemRole.LANDLORD, name: 'Landlord', perms: [PERMISSIONS.LISTING_CREATE, PERMISSIONS.LISTING_UPDATE_OWN] },
    {
      code: SystemRole.INDEPENDENT_AGENT,
      name: 'Independent Agent',
      perms: [
        PERMISSIONS.LISTING_CREATE,
        PERMISSIONS.LISTING_UPDATE_OWN,
        PERMISSIONS.CRM_READ_OWN,
        PERMISSIONS.CRM_UPDATE_LEAD,
        PERMISSIONS.BILLING_MANAGE,
      ],
    },
    {
      code: SystemRole.AGENCY_OWNER,
      name: 'Agency Owner',
      perms: [
        PERMISSIONS.LISTING_CREATE,
        PERMISSIONS.LISTING_READ_ORG,
        PERMISSIONS.LISTING_UPDATE_OWN,
        PERMISSIONS.LISTING_UPDATE_ORG,
        PERMISSIONS.LISTING_APPROVE_ORG,
        PERMISSIONS.CRM_READ_OWN,
        PERMISSIONS.CRM_READ_ORG,
        PERMISSIONS.CRM_ASSIGN_LEAD,
        PERMISSIONS.CRM_UPDATE_LEAD,
        PERMISSIONS.ORG_MANAGE_MEMBERS,
        PERMISSIONS.ORG_MANAGE_BRANCHES,
        PERMISSIONS.ORG_VIEW_ANALYTICS,
        PERMISSIONS.BILLING_MANAGE,
      ],
    },
    {
      code: SystemRole.AGENCY_MANAGER,
      name: 'Agency Manager',
      perms: [
        PERMISSIONS.LISTING_CREATE,
        PERMISSIONS.LISTING_READ_ORG,
        PERMISSIONS.LISTING_UPDATE_ORG,
        PERMISSIONS.LISTING_APPROVE_ORG,
        PERMISSIONS.CRM_READ_ORG,
        PERMISSIONS.CRM_ASSIGN_LEAD,
        PERMISSIONS.CRM_UPDATE_LEAD,
        PERMISSIONS.ORG_VIEW_ANALYTICS,
      ],
    },
    {
      code: SystemRole.AGENCY_AGENT,
      name: 'Agency Agent',
      perms: [
        PERMISSIONS.LISTING_CREATE,
        PERMISSIONS.LISTING_READ_ORG,
        PERMISSIONS.LISTING_UPDATE_OWN,
        PERMISSIONS.CRM_READ_OWN,
        PERMISSIONS.CRM_UPDATE_LEAD,
      ],
    },
    {
      code: SystemRole.DEVELOPER,
      name: 'Builder / Developer',
      perms: [
        PERMISSIONS.LISTING_CREATE,
        PERMISSIONS.LISTING_READ_ORG,
        PERMISSIONS.LISTING_UPDATE_ORG,
        PERMISSIONS.PROJECT_MANAGE,
        PERMISSIONS.UNIT_RESERVE_UPDATE,
        PERMISSIONS.CHANNEL_PARTNER_MANAGE,
        PERMISSIONS.CRM_READ_ORG,
        PERMISSIONS.CRM_ASSIGN_LEAD,
        PERMISSIONS.CRM_UPDATE_LEAD,
        PERMISSIONS.ORG_MANAGE_MEMBERS,
        PERMISSIONS.ORG_VIEW_ANALYTICS,
        PERMISSIONS.BILLING_MANAGE,
      ],
    },
    {
      code: SystemRole.DEVELOPER_SALES_REP,
      name: 'Developer Sales Representative',
      perms: [
        PERMISSIONS.UNIT_RESERVE_UPDATE,
        PERMISSIONS.CRM_READ_OWN,
        PERMISSIONS.CRM_UPDATE_LEAD,
      ],
    },
    {
      code: SystemRole.PROPERTY_MANAGER_ORG,
      name: 'Property Management Company',
      perms: [
        PERMISSIONS.PM_PORTFOLIO_MANAGE,
        PERMISSIONS.PM_RENT_MANAGE,
        PERMISSIONS.PM_MAINTENANCE_MANAGE,
        PERMISSIONS.ORG_MANAGE_MEMBERS,
        PERMISSIONS.ORG_VIEW_ANALYTICS,
        PERMISSIONS.BILLING_MANAGE,
      ],
    },
    {
      code: SystemRole.PROPERTY_MANAGER_STAFF,
      name: 'Property Management Staff',
      perms: [PERMISSIONS.PM_PORTFOLIO_MANAGE, PERMISSIONS.PM_RENT_MANAGE, PERMISSIONS.PM_MAINTENANCE_MANAGE],
    },
    {
      code: SystemRole.SUPER_ADMIN,
      name: 'Super Administrator',
      perms: allPermissionCodes,
    },
    {
      code: SystemRole.SUPPORT_ADMIN,
      name: 'Support Administrator',
      perms: [PERMISSIONS.ADMIN_ENQUIRY_OVERSIGHT, PERMISSIONS.ADMIN_USERS_MANAGE, PERMISSIONS.ADMIN_AUDIT_VIEW],
    },
    {
      code: SystemRole.MODERATION_STAFF,
      name: 'Moderation & Verification Staff',
      perms: [PERMISSIONS.LISTING_MODERATE_PLATFORM, PERMISSIONS.VERIFICATION_REVIEW],
    },
  ];

  const allPerms = await prisma.permission.findMany();
  const permByCode = new Map(allPerms.map((p) => [p.code, p.id]));
  const roleByCode = new Map<string, string>();

  for (const def of roleDefs) {
    const role = await prisma.role.upsert({
      where: { code: def.code },
      update: { name: def.name },
      create: { code: def.code, name: def.name },
    });
    roleByCode.set(def.code, role.id);

    for (const pCode of def.perms) {
      const pid = permByCode.get(pCode);
      if (pid) {
        await prisma.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: role.id, permissionId: pid } },
          update: {},
          create: { roleId: role.id, permissionId: pid },
        });
      }
    }
  }

  // 2. Locations (India-first multi-city + international extensible country anchor)
  const india = await prisma.country.upsert({
    where: { code: 'IN' },
    update: {},
    create: { code: 'IN', name: 'India', currencyCode: 'INR', phoneCode: '+91' },
  });
  await prisma.country.upsert({
    where: { code: 'AE' },
    update: {},
    create: { code: 'AE', name: 'United Arab Emirates', currencyCode: 'AED', phoneCode: '+971' },
  });

  const karnataka = await prisma.state.upsert({
    where: { slug: 'karnataka' },
    update: {},
    create: { countryId: india.id, code: 'KA', name: 'Karnataka', slug: 'karnataka' },
  });
  const maharashtra = await prisma.state.upsert({
    where: { slug: 'maharashtra' },
    update: {},
    create: { countryId: india.id, code: 'MH', name: 'Maharashtra', slug: 'maharashtra' },
  });
  const haryana = await prisma.state.upsert({
    where: { slug: 'haryana-ncr' },
    update: {},
    create: { countryId: india.id, code: 'HR', name: 'Haryana (NCR)', slug: 'haryana-ncr' },
  });
  const telangana = await prisma.state.upsert({
    where: { slug: 'telangana' },
    update: {},
    create: { countryId: india.id, code: 'TG', name: 'Telangana', slug: 'telangana' },
  });

  await prisma.jurisdictionStampDutyRule.upsert({
    where: { stateId_buyerGenderCategory: { stateId: karnataka.id, buyerGenderCategory: 'STANDARD' } },
    update: {},
    create: {
      stateId: karnataka.id,
      buyerGenderCategory: 'STANDARD',
      stampDutyPct: 5.0,
      registrationFeePct: 1.0,
      sourceReference: 'Karnataka Stamps Act reference schedule (configurable admin parameter)',
    },
  });
  await prisma.jurisdictionStampDutyRule.upsert({
    where: { stateId_buyerGenderCategory: { stateId: maharashtra.id, buyerGenderCategory: 'STANDARD' } },
    update: {},
    create: {
      stateId: maharashtra.id,
      buyerGenderCategory: 'STANDARD',
      stampDutyPct: 6.0,
      registrationFeePct: 1.0,
      sourceReference: 'Maharashtra Stamp Act reference schedule (configurable admin parameter)',
    },
  });

  const bengaluru = await prisma.city.upsert({
    where: { slug: 'bengaluru' },
    update: {},
    create: {
      stateId: karnataka.id,
      name: 'Bengaluru',
      slug: 'bengaluru',
      latitude: 12.9716,
      longitude: 77.5946,
      isPopular: true,
      guideSummary: 'India’s technology capital with strong residential absorption across Indiranagar, Whitefield, and North Bengaluru.',
    },
  });
  const mumbai = await prisma.city.upsert({
    where: { slug: 'mumbai' },
    update: {},
    create: {
      stateId: maharashtra.id,
      name: 'Mumbai',
      slug: 'mumbai',
      latitude: 19.076,
      longitude: 72.8777,
      isPopular: true,
      guideSummary: 'Premier financial hub spanning Bandra, Worli, Powai, and BKC commercial districts.',
    },
  });
  const gurugram = await prisma.city.upsert({
    where: { slug: 'gurugram' },
    update: {},
    create: {
      stateId: haryana.id,
      name: 'Gurugram',
      slug: 'gurugram',
      latitude: 28.4595,
      longitude: 77.0266,
      isPopular: true,
      guideSummary: 'Luxury high-rise and corporate corridor along Golf Course Road and Dwarka Expressway.',
    },
  });
  const hyderabad = await prisma.city.upsert({
    where: { slug: 'hyderabad' },
    update: {},
    create: {
      stateId: telangana.id,
      name: 'Hyderabad',
      slug: 'hyderabad',
      latitude: 17.385,
      longitude: 78.4867,
      isPopular: true,
      guideSummary: 'Fast-growing West Hyderabad corridor across Jubilee Hills, Financial District, and Kokapet.',
    },
  });

  const indiranagar = await prisma.locality.upsert({
    where: { slug: 'indiranagar-bengaluru' },
    update: {},
    create: {
      cityId: bengaluru.id,
      name: 'Indiranagar',
      slug: 'indiranagar-bengaluru',
      latitude: 12.9784,
      longitude: 77.6408,
      isPopular: true,
      avgPriceSqFt: 16800,
      guideContent: 'Tree-lined central residential & high-street commercial district with Purple Line Metro access.',
    },
  });
  const whitefield = await prisma.locality.upsert({
    where: { slug: 'whitefield-bengaluru' },
    update: {},
    create: {
      cityId: bengaluru.id,
      name: 'Whitefield',
      slug: 'whitefield-bengaluru',
      latitude: 12.9698,
      longitude: 77.75,
      isPopular: true,
      avgPriceSqFt: 10900,
      guideContent: 'ITPL & metro-connected eastern hub featuring gated townships and Grade-A office campuses.',
    },
  });
  const bandraWest = await prisma.locality.upsert({
    where: { slug: 'bandra-west-mumbai' },
    update: {},
    create: {
      cityId: mumbai.id,
      name: 'Bandra West',
      slug: 'bandra-west-mumbai',
      latitude: 19.0596,
      longitude: 72.8295,
      isPopular: true,
      avgPriceSqFt: 58000,
      guideContent: 'Iconic sea-facing neighbourhood near BKC with luxury residences and boutique retail.',
    },
  });
  const dlfPhase5 = await prisma.locality.upsert({
    where: { slug: 'dlf-phase-5-gurugram' },
    update: {},
    create: {
      cityId: gurugram.id,
      name: 'DLF Phase 5',
      slug: 'dlf-phase-5-gurugram',
      latitude: 28.4362,
      longitude: 77.0987,
      isPopular: true,
      avgPriceSqFt: 24500,
      guideContent: 'Golf Course Road enclave offering ultra-luxury condominiums and rapid metro connectivity.',
    },
  });
  const jubileeHills = await prisma.locality.upsert({
    where: { slug: 'jubilee-hills-hyderabad' },
    update: {},
    create: {
      cityId: hyderabad.id,
      name: 'Jubilee Hills',
      slug: 'jubilee-hills-hyderabad',
      latitude: 17.4326,
      longitude: 78.4071,
      isPopular: true,
      avgPriceSqFt: 15400,
      guideContent: 'Prestigious hilltop residential zone minutes from HITEC City and Banjara Hills.',
    },
  });

  await prisma.locationAlias.createMany({
    data: [
      { localityId: indiranagar.id, alias: '100 Feet Road' },
      { localityId: whitefield.id, alias: 'ITPL' },
      { localityId: bandraWest.id, alias: 'Pali Hill' },
      { localityId: dlfPhase5.id, alias: 'Golf Course Road' },
    ],
    skipDuplicates: true,
  });

  // 3. Property Types & Amenities
  const typeEntries: Array<[PropertyTypeCode, PropertyCategory, string]> = [
    [PropertyTypeCode.APARTMENT, PropertyCategory.RESIDENTIAL, 'Apartment'],
    [PropertyTypeCode.FLAT, PropertyCategory.RESIDENTIAL, 'Flat'],
    [PropertyTypeCode.INDEPENDENT_HOUSE, PropertyCategory.RESIDENTIAL, 'Independent House'],
    [PropertyTypeCode.VILLA, PropertyCategory.RESIDENTIAL, 'Villa'],
    [PropertyTypeCode.BUILDER_FLOOR, PropertyCategory.RESIDENTIAL, 'Builder Floor'],
    [PropertyTypeCode.RESIDENTIAL_PLOT, PropertyCategory.RESIDENTIAL, 'Residential Plot'],
    [PropertyTypeCode.FARMHOUSE, PropertyCategory.RESIDENTIAL, 'Farmhouse'],
    [PropertyTypeCode.STUDIO_APARTMENT, PropertyCategory.RESIDENTIAL, 'Studio Apartment'],
    [PropertyTypeCode.TOWNHOUSE, PropertyCategory.RESIDENTIAL, 'Townhouse'],
    [PropertyTypeCode.OFFICE_SPACE, PropertyCategory.COMMERCIAL, 'Office Space'],
    [PropertyTypeCode.SHOP, PropertyCategory.COMMERCIAL, 'Shop'],
    [PropertyTypeCode.SHOWROOM, PropertyCategory.COMMERCIAL, 'Showroom'],
    [PropertyTypeCode.WAREHOUSE, PropertyCategory.COMMERCIAL, 'Warehouse'],
    [PropertyTypeCode.INDUSTRIAL_PROPERTY, PropertyCategory.COMMERCIAL, 'Industrial Property'],
    [PropertyTypeCode.COMMERCIAL_LAND, PropertyCategory.COMMERCIAL, 'Commercial Land'],
    [PropertyTypeCode.COWORKING_SPACE, PropertyCategory.COMMERCIAL, 'Coworking Space'],
    [PropertyTypeCode.COMMERCIAL_BUILDING, PropertyCategory.COMMERCIAL, 'Commercial Building'],
  ];
  for (let i = 0; i < typeEntries.length; i += 1) {
    const [code, category, name] = typeEntries[i]!;
    await prisma.propertyType.upsert({
      where: { code },
      update: { category, name, sortOrder: i },
      create: { code, category, name, sortOrder: i },
    });
  }

  const amenityDefs = [
    { code: 'SWIMMING_POOL', name: 'Swimming Pool', category: 'LEISURE', iconName: 'Waves' },
    { code: 'GYM', name: 'Fitness Center', category: 'LEISURE', iconName: 'Dumbbell' },
    { code: 'SECURITY_24X7', name: '24x7 Security & CCTV', category: 'SAFETY', iconName: 'ShieldCheck' },
    { code: 'POWER_BACKUP', name: 'Full Power Backup', category: 'UTILITY', iconName: 'Zap' },
    { code: 'COVERED_PARKING', name: 'Covered Parking', category: 'PARKING', iconName: 'Car' },
    { code: 'EV_CHARGING', name: 'EV Charging Station', category: 'UTILITY', iconName: 'BatteryCharging' },
    { code: 'CLUBHOUSE', name: 'Resident Clubhouse', category: 'LEISURE', iconName: 'Building2' },
    { code: 'METRO_NEARBY', name: 'Near Metro Station', category: 'TRANSIT', iconName: 'TrainFront' },
    { code: 'HIGH_SPEED_LIFT', name: 'High-Speed Elevators', category: 'BUILDING', iconName: 'ArrowUpDown' },
    { code: 'VAASTU_COMPLIANT', name: 'Vaastu Compliant', category: 'DESIGN', iconName: 'Compass' },
  ];
  const amenityRecords = [];
  for (const a of amenityDefs) {
    amenityRecords.push(
      await prisma.amenity.upsert({ where: { code: a.code }, update: a, create: a }),
    );
  }

  // 4. Users across every persona (Demo password: Password123!)
  const demoPassHash = await bcrypt.hash('Password123!', 10);

  async function ensureUser(input: {
    email: string;
    fullName: string;
    slug: string;
    phone: string;
    roles: SystemRole[];
    cityId?: string;
    verified?: boolean;
    bio?: string;
    experienceYears?: number;
    specialisations?: string[];
  }) {
    const user = await prisma.user.upsert({
      where: { email: input.email },
      update: { fullName: input.fullName, emailVerified: true },
      create: {
        email: input.email,
        fullName: input.fullName,
        slug: input.slug,
        phone: input.phone,
        emailVerified: true,
        phoneVerified: true,
        profile: {
          create: {
            cityId: input.cityId,
            bio: input.bio,
            experienceYears: input.experienceYears,
            specialisations: input.specialisations || [],
            languages: ['English', 'Hindi', 'Kannada'],
            verificationStatus: input.verified ? VerificationStatus.VERIFIED : VerificationStatus.UNVERIFIED,
            verifiedAt: input.verified ? new Date() : null,
            ratingAvg: input.verified ? 4.8 : 0,
            reviewCount: input.verified ? 14 : 0,
          },
        },
        credentials: {
          create: {
            provider: 'LOCAL',
            passwordHash: demoPassHash,
          },
        },
        notificationPreference: {
          create: { inAppEnabled: true, emailEnabled: true },
        },
      },
    });

    for (const r of input.roles) {
      const roleId = roleByCode.get(r);
      if (roleId) {
        await prisma.userRole.upsert({
          where: { userId_roleId: { userId: user.id, roleId } },
          update: {},
          create: { userId: user.id, roleId },
        });
      }
    }
    return user;
  }

  const adminUser = await ensureUser({
    email: 'admin@agentondeal.local',
    fullName: 'Vikramaditya Rao',
    slug: 'vikram-admin',
    phone: '+919900000001',
    roles: [SystemRole.SUPER_ADMIN],
    cityId: bengaluru.id,
    verified: true,
  });

  const buyerUser = await ensureUser({
    email: 'buyer@agentondeal.local',
    fullName: 'Ananya Deshmukh',
    slug: 'ananya-deshmukh',
    phone: '+919900000002',
    roles: [SystemRole.BUYER, SystemRole.TENANT, SystemRole.INVESTOR],
    cityId: bengaluru.id,
  });

  const ownerUser = await ensureUser({
    email: 'owner@agentondeal.local',
    fullName: 'Rajeshwari Menon',
    slug: 'rajeshwari-menon',
    phone: '+919900000003',
    roles: [SystemRole.OWNER, SystemRole.SELLER, SystemRole.LANDLORD],
    cityId: bengaluru.id,
    verified: true,
  });

  const independentAgent = await ensureUser({
    email: 'agent@agentondeal.local',
    fullName: 'Rohan Kulkarni',
    slug: 'rohan-kulkarni',
    phone: '+919900000004',
    roles: [SystemRole.INDEPENDENT_AGENT],
    cityId: bengaluru.id,
    verified: true,
    experienceYears: 9,
    specialisations: ['Luxury Apartments', 'Indiranagar & Whitefield', 'NRI Advisory'],
    bio: 'RERA-registered luxury residential consultant advising buyers across Central & East Bengaluru since 2017.',
  });

  const agencyOwner = await ensureUser({
    email: 'agency@agentondeal.local',
    fullName: 'Meera Kapoor',
    slug: 'meera-kapoor',
    phone: '+919900000005',
    roles: [SystemRole.AGENCY_OWNER],
    cityId: mumbai.id,
    verified: true,
    experienceYears: 14,
    specialisations: ['Prime Residential', 'Commercial Leasing'],
  });

  const agencyAgent = await ensureUser({
    email: 'agency.agent@agentondeal.local',
    fullName: 'Siddharth Verma',
    slug: 'siddharth-verma',
    phone: '+919900000006',
    roles: [SystemRole.AGENCY_AGENT],
    cityId: mumbai.id,
    verified: true,
    experienceYears: 5,
    specialisations: ['Bandra West', 'BKC Commercial'],
  });

  const developerUser = await ensureUser({
    email: 'developer@agentondeal.local',
    fullName: 'Arjun Reddy',
    slug: 'arjun-reddy',
    phone: '+919900000007',
    roles: [SystemRole.DEVELOPER],
    cityId: bengaluru.id,
    verified: true,
  });

  const pmUser = await ensureUser({
    email: 'pm@agentondeal.local',
    fullName: 'Neha Bhatia',
    slug: 'neha-bhatia',
    phone: '+919900000008',
    roles: [SystemRole.PROPERTY_MANAGER_ORG],
    cityId: gurugram.id,
    verified: true,
  });

  // 5. Organisations (Agency, Developer, Property Manager)
  const apexAgency = await prisma.organisation.upsert({
    where: { slug: 'apex-prime-realty' },
    update: {},
    create: {
      name: 'Apex Prime Realty',
      slug: 'apex-prime-realty',
      type: OrganisationType.AGENCY,
      tagline: 'Institutional & luxury advisory across Mumbai and Bengaluru',
      description: 'Multi-city brokerage specializing in verified resale, Grade-A leasing, and developer mandates.',
      email: 'desk@apexprimerealty.local',
      phone: '+912240001100',
      reraNumber: 'A51800012904',
      cityId: mumbai.id,
      verificationStatus: VerificationStatus.VERIFIED,
      verifiedAt: new Date(),
      isFeatured: true,
    },
  });

  const mumbaiBranch = await prisma.branch.upsert({
    where: { organisationId_code: { organisationId: apexAgency.id, code: 'BOM-HQ' } },
    update: {},
    create: {
      organisationId: apexAgency.id,
      name: 'Mumbai Bandra HQ',
      code: 'BOM-HQ',
      cityId: mumbai.id,
      addressLine: 'Linking Road, Bandra West, Mumbai 400050',
      isHeadOffice: true,
    },
  });

  await prisma.organisationMember.upsert({
    where: { organisationId_userId: { organisationId: apexAgency.id, userId: agencyOwner.id } },
    update: {},
    create: {
      organisationId: apexAgency.id,
      userId: agencyOwner.id,
      memberRole: SystemRole.AGENCY_OWNER,
      permissions: Object.values(PERMISSIONS),
      branchId: mumbaiBranch.id,
      status: OrgMemberStatus.ACTIVE,
      joinedAt: new Date(),
    },
  });

  await prisma.organisationMember.upsert({
    where: { organisationId_userId: { organisationId: apexAgency.id, userId: agencyAgent.id } },
    update: {},
    create: {
      organisationId: apexAgency.id,
      userId: agencyAgent.id,
      memberRole: SystemRole.AGENCY_AGENT,
      permissions: [PERMISSIONS.LISTING_CREATE, PERMISSIONS.LISTING_READ_ORG, PERMISSIONS.CRM_READ_OWN, PERMISSIONS.CRM_UPDATE_LEAD],
      branchId: mumbaiBranch.id,
      status: OrgMemberStatus.ACTIVE,
      joinedAt: new Date(),
    },
  });

  const horizonOrg = await prisma.organisation.upsert({
    where: { slug: 'horizon-urban-developers' },
    update: {},
    create: {
      name: 'Horizon Urban Developers',
      slug: 'horizon-urban-developers',
      type: OrganisationType.DEVELOPER,
      tagline: 'Design-led residential communities & Grade-A business campuses',
      email: 'sales@horizonurban.local',
      phone: '+918040002200',
      reraNumber: 'PRM/KA/RERA/1251/446/PR/240112',
      cityId: bengaluru.id,
      verificationStatus: VerificationStatus.VERIFIED,
      verifiedAt: new Date(),
      isFeatured: true,
    },
  });

  await prisma.organisationMember.upsert({
    where: { organisationId_userId: { organisationId: horizonOrg.id, userId: developerUser.id } },
    update: {},
    create: {
      organisationId: horizonOrg.id,
      userId: developerUser.id,
      memberRole: SystemRole.DEVELOPER,
      permissions: [
        PERMISSIONS.PROJECT_MANAGE,
        PERMISSIONS.UNIT_RESERVE_UPDATE,
        PERMISSIONS.CHANNEL_PARTNER_MANAGE,
        PERMISSIONS.CRM_READ_ORG,
        PERMISSIONS.CRM_ASSIGN_LEAD,
      ],
      status: OrgMemberStatus.ACTIVE,
      joinedAt: new Date(),
    },
  });

  const horizonDev = await prisma.developer.upsert({
    where: { organisationId: horizonOrg.id },
    update: {},
    create: {
      organisationId: horizonOrg.id,
      establishedYear: 2011,
      completedProjects: 14,
      ongoingProjects: 3,
      headquartersCity: 'Bengaluru',
      aboutSummary: 'Award-winning urban developer delivering sustainable high-rise residences and commercial parks.',
    },
  });

  const crestPmOrg = await prisma.organisation.upsert({
    where: { slug: 'crestline-property-management' },
    update: {},
    create: {
      name: 'Crestline Property Management',
      slug: 'crestline-property-management',
      type: OrganisationType.PROPERTY_MANAGEMENT,
      tagline: 'Turnkey landlord portfolio, lease & maintenance operations',
      email: 'care@crestlinepm.local',
      phone: '+911244003300',
      cityId: gurugram.id,
      verificationStatus: VerificationStatus.VERIFIED,
      verifiedAt: new Date(),
    },
  });

  await prisma.organisationMember.upsert({
    where: { organisationId_userId: { organisationId: crestPmOrg.id, userId: pmUser.id } },
    update: {},
    create: {
      organisationId: crestPmOrg.id,
      userId: pmUser.id,
      memberRole: SystemRole.PROPERTY_MANAGER_ORG,
      permissions: [PERMISSIONS.PM_PORTFOLIO_MANAGE, PERMISSIONS.PM_RENT_MANAGE, PERMISSIONS.PM_MAINTENANCE_MANAGE],
      status: OrgMemberStatus.ACTIVE,
      joinedAt: new Date(),
    },
  });

  // 6. Developer Project -> Phase -> Building -> Floor -> UnitType -> Units
  const crestProject = await prisma.project.upsert({
    where: { slug: 'horizon-crest-whitefield' },
    update: {},
    create: {
      developerId: horizonDev.id,
      slug: 'horizon-crest-whitefield',
      name: 'Horizon Crest Residences',
      category: PropertyCategory.RESIDENTIAL,
      status: ListingStatus.PUBLISHED,
      constructionStatus: ConstructionStatus.UNDER_CONSTRUCTION,
      verificationStatus: VerificationStatus.VERIFIED,
      isFeatured: true,
      cityId: bengaluru.id,
      localityId: whitefield.id,
      addressLine: 'ITPL Main Road, Whitefield, Bengaluru 560066',
      latitude: 12.9718,
      longitude: 77.7495,
      reraNumber: 'PRM/KA/RERA/1251/446/PR/240908/007120',
      launchDate: new Date('2025-03-01'),
      expectedCompletion: new Date('2028-06-30'),
      minPrice: 13500000,
      maxPrice: 28500000,
      description: 'Low-density 12-acre gated community featuring 3 & 4 BHK sky residences, a 45,000 sq.ft clubhouse, and direct metro skywalk access.',
      highlights: ['45,000 sq.ft Clubhouse', '82% Open Green Space', '400m from Metro Station', 'IGBC Platinum Pre-Certified'],
      amenities: ['Swimming Pool', 'Clubhouse', 'EV Charging', 'Tennis Court', 'Co-working Lounge'],
      paymentPlansJson: [
        { stage: 'Booking Token', pct: 10 },
        { stage: 'Foundation & Plinth', pct: 20 },
        { stage: 'Superstructure Milestones', pct: 50 },
        { stage: 'Possession & Handover', pct: 20 },
      ],
    },
  });

  const phase1 = await prisma.projectPhase.upsert({
    where: { projectId_phaseCode: { projectId: crestProject.id, phaseCode: 'PH-1' } },
    update: {},
    create: {
      projectId: crestProject.id,
      name: 'Phase 1 — Central Park',
      phaseCode: 'PH-1',
      completionDate: new Date('2028-06-30'),
      reraNumber: 'PRM/KA/RERA/1251/446/PR/240908/007120',
    },
  });

  const towerA = await prisma.building.upsert({
    where: { phaseId_code: { phaseId: phase1.id, code: 'TWR-A' } },
    update: {},
    create: { phaseId: phase1.id, name: 'Tower A — Meridian', code: 'TWR-A', totalFloors: 24 },
  });

  const existingFloor12 = await prisma.floor.findUnique({
    where: { buildingId_floorNumber: { buildingId: towerA.id, floorNumber: 12 } },
  });
  const floor12 =
    existingFloor12 ||
    (await prisma.floor.create({
      data: { buildingId: towerA.id, floorNumber: 12, label: '12th Floor' },
    }));

  let unitType3Bhk = await prisma.unitType.findFirst({ where: { projectId: crestProject.id, bhkConfig: '3 BHK' } });
  if (!unitType3Bhk) {
    unitType3Bhk = await prisma.unitType.create({
      data: {
        projectId: crestProject.id,
        name: '3 BHK Grand Corner',
        bhkConfig: '3 BHK',
        bedrooms: 3,
        bathrooms: 3,
        carpetAreaSqFt: 1420,
        builtUpAreaSqFt: 1980,
        basePrice: 17800000,
      },
    });
  }

  const seedUnits: Array<{ ref: string; num: string; status: UnitStatus; price: number }> = [
    { ref: 'HCR-A-1201', num: '1201', status: UnitStatus.AVAILABLE, price: 17800000 },
    { ref: 'HCR-A-1202', num: '1202', status: UnitStatus.AVAILABLE, price: 18100000 },
    { ref: 'HCR-A-1203', num: '1203', status: UnitStatus.RESERVED, price: 18400000 },
    { ref: 'HCR-A-1204', num: '1204', status: UnitStatus.SOLD, price: 17950000 },
  ];
  for (const u of seedUnits) {
    await prisma.unit.upsert({
      where: { unitReference: u.ref },
      update: {},
      create: {
        floorId: floor12.id,
        unitTypeId: unitType3Bhk.id,
        unitReference: u.ref,
        unitNumber: u.num,
        facing: FacingDirection.EAST,
        price: u.price,
        status: u.status,
      },
    });
  }

  await prisma.channelPartner.upsert({
    where: { developerId_agencyOrganisationId: { developerId: horizonDev.id, agencyOrganisationId: apexAgency.id } },
    update: {},
    create: {
      developerId: horizonDev.id,
      agencyOrganisationId: apexAgency.id,
      approvalStatus: 'APPROVED',
      commissionPct: 2.25,
    },
  });

  // 7. Marketplace Property Listings (Residential & Commercial, Buy & Rent, Verified & Sponsored)
  const listingSeeds = [
    {
      referenceCode: 'AOD-BLR-1001',
      slug: '3-bhk-corner-residence-indiranagar-100ft',
      title: 'Sunlit 3 BHK Luxury Corner Residence off 100 Ft Road',
      description: 'Architect-designed 3 BHK residence featuring Italian marble living room, two covered car parks, private deck overlooking mature avenue trees, and 5-minute walk to Indiranagar Metro.',
      category: PropertyCategory.RESIDENTIAL,
      propertyType: PropertyTypeCode.APARTMENT,
      purpose: ListingPurpose.BUY,
      postedByType: PostedByType.AGENT,
      createdByUserId: independentAgent.id,
      assignedToUserId: independentAgent.id,
      organisationId: null,
      stateId: karnataka.id,
      cityId: bengaluru.id,
      localityId: indiranagar.id,
      addressLine: '12th Main, HAL 2nd Stage, Indiranagar, Bengaluru',
      postalCode: '560038',
      latitude: 12.9765,
      longitude: 77.6412,
      price: 31500000,
      bedrooms: 3,
      bathrooms: 3,
      builtUpAreaSqFt: 2180,
      carpetAreaSqFt: 1740,
      floorNumber: 4,
      totalFloors: 7,
      furnishing: FurnishingStatus.SEMI_FURNISHED,
      facing: FacingDirection.NORTH_EAST,
      constructionStatus: ConstructionStatus.READY_TO_MOVE,
      listingStatus: ListingStatus.PUBLISHED,
      verificationStatus: VerificationStatus.VERIFIED,
      isFeatured: true,
      isSponsored: false,
      reraNumber: 'PRM/KA/RERA/1251/446/AG/210402',
      coverUrl: 'https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=1200&q=80',
    },
    {
      referenceCode: 'AOD-MUM-1002',
      slug: 'sea-view-4-bhk-pali-hill-bandra-west',
      title: 'Panoramic Sea-View 4 BHK Duplex on Pali Hill',
      description: 'Rare full-floor luxury residence in Bandra West with private elevator foyer, wraparound terrace, modular Miele kitchen, and dedicated staff quarters.',
      category: PropertyCategory.RESIDENTIAL,
      propertyType: PropertyTypeCode.APARTMENT,
      purpose: ListingPurpose.BUY,
      postedByType: PostedByType.AGENCY,
      createdByUserId: agencyOwner.id,
      assignedToUserId: agencyAgent.id,
      organisationId: apexAgency.id,
      stateId: maharashtra.id,
      cityId: mumbai.id,
      localityId: bandraWest.id,
      addressLine: 'Nargis Dutt Road, Pali Hill, Bandra West, Mumbai',
      postalCode: '400050',
      latitude: 19.0628,
      longitude: 72.8264,
      price: 145000000,
      bedrooms: 4,
      bathrooms: 5,
      builtUpAreaSqFt: 3250,
      carpetAreaSqFt: 2560,
      floorNumber: 14,
      totalFloors: 18,
      furnishing: FurnishingStatus.FULLY_FURNISHED,
      facing: FacingDirection.WEST,
      constructionStatus: ConstructionStatus.READY_TO_MOVE,
      listingStatus: ListingStatus.PUBLISHED,
      verificationStatus: VerificationStatus.VERIFIED,
      isFeatured: true,
      isSponsored: true,
      reraNumber: 'A51800012904',
      coverUrl: 'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1200&q=80',
    },
    {
      referenceCode: 'AOD-GGN-1003',
      slug: 'fully-furnished-villa-dlf-phase-5-gurugram',
      title: '4 BHK Contemporary Villa with Private Lawn in DLF Phase 5',
      description: 'Managed gated-enclave villa available for immediate corporate or family lease with manicured garden, smart home automation, and 100% DG backup.',
      category: PropertyCategory.RESIDENTIAL,
      propertyType: PropertyTypeCode.VILLA,
      purpose: ListingPurpose.RENT,
      postedByType: PostedByType.OWNER,
      createdByUserId: ownerUser.id,
      assignedToUserId: ownerUser.id,
      organisationId: null,
      stateId: haryana.id,
      cityId: gurugram.id,
      localityId: dlfPhase5.id,
      addressLine: 'Golf Course Road Enclave, DLF Phase 5, Gurugram',
      postalCode: '122009',
      latitude: 28.4368,
      longitude: 77.0992,
      price: 225000,
      bedrooms: 4,
      bathrooms: 4,
      builtUpAreaSqFt: 3800,
      carpetAreaSqFt: 3100,
      floorNumber: 0,
      totalFloors: 2,
      furnishing: FurnishingStatus.FULLY_FURNISHED,
      facing: FacingDirection.NORTH,
      constructionStatus: ConstructionStatus.READY_TO_MOVE,
      listingStatus: ListingStatus.PUBLISHED,
      verificationStatus: VerificationStatus.VERIFIED,
      isFeatured: true,
      isSponsored: false,
      coverUrl: 'https://images.unsplash.com/photo-1613977257363-707ba9348227?auto=format&fit=crop&w=1200&q=80',
    },
    {
      referenceCode: 'AOD-BLR-1004',
      slug: 'grade-a-office-floor-whitefield-itpl',
      title: '12,500 Sq.Ft Warm-Shell Grade-A Office Floor near ITPL Metro',
      description: 'LEED Gold commercial office plate ideal for GCCs and software teams, with 180 workstations capacity, high-speed fiber risers, and 18 basement bays.',
      category: PropertyCategory.COMMERCIAL,
      propertyType: PropertyTypeCode.OFFICE_SPACE,
      purpose: ListingPurpose.LEASE,
      postedByType: PostedByType.AGENCY,
      createdByUserId: agencyOwner.id,
      assignedToUserId: agencyAgent.id,
      organisationId: apexAgency.id,
      stateId: karnataka.id,
      cityId: bengaluru.id,
      localityId: whitefield.id,
      addressLine: 'EPIP Zone, Whitefield, Bengaluru',
      postalCode: '560066',
      latitude: 12.9815,
      longitude: 77.7365,
      price: 1125000,
      bedrooms: null,
      bathrooms: 4,
      builtUpAreaSqFt: 12500,
      carpetAreaSqFt: 9800,
      floorNumber: 6,
      totalFloors: 11,
      furnishing: FurnishingStatus.UNFURNISHED,
      facing: FacingDirection.EAST,
      constructionStatus: ConstructionStatus.READY_TO_MOVE,
      listingStatus: ListingStatus.PUBLISHED,
      verificationStatus: VerificationStatus.VERIFIED,
      isFeatured: true,
      isSponsored: true,
      coverUrl: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1200&q=80',
    },
    {
      referenceCode: 'AOD-HYD-1005',
      slug: 'modern-3-bhk-flat-jubilee-hills-hyderabad',
      title: '3 BHK Boutique Residence in Jubilee Hills Road No. 45',
      description: 'Low-rise boutique apartment featuring generous cross-ventilation, Italian bath fixtures, home office nook, and peaceful residential street.',
      category: PropertyCategory.RESIDENTIAL,
      propertyType: PropertyTypeCode.FLAT,
      purpose: ListingPurpose.BUY,
      postedByType: PostedByType.OWNER,
      createdByUserId: ownerUser.id,
      assignedToUserId: ownerUser.id,
      organisationId: null,
      stateId: telangana.id,
      cityId: hyderabad.id,
      localityId: jubileeHills.id,
      addressLine: 'Road No. 45, Jubilee Hills, Hyderabad',
      postalCode: '500033',
      latitude: 17.4312,
      longitude: 78.4048,
      price: 24800000,
      bedrooms: 3,
      bathrooms: 3,
      builtUpAreaSqFt: 2050,
      carpetAreaSqFt: 1620,
      floorNumber: 3,
      totalFloors: 5,
      furnishing: FurnishingStatus.SEMI_FURNISHED,
      facing: FacingDirection.EAST,
      constructionStatus: ConstructionStatus.READY_TO_MOVE,
      listingStatus: ListingStatus.PUBLISHED,
      verificationStatus: VerificationStatus.UNVERIFIED,
      isFeatured: false,
      isSponsored: false,
      coverUrl: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80',
    },
    {
      referenceCode: 'AOD-BLR-1006',
      slug: 'pending-review-2bhk-whitefield-resale',
      title: '2 BHK Smart Apartment Walking Distance to Hopefarm Metro',
      description: 'Well-maintained 2 BHK corner apartment awaiting platform moderation approval before public marketplace activation.',
      category: PropertyCategory.RESIDENTIAL,
      propertyType: PropertyTypeCode.APARTMENT,
      purpose: ListingPurpose.RESALE,
      postedByType: PostedByType.OWNER,
      createdByUserId: ownerUser.id,
      assignedToUserId: ownerUser.id,
      organisationId: null,
      stateId: karnataka.id,
      cityId: bengaluru.id,
      localityId: whitefield.id,
      addressLine: 'Channasandra Main Road, Whitefield, Bengaluru',
      postalCode: '560067',
      latitude: 12.9891,
      longitude: 77.7582,
      price: 11200000,
      bedrooms: 2,
      bathrooms: 2,
      builtUpAreaSqFt: 1290,
      carpetAreaSqFt: 980,
      floorNumber: 7,
      totalFloors: 14,
      furnishing: FurnishingStatus.SEMI_FURNISHED,
      facing: FacingDirection.NORTH,
      constructionStatus: ConstructionStatus.READY_TO_MOVE,
      listingStatus: ListingStatus.SUBMITTED,
      verificationStatus: VerificationStatus.PENDING,
      isFeatured: false,
      isSponsored: false,
      coverUrl: 'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=1200&q=80',
    },
  ];

  const createdListings = [];
  for (const item of listingSeeds) {
    const existing = await prisma.propertyListing.findUnique({ where: { referenceCode: item.referenceCode } });
    if (existing) {
      createdListings.push(existing);
      continue;
    }

    const prop = await prisma.property.create({
      data: {
        category: item.category,
        propertyType: item.propertyType,
        countryCode: 'IN',
        stateId: item.stateId,
        cityId: item.cityId,
        localityId: item.localityId,
        addressLine: item.addressLine,
        postalCode: item.postalCode,
        latitude: item.latitude,
        longitude: item.longitude,
        bedrooms: item.bedrooms,
        bathrooms: item.bathrooms,
        builtUpAreaSqFt: item.builtUpAreaSqFt,
        carpetAreaSqFt: item.carpetAreaSqFt,
        floorNumber: item.floorNumber,
        totalFloors: item.totalFloors,
        furnishing: item.furnishing,
        facing: item.facing,
        reraNumber: item.reraNumber,
        amenities: {
          create: amenityRecords.slice(0, 5).map((a) => ({ amenityId: a.id })),
        },
      },
    });

    const listing = await prisma.propertyListing.create({
      data: {
        referenceCode: item.referenceCode,
        slug: item.slug,
        propertyId: prop.id,
        createdByUserId: item.createdByUserId,
        assignedToUserId: item.assignedToUserId,
        organisationId: item.organisationId,
        postedByType: item.postedByType,
        purpose: item.purpose,
        title: item.title,
        description: item.description,
        currency: 'INR',
        price: item.price,
        pricePerSqFt: item.builtUpAreaSqFt ? Math.round(item.price / item.builtUpAreaSqFt) : null,
        constructionStatus: item.constructionStatus,
        listingStatus: item.listingStatus,
        verificationStatus: item.verificationStatus,
        isFeatured: item.isFeatured,
        isSponsored: item.isSponsored,
        publishedAt: item.listingStatus === ListingStatus.PUBLISHED ? new Date() : null,
        expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
        viewCount: 142,
        favouriteCount: 19,
        media: {
          create: [
            {
              mediaType: 'IMAGE',
              objectKey: `seed/${item.referenceCode}/cover.jpg`,
              url: item.coverUrl,
              thumbnailUrl: item.coverUrl,
              altText: item.title,
              sortOrder: 0,
              isCover: true,
            },
          ],
        },
        statusHistory: {
          create: {
            toStatus: item.listingStatus,
            changedByUserId: item.createdByUserId,
            reason: 'Initial seeded record',
          },
        },
      },
    });
    createdListings.push(listing);
  }

  // 8. Customer Discovery, Enquiry -> Lead -> CRM, Site Visit & PM Portfolio
  const primaryListing = createdListings[0];
  if (primaryListing) {
    await prisma.favourite.upsert({
      where: { userId_propertyListingId: { userId: buyerUser.id, propertyListingId: primaryListing.id } },
      update: {},
      create: { userId: buyerUser.id, propertyListingId: primaryListing.id },
    });

    const existingLead = await prisma.lead.findFirst({ where: { customerEmail: buyerUser.email } });
    if (!existingLead) {
      const enquiry = await prisma.enquiry.create({
        data: {
          submitterUserId: buyerUser.id,
          propertyListingId: primaryListing.id,
          enquiryType: 'SITE_VISIT',
          contactName: buyerUser.fullName,
          contactEmail: buyerUser.email,
          contactPhone: buyerUser.phone || '+919900000002',
          message: 'Interested in scheduling a Saturday morning visit with family.',
          consentAccepted: true,
        },
      });

      const lead = await prisma.lead.create({
        data: {
          enquiryId: enquiry.id,
          assignedToUserId: independentAgent.id,
          customerName: buyerUser.fullName,
          customerEmail: buyerUser.email,
          customerPhone: buyerUser.phone || '+919900000002',
          status: LeadStatus.SITE_VISIT_SCHEDULED,
          priority: LeadPriority.HIGH,
          budgetMin: 28000000,
          budgetMax: 34000000,
          preferredLocationsText: 'Indiranagar, Koramangala',
          requirementsSummary: '3 BHK Ready-to-Move with 2 covered car parks',
          nextFollowUpAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
          notes: {
            create: {
              authorUserId: independentAgent.id,
              body: 'Buyer pre-approved for home loan; prefers natural light & quiet side street.',
              isPrivate: true,
            },
          },
          tasks: {
            create: {
              assignedUserId: independentAgent.id,
              title: 'Send floor plan & khata checklist before visit',
              dueAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
            },
          },
        },
      });

      await prisma.siteVisit.create({
        data: {
          propertyListingId: primaryListing.id,
          leadId: lead.id,
          requesterUserId: buyerUser.id,
          hostUserId: independentAgent.id,
          scheduledAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
          status: SiteVisitStatus.CONFIRMED,
          notes: 'Gate pass confirmed with society security.',
        },
      });

      await prisma.conversation.create({
        data: {
          leadId: lead.id,
          participantIds: [buyerUser.id, independentAgent.id],
          subject: `Enquiry: ${primaryListing.title}`,
          messages: {
            create: [
              {
                senderUserId: buyerUser.id,
                body: 'Hi Rohan, is Saturday 11:00 AM available for a site visit?',
              },
              {
                senderUserId: independentAgent.id,
                body: 'Yes Ananya, Saturday 11:00 AM is confirmed. I will share the exact building gate directions shortly.',
              },
            ],
          },
        },
      });
    }
  }

  // Managed Property demo for PM portal
  const villaListing = createdListings[2];
  if (villaListing) {
    const existingManaged = await prisma.managedProperty.findFirst({ where: { organisationId: crestPmOrg.id } });
    if (!existingManaged) {
      const mp = await prisma.managedProperty.create({
        data: {
          organisationId: crestPmOrg.id,
          propertyId: villaListing.propertyId,
          ownerUserId: ownerUser.id,
          ownerName: ownerUser.fullName,
          ownerEmail: ownerUser.email,
          occupancyState: 'OCCUPIED',
          managementFeePct: 8.0,
        },
      });

      const agreement = await prisma.rentalAgreement.create({
        data: {
          managedPropertyId: mp.id,
          tenantUserId: buyerUser.id,
          tenantName: 'Karan Malhotra (Corporate Lease)',
          tenantEmail: 'karan.tenant@example.local',
          tenantPhone: '+919911223344',
          startDate: new Date('2026-04-01'),
          endDate: new Date('2027-03-31'),
          monthlyRent: 225000,
          securityDeposit: 675000,
          status: 'ACTIVE',
          rentSchedules: {
            create: [
              { dueDate: new Date('2026-11-05'), amountDue: 225000, status: 'PAID' },
              { dueDate: new Date('2026-12-05'), amountDue: 225000, status: 'DUE' },
            ],
          },
        },
      });

      await prisma.rentPaymentRecord.create({
        data: {
          rentalAgreementId: agreement.id,
          paidAmount: 225000,
          paymentMethod: 'NEFT',
          referenceNumber: 'UTR2026110500981',
        },
      });

      const vendor = await prisma.vendor.create({
        data: {
          organisationId: crestPmOrg.id,
          name: 'Apex Climate & HVAC Services',
          tradeCategory: 'HVAC',
          phone: '+919810009988',
        },
      });

      await prisma.maintenanceRequest.create({
        data: {
          managedPropertyId: mp.id,
          title: 'Master bedroom VRV AC annual servicing',
          description: 'Routine filter clean and refrigerant pressure check.',
          priority: LeadPriority.MEDIUM,
          status: MaintenanceStatus.ASSIGNED,
          reportedByName: 'Karan Malhotra',
          workOrders: {
            create: {
              vendorId: vendor.id,
              estimatedCost: 4500,
              status: MaintenanceStatus.ASSIGNED,
              scheduledDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
            },
          },
        },
      });

      await prisma.ownerStatement.create({
        data: {
          managedPropertyId: mp.id,
          periodLabel: 'Nov 2026',
          grossRent: 225000,
          expenses: 4500,
          managementFee: 18000,
          netPayout: 202500,
        },
      });
    }
  }

  // 9. Subscription Plans & Active Subscriptions
  const plans = [
    {
      code: 'PLAN_FREE',
      name: 'Free Starter',
      tier: SubscriptionPlanTier.FREE,
      description: 'Post up to 2 owner/basic listings and receive direct enquiries.',
      monthlyPrice: 0,
      annualPrice: 0,
      maxActiveListings: 2,
      monthlyLeadCredits: 10,
      featuredCredits: 0,
      maxTeamMembers: 1,
      maxBranches: 1,
      maxProjects: 0,
      crmEnabled: false,
      analyticsEnabled: false,
    },
    {
      code: 'PLAN_PRO_AGENT',
      name: 'Professional Agent',
      tier: SubscriptionPlanTier.PROFESSIONAL,
      description: '25 active listings, full CRM pipeline, site-visit scheduler & featured credits.',
      monthlyPrice: 2999,
      annualPrice: 29990,
      trialDays: 14,
      maxActiveListings: 25,
      monthlyLeadCredits: 120,
      featuredCredits: 4,
      maxTeamMembers: 1,
      maxBranches: 1,
      maxProjects: 0,
      crmEnabled: true,
      analyticsEnabled: true,
    },
    {
      code: 'PLAN_AGENCY',
      name: 'Agency & Brokerage',
      tier: SubscriptionPlanTier.AGENCY,
      description: '150 shared listings, multi-branch teams, lead allocation & commission reports.',
      monthlyPrice: 9999,
      annualPrice: 99990,
      trialDays: 14,
      maxActiveListings: 150,
      monthlyLeadCredits: 600,
      featuredCredits: 15,
      maxTeamMembers: 25,
      maxBranches: 5,
      maxProjects: 0,
      crmEnabled: true,
      analyticsEnabled: true,
    },
    {
      code: 'PLAN_DEVELOPER',
      name: 'Builder & Developer',
      tier: SubscriptionPlanTier.DEVELOPER,
      description: 'Unlimited phases, buildings & unit matrix, sales rep CRM and channel partner portal.',
      monthlyPrice: 24999,
      annualPrice: 249990,
      maxActiveListings: 500,
      monthlyLeadCredits: 2000,
      featuredCredits: 30,
      maxTeamMembers: 50,
      maxBranches: 10,
      maxProjects: 15,
      crmEnabled: true,
      analyticsEnabled: true,
    },
    {
      code: 'PLAN_PM',
      name: 'Property Management Suite',
      tier: SubscriptionPlanTier.PROPERTY_MANAGER,
      description: 'Manage leases, rent schedules, maintenance work orders & owner statements.',
      monthlyPrice: 7999,
      annualPrice: 79990,
      maxActiveListings: 100,
      monthlyLeadCredits: 200,
      featuredCredits: 5,
      maxTeamMembers: 15,
      maxBranches: 3,
      maxProjects: 0,
      crmEnabled: true,
      analyticsEnabled: true,
    },
  ];

  const planMap = new Map<string, string>();
  for (const p of plans) {
    const rec = await prisma.subscriptionPlan.upsert({ where: { code: p.code }, update: p, create: p });
    planMap.set(p.code, rec.id);
  }

  const agencySubExists = await prisma.subscription.findFirst({ where: { organisationId: apexAgency.id } });
  if (!agencySubExists) {
    await prisma.subscription.create({
      data: {
        planId: planMap.get('PLAN_AGENCY')!,
        organisationId: apexAgency.id,
        interval: BillingInterval.ANNUAL,
        status: SubscriptionStatus.ACTIVE,
        currentPeriodEnd: new Date(Date.now() + 330 * 24 * 60 * 60 * 1000),
      },
    });
  }

  // 10. Home Services, CMS, Blogs, FAQs, Testimonials, Verification & Support
  const loanCat = await prisma.serviceCategory.upsert({
    where: { slug: 'home-loans' },
    update: {},
    create: {
      slug: 'home-loans',
      name: 'Home Loan Advisory',
      description: 'Compare mortgage offers from partner banks and housing finance companies.',
      disclaimer: 'AGENT ON DEAL connects you with independent lending partners and does not directly underwrite loans.',
    },
  });
  const legalCat = await prisma.serviceCategory.upsert({
    where: { slug: 'legal-title-review' },
    update: {},
    create: {
      slug: 'legal-title-review',
      name: 'Property Legal & Title Review',
      description: 'Independent advocates for sale deed, RERA & encumbrance checks.',
      disclaimer: 'Legal consultations are delivered solely by enrolled independent practitioners.',
    },
  });

  await prisma.serviceProvider.upsert({
    where: { slug: 'veritas-property-legal-advisors' },
    update: {},
    create: {
      categoryId: legalCat.id,
      cityId: bengaluru.id,
      businessName: 'Veritas Property Legal Advisors',
      slug: 'veritas-property-legal-advisors',
      description: '30-year title scrutiny, RERA due diligence, and sale agreement drafting.',
      contactEmail: 'desk@veritaslegal.local',
      contactPhone: '+918041234567',
      verificationStatus: VerificationStatus.VERIFIED,
      isApproved: true,
    },
  });
  await prisma.serviceProvider.upsert({
    where: { slug: 'finbridge-mortgage-desk' },
    update: {},
    create: {
      categoryId: loanCat.id,
      cityId: mumbai.id,
      businessName: 'FinBridge Mortgage Desk',
      slug: 'finbridge-mortgage-desk',
      description: 'Multi-bank home loan sanction assistance for salaried and NRI buyers.',
      contactEmail: 'loans@finbridge.local',
      contactPhone: '+912241234567',
      verificationStatus: VerificationStatus.VERIFIED,
      isApproved: true,
    },
  });

  await prisma.cmsSection.upsert({
    where: { sectionKey: 'home_hero' },
    update: {},
    create: {
      sectionKey: 'home_hero',
      title: 'Precision Real Estate Discovery & Deal Execution',
      subtitle: 'Buy, rent, launch projects, and manage portfolios on one verified ecosystem.',
      status: CmsPublishStatus.PUBLISHED,
      sortOrder: 1,
      payloadJson: {
        ctaPrimaryLabel: 'Explore Properties',
        ctaSecondaryLabel: 'List Property',
        highlightCities: ['Bengaluru', 'Mumbai', 'Gurugram', 'Hyderabad'],
      },
    },
  });

  await prisma.blogPost.upsert({
    where: { slug: 'rera-checklist-buying-under-construction-homes' },
    update: {},
    create: {
      slug: 'rera-checklist-buying-under-construction-homes',
      title: 'RERA Due Diligence Checklist Before Reserving an Under-Construction Unit',
      excerpt: 'How to verify project registration numbers, escrow compliance, carpet area definitions, and phase timelines.',
      body: 'Always cross-verify the state RERA registration ID on the official state portal, inspect sanctioned floor plans, and track phase-level completion dates before paying a booking token.',
      category: 'BUYER_GUIDE',
      status: CmsPublishStatus.PUBLISHED,
      publishedAt: new Date(),
    },
  });

  const faqCount = await prisma.faqItem.count();
  if (faqCount === 0) {
    await prisma.faqItem.createMany({
      data: [
        {
          category: 'Marketplace',
          question: 'How does AGENT ON DEAL verify property listings and professionals?',
          answer: 'Verification badges are issued only after our moderation team completes document & identity checks against ownership, RERA, or brokerage credentials.',
          sortOrder: 1,
        },
        {
          category: 'Pricing & Sponsored',
          question: 'Can I distinguish paid promotions from organic search results?',
          answer: 'Yes. Every promoted placement carries a clear Sponsored badge and never overrides your explicit price, bedroom, or location filters.',
          sortOrder: 2,
        },
        {
          category: 'Business Portal',
          question: 'Can one account belong to both an owner profile and an agency team?',
          answer: 'Yes. AGENT ON DEAL supports multiple roles and organisation memberships under one secure sign-in with workspace-scoped permissions.',
          sortOrder: 3,
        },
      ],
    });
  }

  const testimonialCount = await prisma.testimonial.count();
  if (testimonialCount === 0) {
    await prisma.testimonial.createMany({
      data: [
        {
          authorName: 'Sanjay & Kavita Nair',
          authorRole: 'Home Buyers',
          cityName: 'Bengaluru',
          quote: 'Comparing carpet areas, RERA IDs, and scheduling weekend visits directly with a verified consultant saved us weeks of guesswork.',
          rating: 5,
        },
        {
          authorName: 'Meera Kapoor',
          authorRole: 'Principal Broker, Apex Prime Realty',
          cityName: 'Mumbai',
          quote: 'Our 14-agent team manages branch inventory, lead routing, and commission pipelines from one clean workspace without spreadsheet leaks.',
          rating: 5,
        },
      ],
    });
  }

  const verCaseExists = await prisma.verificationCase.findFirst({ where: { organisationId: apexAgency.id } });
  if (!verCaseExists) {
    await prisma.verificationCase.create({
      data: {
        subjectType: 'AGENCY',
        organisationId: apexAgency.id,
        status: VerificationStatus.VERIFIED,
        reviewerUserId: adminUser.id,
        reviewNotes: 'RERA brokerage certificate and GSTIN validated.',
      },
    });
  }

  const ticketExists = await prisma.supportTicket.findFirst();
  if (!ticketExists) {
    await prisma.supportTicket.create({
      data: {
        ticketNumber: 'TKT-2026-001',
        creatorUserId: buyerUser.id,
        category: 'LISTING_QUERY',
        subject: 'Clarification on carpet area inclusion for AOD-BLR-1001',
        description: 'Requesting confirmation whether balcony square footage is separate from the quoted 1,740 sq.ft carpet area.',
        status: TicketStatus.OPEN,
        priority: LeadPriority.MEDIUM,
      },
    });
  }

  // 12. All Indian States / UTs, Cities, and Localities (bulk-seeded for fast remote DB runs)
  await prisma.state.createMany({
    data: INDIA_STATES_AND_CITIES.map((s) => ({
      countryId: india.id,
      code: s.code,
      name: s.name,
      slug: s.slug,
    })),
    skipDuplicates: true,
  });

  const allIndiaStates = await prisma.state.findMany({
    where: { countryId: india.id },
    select: { id: true, slug: true, name: true },
  });
  const stateBySlug = new Map(allIndiaStates.map((s) => [s.slug, s]));

  const cityCreateRows: Array<{
    stateId: string;
    name: string;
    slug: string;
    latitude: number;
    longitude: number;
    isPopular: boolean;
    guideSummary: string;
  }> = [];

  for (const stateSpec of INDIA_STATES_AND_CITIES) {
    const state = stateBySlug.get(stateSpec.slug);
    if (!state) continue;
    for (const citySpec of stateSpec.cities) {
      cityCreateRows.push({
        stateId: state.id,
        name: citySpec.name,
        slug: citySpec.slug,
        latitude: citySpec.lat,
        longitude: citySpec.lng,
        isPopular: Boolean(citySpec.isPopular),
        guideSummary: `Verified real estate investment and residential market in ${citySpec.name}, ${stateSpec.name}.`,
      });
    }
  }

  await prisma.city.createMany({
    data: cityCreateRows,
    skipDuplicates: true,
  });

  const allIndiaCities = await prisma.city.findMany({
    where: { state: { countryId: india.id } },
    select: { id: true, slug: true, stateId: true },
  });
  const cityBySlug = new Map(allIndiaCities.map((c) => [c.slug, c]));

  const localityCreateRows: Array<{
    cityId: string;
    name: string;
    slug: string;
    latitude: number;
    longitude: number;
    isPopular: boolean;
  }> = [];
  const firstLocalitySlugByCitySlug = new Map<string, { locSlug: string; locName: string }>();

  for (const stateSpec of INDIA_STATES_AND_CITIES) {
    for (const citySpec of stateSpec.cities) {
      const city = cityBySlug.get(citySpec.slug);
      if (!city) continue;
      for (const locName of citySpec.localities) {
        const locSlug = `${locName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${citySpec.slug}`;
        localityCreateRows.push({
          cityId: city.id,
          name: locName,
          slug: locSlug,
          latitude: citySpec.lat,
          longitude: citySpec.lng,
          isPopular: true,
        });
        if (!firstLocalitySlugByCitySlug.has(citySpec.slug)) {
          firstLocalitySlugByCitySlug.set(citySpec.slug, { locSlug, locName });
        }
      }
    }
  }

  await prisma.locality.createMany({
    data: localityCreateRows,
    skipDuplicates: true,
  });

  const allIndiaLocalities = await prisma.locality.findMany({
    where: { slug: { in: Array.from(firstLocalitySlugByCitySlug.values()).map((v) => v.locSlug) } },
    select: { id: true, slug: true, name: true },
  });
  const localityBySlug = new Map(allIndiaLocalities.map((l) => [l.slug, l]));

  const seededLocationsByCitySlug = new Map<
    string,
    { stateId: string; cityId: string; localityId: string; localityName: string }
  >();
  for (const [citySlug, first] of firstLocalitySlugByCitySlug.entries()) {
    const city = cityBySlug.get(citySlug);
    const loc = localityBySlug.get(first.locSlug);
    if (city && loc) {
      seededLocationsByCitySlug.set(citySlug, {
        stateId: city.stateId,
        cityId: city.id,
        localityId: loc.id,
        localityName: loc.name,
      });
    }
  }

  // 13. Demo Clean Core Sell Inventory for agent@agentondeal.local across multiple cities
  const demoCoreInventories: Array<{
    slug: string;
    citySlug: string;
    title: string;
    summary: string;
    category: PropertyCategory;
    propertyType: PropertyTypeCode;
    purpose: ListingPurpose;
    askingPrice: number;
    bedrooms?: number;
    bathrooms?: number;
    builtUpAreaSqFt?: number;
    carpetAreaSqFt?: number;
    facing?: FacingDirection;
    furnishing?: FurnishingStatus;
    possessionTimeline: string;
    commissionExpectationPct: number;
    connectivityHighlights: string[];
    exactAddressLine: string;
    unitNumberOrPlotCode: string;
    postalCode: string;
    lat: number;
    lng: number;
    sellerReferenceLabel: string;
  }> = [
    {
      slug: 'demo-inv-blr-indiranagar-3bhk',
      citySlug: 'bengaluru',
      title: 'Corner 3 BHK Sky Residence in Indiranagar',
      summary: 'Vastu-compliant corner apartment with dual balconies, private lift lobby, and 2 covered EV-ready bays.',
      category: PropertyCategory.RESIDENTIAL,
      propertyType: PropertyTypeCode.APARTMENT,
      purpose: ListingPurpose.RESALE,
      askingPrice: 28500000,
      bedrooms: 3,
      bathrooms: 3,
      builtUpAreaSqFt: 2180,
      carpetAreaSqFt: 1690,
      facing: FacingDirection.EAST,
      furnishing: FurnishingStatus.SEMI_FURNISHED,
      possessionTimeline: 'Ready to Move',
      commissionExpectationPct: 2.0,
      connectivityHighlights: ['100 Feet Road (400m)', 'Indiranagar Metro (650m)', 'CBD (15 min)'],
      exactAddressLine: 'Tower A, Flat 904, Embassy Crest Residences, 12th Main Indiranagar',
      unitNumberOrPlotCode: 'A-904',
      postalCode: '560038',
      lat: 12.9784,
      lng: 77.6408,
      sellerReferenceLabel: 'Mandate #BLR-IND-101',
    },
    {
      slug: 'demo-inv-mum-bandra-sea-view',
      citySlug: 'mumbai',
      title: 'Sea-Facing 4 BHK Penthouse Suite in Bandra West',
      summary: 'High-floor luxury residence with wrap-around deck, staff quarters, and concierge-managed tower access.',
      category: PropertyCategory.RESIDENTIAL,
      propertyType: PropertyTypeCode.FLAT,
      purpose: ListingPurpose.BUY,
      askingPrice: 92000000,
      bedrooms: 4,
      bathrooms: 4,
      builtUpAreaSqFt: 3250,
      carpetAreaSqFt: 2540,
      facing: FacingDirection.WEST,
      furnishing: FurnishingStatus.FULLY_FURNISHED,
      possessionTimeline: 'Immediate',
      commissionExpectationPct: 1.5,
      connectivityHighlights: ['Carter Road Promenade (300m)', 'BKC (12 min)', 'Sea Link (8 min)'],
      exactAddressLine: '18th Floor, Sea Breeze Heights, Pali Hill, Bandra West',
      unitNumberOrPlotCode: 'PH-1801',
      postalCode: '400050',
      lat: 19.0607,
      lng: 72.8295,
      sellerReferenceLabel: 'Mandate #MUM-BND-202',
    },
    {
      slug: 'demo-inv-ggn-golf-course-villa',
      citySlug: 'gurugram',
      title: '4 BHK Luxury Builder Floor on Golf Course Road',
      summary: 'Newly completed boutique floor with Italian marble flooring, home automation, and stilt parking for 3 cars.',
      category: PropertyCategory.RESIDENTIAL,
      propertyType: PropertyTypeCode.INDEPENDENT_HOUSE,
      purpose: ListingPurpose.BUY,
      askingPrice: 54000000,
      bedrooms: 4,
      bathrooms: 4,
      builtUpAreaSqFt: 3600,
      carpetAreaSqFt: 2850,
      facing: FacingDirection.NORTH_EAST,
      furnishing: FurnishingStatus.SEMI_FURNISHED,
      possessionTimeline: 'Ready to Move',
      commissionExpectationPct: 2.0,
      connectivityHighlights: ['Rapid Metro Sector 54 (500m)', 'CyberHub (12 min)', 'IGI Airport (25 min)'],
      exactAddressLine: 'Plot 42, DLF Phase 5 Enclave, Golf Course Road, Gurugram',
      unitNumberOrPlotCode: 'FL-42-2',
      postalCode: '122002',
      lat: 28.4368,
      lng: 77.0992,
      sellerReferenceLabel: 'Mandate #GGN-GCR-303',
    },
    {
      slug: 'demo-inv-hyd-jubilee-hills-villa',
      citySlug: 'hyderabad',
      title: 'Gated Community Triplex Villa in Jubilee Hills',
      summary: 'Private landscaped lawn, double-height living area, and home office suite in a low-density gated enclave.',
      category: PropertyCategory.RESIDENTIAL,
      propertyType: PropertyTypeCode.VILLA,
      purpose: ListingPurpose.RESALE,
      askingPrice: 68000000,
      bedrooms: 4,
      bathrooms: 5,
      builtUpAreaSqFt: 4400,
      carpetAreaSqFt: 3650,
      facing: FacingDirection.NORTH,
      furnishing: FurnishingStatus.FULLY_FURNISHED,
      possessionTimeline: 'Q2 2026',
      commissionExpectationPct: 2.0,
      connectivityHighlights: ['Road No. 45 (5 min)', 'HITEC City (14 min)', 'KBR Park (6 min)'],
      exactAddressLine: 'Villa 14, Crestwood Meadows, Road No. 36, Jubilee Hills',
      unitNumberOrPlotCode: 'V-14',
      postalCode: '500033',
      lat: 17.4319,
      lng: 78.4071,
      sellerReferenceLabel: 'Mandate #HYD-JBH-404',
    },
    {
      slug: 'demo-inv-maa-omr-commercial-floor',
      citySlug: 'chennai',
      title: 'Grade-A Plug & Play IT Office Floor on OMR',
      summary: 'Warm-shell + fitted 120-seat commercial floor with 100% DG backup and LEED Gold certification.',
      category: PropertyCategory.COMMERCIAL,
      propertyType: PropertyTypeCode.OFFICE_SPACE,
      purpose: ListingPurpose.LEASE,
      askingPrice: 780000,
      builtUpAreaSqFt: 8500,
      carpetAreaSqFt: 6800,
      facing: FacingDirection.EAST,
      furnishing: FurnishingStatus.FULLY_FURNISHED,
      possessionTimeline: 'Immediate Lease',
      commissionExpectationPct: 1.0,
      connectivityHighlights: ['Tidel Park (1.2 km)', 'OMR IT Expressway', 'MRTS Thiruvanmiyur (8 min)'],
      exactAddressLine: '6th Floor, Bayview Tech Park, Rajiv Gandhi Salai (OMR), Taramani',
      unitNumberOrPlotCode: 'OFF-601',
      postalCode: '600113',
      lat: 12.9896,
      lng: 80.2485,
      sellerReferenceLabel: 'Mandate #MAA-OMR-505',
    },
    {
      slug: 'demo-inv-pnq-baner-3bhk',
      citySlug: 'pune',
      title: '3 BHK Park-Facing Apartment in Baner',
      summary: 'Bright corner residence overlooking green belt with clubhouse access and proximity to Balewadi High Street.',
      category: PropertyCategory.RESIDENTIAL,
      propertyType: PropertyTypeCode.APARTMENT,
      purpose: ListingPurpose.RESALE,
      askingPrice: 17500000,
      bedrooms: 3,
      bathrooms: 3,
      builtUpAreaSqFt: 1720,
      carpetAreaSqFt: 1340,
      facing: FacingDirection.EAST,
      furnishing: FurnishingStatus.UNFURNISHED,
      possessionTimeline: 'Ready to Move',
      commissionExpectationPct: 2.0,
      connectivityHighlights: ['Balewadi High Street (4 min)', 'Mumbai-Pune Expressway (10 min)', 'Hinjewadi Phase 1 (15 min)'],
      exactAddressLine: 'Wing C, Flat 702, Emerald Park Greens, Pancard Club Road, Baner',
      unitNumberOrPlotCode: 'C-702',
      postalCode: '411045',
      lat: 18.559,
      lng: 73.7868,
      sellerReferenceLabel: 'Mandate #PNQ-BNR-606',
    },
  ];

  for (const inv of demoCoreInventories) {
    const loc = seededLocationsByCitySlug.get(inv.citySlug);
    if (!loc) continue;
    await prisma.propertyInventory.upsert({
      where: { slug: inv.slug },
      update: {
        status: CoreInventoryStatus.OPEN_FOR_MATCHING,
        isAvailableForMatching: true,
      },
      create: {
        agentUserId: independentAgent.id,
        title: inv.title,
        slug: inv.slug,
        summary: inv.summary,
        category: inv.category,
        propertyType: inv.propertyType,
        purpose: inv.purpose,
        status: CoreInventoryStatus.OPEN_FOR_MATCHING,
        stateId: loc.stateId,
        cityId: loc.cityId,
        localityId: loc.localityId,
        approxAreaLabel: loc.localityName,
        askingPrice: inv.askingPrice,
        bedrooms: inv.bedrooms,
        bathrooms: inv.bathrooms,
        builtUpAreaSqFt: inv.builtUpAreaSqFt,
        carpetAreaSqFt: inv.carpetAreaSqFt,
        facing: inv.facing,
        furnishing: inv.furnishing,
        possessionTimeline: inv.possessionTimeline,
        commissionExpectationPct: inv.commissionExpectationPct,
        connectivityHighlights: inv.connectivityHighlights,
        isAvailableForMatching: true,
        confidentialDetail: {
          create: {
            exactAddressLine: inv.exactAddressLine,
            unitNumberOrPlotCode: inv.unitNumberOrPlotCode,
            postalCode: inv.postalCode,
            latitude: inv.lat,
            longitude: inv.lng,
            sellerReferenceLabel: inv.sellerReferenceLabel,
            sellerClientName: 'Confidential Mandate Owner',
            sellerClientPhone: '+919900099999',
            ownerAuthorizationNote: 'Exclusive signed mandate verified by Agent On Deal',
          },
        },
      },
    });
  }

  // 14. Ensure Clean Core AgentProfiles + Matching Partner Agent Accounts & Buyer Requirements
  await prisma.agentProfile.upsert({
    where: { userId: independentAgent.id },
    update: {
      approvalStatus: CoreAgentApprovalStatus.APPROVED,
      verificationStatus: VerificationStatus.VERIFIED,
      isNetworkDirectoryVisible: true,
      primaryCityId: bengaluru.id,
    },
    create: {
      userId: independentAgent.id,
      displayName: independentAgent.fullName,
      bio: 'RERA-registered luxury residential consultant advising buyers & sellers across India.',
      primaryCityId: bengaluru.id,
      reraRegistrationNumber: 'PRM/KA/RERA/1251/446/AG/210301/002411',
      reraStateCode: 'KA',
      experienceYears: 9,
      specialisations: ['Luxury Apartments', 'Indiranagar & Whitefield', 'NRI Advisory'],
      languages: ['English', 'Hindi', 'Kannada'],
      verificationStatus: VerificationStatus.VERIFIED,
      approvalStatus: CoreAgentApprovalStatus.APPROVED,
      isNetworkDirectoryVisible: true,
      rankingScore: 92,
    },
  });

  const partnerMumbai = await ensureUser({
    email: 'partner.mumbai@agentondeal.local',
    fullName: 'Ananya Deshmukh',
    slug: 'ananya-deshmukh-partner',
    phone: '+919900000101',
    roles: [SystemRole.INDEPENDENT_AGENT],
    cityId: mumbai.id,
    verified: true,
    experienceYears: 8,
    specialisations: ['Bandra West Luxury', 'Pune Residential', 'HNI Mandates'],
    bio: 'RERA-verified buyer advisory specialist covering Mumbai Western Suburbs & Pune.',
  });

  const partnerNcr = await ensureUser({
    email: 'partner.ncr@agentondeal.local',
    fullName: 'Kabir Malhotra',
    slug: 'kabir-malhotra-partner',
    phone: '+919900000102',
    roles: [SystemRole.INDEPENDENT_AGENT],
    cityId: gurugram.id,
    verified: true,
    experienceYears: 11,
    specialisations: ['Golf Course Road', 'Luxury Builder Floors', 'Corporate Relocation'],
    bio: 'NCR real estate advisor representing pre-approved HNI buyer families in Gurugram.',
  });

  const partnerSouth = await ensureUser({
    email: 'partner.south@agentondeal.local',
    fullName: 'Divya Nair',
    slug: 'divya-nair-partner',
    phone: '+919900000103',
    roles: [SystemRole.INDEPENDENT_AGENT],
    cityId: hyderabad.id,
    verified: true,
    experienceYears: 7,
    specialisations: ['Bengaluru & Hyderabad Villas', 'Chennai OMR Commercial', 'IT Leases'],
    bio: 'South India multi-city buyer & corporate leasing advisor.',
  });

  const partnerSpecs = [
    {
      user: partnerMumbai,
      cityId: mumbai.id,
      stateCode: 'MH',
      rera: 'A51800024910',
      exp: 8,
      specs: ['Bandra West Luxury', 'Pune Residential', 'HNI Mandates'],
    },
    {
      user: partnerNcr,
      cityId: gurugram.id,
      stateCode: 'HR',
      rera: 'RC/HARERA/GGM/1890/1485/2022/21',
      exp: 11,
      specs: ['Golf Course Road', 'Luxury Builder Floors'],
    },
    {
      user: partnerSouth,
      cityId: hyderabad.id,
      stateCode: 'TG',
      rera: 'A02200003812',
      exp: 7,
      specs: ['Bengaluru & Hyderabad Villas', 'Chennai OMR Commercial'],
    },
  ];

  const partnerProfileByUserId = new Map<string, string>();
  for (const p of partnerSpecs) {
    const profile = await prisma.agentProfile.upsert({
      where: { userId: p.user.id },
      update: {
        approvalStatus: CoreAgentApprovalStatus.APPROVED,
        verificationStatus: VerificationStatus.VERIFIED,
        isNetworkDirectoryVisible: true,
        primaryCityId: p.cityId,
      },
      create: {
        userId: p.user.id,
        displayName: p.user.fullName,
        bio: `Verified RERA partner advisor (${p.stateCode}).`,
        primaryCityId: p.cityId,
        reraRegistrationNumber: p.rera,
        reraStateCode: p.stateCode,
        experienceYears: p.exp,
        specialisations: p.specs,
        languages: ['English', 'Hindi'],
        verificationStatus: VerificationStatus.VERIFIED,
        approvalStatus: CoreAgentApprovalStatus.APPROVED,
        isNetworkDirectoryVisible: true,
        rankingScore: 88,
      },
    });
    partnerProfileByUserId.set(p.user.id, profile.id);
  }

  const demoMatchingRequirements: Array<{
    agentUserId: string;
    citySlug: string;
    title: string;
    summary: string;
    category: PropertyCategory;
    propertyType: PropertyTypeCode;
    purpose: ListingPurpose;
    budgetMin: number;
    budgetMax: number;
    minBedrooms?: number;
    minAreaSqFt?: number;
    maxAreaSqFt?: number;
    buyerName: string;
  }> = [
    {
      agentUserId: partnerMumbai.id,
      citySlug: 'mumbai',
      title: 'HNI Buyer Seeking 4 BHK Sea-Facing Flat in Bandra West',
      summary: 'Pre-approved cash buyer looking for high-floor 4 BHK residence near Pali Hill / Carter Road.',
      category: PropertyCategory.RESIDENTIAL,
      propertyType: PropertyTypeCode.FLAT,
      purpose: ListingPurpose.BUY,
      budgetMin: 80000000,
      budgetMax: 105000000,
      minBedrooms: 4,
      minAreaSqFt: 2800,
      maxAreaSqFt: 3800,
      buyerName: 'Siddharth Parekh',
    },
    {
      agentUserId: partnerMumbai.id,
      citySlug: 'pune',
      title: 'Family Buyer Looking for 3 BHK Apartment in Baner',
      summary: 'IT executive family seeking ready-to-move 3 BHK apartment overlooking green belt in Baner.',
      category: PropertyCategory.RESIDENTIAL,
      propertyType: PropertyTypeCode.APARTMENT,
      purpose: ListingPurpose.RESALE,
      budgetMin: 15000000,
      budgetMax: 20000000,
      minBedrooms: 3,
      minAreaSqFt: 1500,
      maxAreaSqFt: 2100,
      buyerName: 'Nikhil Joshi',
    },
    {
      agentUserId: partnerNcr.id,
      citySlug: 'gurugram',
      title: 'Corporate CXO Seeking 4 BHK Luxury Floor on Golf Course Road',
      summary: 'Ready-to-move 4 BHK luxury floor in DLF Phase 5 with 3-car stilt parking.',
      category: PropertyCategory.RESIDENTIAL,
      propertyType: PropertyTypeCode.INDEPENDENT_HOUSE,
      purpose: ListingPurpose.BUY,
      budgetMin: 48000000,
      budgetMax: 62000000,
      minBedrooms: 4,
      minAreaSqFt: 3200,
      maxAreaSqFt: 4200,
      buyerName: 'Rajeev Khanna',
    },
    {
      agentUserId: partnerSouth.id,
      citySlug: 'bengaluru',
      title: 'NRI Buyer Seeking 3 BHK East-Facing Apartment in Indiranagar',
      summary: 'Vastu-compliant 3 BHK corner apartment near 100 Feet Road / Metro.',
      category: PropertyCategory.RESIDENTIAL,
      propertyType: PropertyTypeCode.APARTMENT,
      purpose: ListingPurpose.RESALE,
      budgetMin: 24000000,
      budgetMax: 32000000,
      minBedrooms: 3,
      minAreaSqFt: 1900,
      maxAreaSqFt: 2500,
      buyerName: 'Arvind Menon',
    },
    {
      agentUserId: partnerSouth.id,
      citySlug: 'hyderabad',
      title: 'Founder Family Seeking Gated Triplex Villa in Jubilee Hills',
      summary: '4 BHK landscaped villa in a low-density gated community near Road No. 36 / 45.',
      category: PropertyCategory.RESIDENTIAL,
      propertyType: PropertyTypeCode.VILLA,
      purpose: ListingPurpose.RESALE,
      budgetMin: 60000000,
      budgetMax: 75000000,
      minBedrooms: 4,
      minAreaSqFt: 3800,
      maxAreaSqFt: 5000,
      buyerName: 'Prashanth Reddy',
    },
    {
      agentUserId: partnerSouth.id,
      citySlug: 'chennai',
      title: 'SaaS Company Seeking Fitted IT Office Floor on OMR',
      summary: '100+ seat plug-and-play commercial floor with DG backup near Tidel Park / Taramani.',
      category: PropertyCategory.COMMERCIAL,
      propertyType: PropertyTypeCode.OFFICE_SPACE,
      purpose: ListingPurpose.LEASE,
      budgetMin: 650000,
      budgetMax: 900000,
      minAreaSqFt: 7000,
      maxAreaSqFt: 10000,
      buyerName: 'Karthik Subramanian (VP Ops)',
    },
    {
      agentUserId: partnerNcr.id,
      citySlug: 'mumbai',
      title: 'Relocating Executive Seeking 4 BHK Sea-View Residence in Bandra West',
      summary: 'High-floor 4 BHK residence near Carter Road / Pali Hill with 2+ covered parking.',
      category: PropertyCategory.RESIDENTIAL,
      propertyType: PropertyTypeCode.FLAT,
      purpose: ListingPurpose.BUY,
      budgetMin: 80000000,
      budgetMax: 105000000,
      minBedrooms: 4,
      minAreaSqFt: 2600,
      maxAreaSqFt: 3800,
      buyerName: 'Siddharth Kapoor',
    },
  ];

  let mumbaiReqId: string | null = null;
  let gurugramReqId: string | null = null;
  for (const reqSpec of demoMatchingRequirements) {
    const loc = seededLocationsByCitySlug.get(reqSpec.citySlug);
    if (!loc) continue;
    const existingReq = await prisma.coreRequirement.findFirst({
      where: {
        agentUserId: reqSpec.agentUserId,
        title: reqSpec.title,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (existingReq) {
      if (reqSpec.citySlug === 'mumbai' && !mumbaiReqId) mumbaiReqId = existingReq.id;
      if (reqSpec.citySlug === 'gurugram' && !gurugramReqId) gurugramReqId = existingReq.id;
      continue;
    }

    const createdReq = await prisma.coreRequirement.create({
      data: {
        agentUserId: reqSpec.agentUserId,
        agentProfileId: partnerProfileByUserId.get(reqSpec.agentUserId) ?? null,
        title: reqSpec.title,
        summary: reqSpec.summary,
        category: reqSpec.category,
        propertyType: reqSpec.propertyType,
        purpose: reqSpec.purpose,
        status: CoreRequirementStatus.OPEN_FOR_MATCHING,
        cityId: loc.cityId,
        budgetMin: reqSpec.budgetMin,
        budgetMax: reqSpec.budgetMax,
        minBedrooms: reqSpec.minBedrooms,
        minAreaSqFt: reqSpec.minAreaSqFt,
        maxAreaSqFt: reqSpec.maxAreaSqFt,
        urgencyLabel: 'Closing within 30–45 days',
        preferredLocalities: {
          create: [{ localityId: loc.localityId }],
        },
        confidentialDetail: {
          create: {
            buyerClientName: reqSpec.buyerName,
            buyerClientPhone: '+919900088888',
            buyerFundingNote: 'Pre-approved / verified funds ready for inspection',
          },
        },
      },
      select: { id: true },
    });

    if (reqSpec.citySlug === 'mumbai' && !mumbaiReqId) {
      mumbaiReqId = createdReq.id;
    }
    if (reqSpec.citySlug === 'gurugram' && !gurugramReqId) {
      gurugramReqId = createdReq.id;
    }
  }

  // Create active System Auto-Matches with Collaborations & Messages for agent@agentondeal.local
  const seedAutoMatchPairs = [
    {
      invSlug: 'demo-inv-mum-bandra-sea-view',
      reqId: mumbaiReqId,
      reqAgentId: partnerMumbai.id,
      score: 94,
      reasons: [
        'Exact city & Bandra West locality match',
        'Budget band overlaps asking price (₹9.2 Cr)',
        '4 BHK configuration & BUY purpose aligned',
      ],
      partnerInterested: true,
      introMessage:
        '[System Auto-Match · 94% Compatibility] Our internal matching engine paired a Seller Mandate (Bandra West, Mumbai, FLAT) with a Buyer Requirement (FLAT). Please discuss deal fit directly here.',
      partnerInterestedMessage:
        '[Interest Confirmed] Ananya Deshmukh marked Interested in this deal! Confirm Interested within 2 business days, otherwise the system will automatically move both agents to the next match.',
    },
    {
      invSlug: 'demo-inv-ggn-golf-course-villa',
      reqId: gurugramReqId,
      reqAgentId: partnerNcr.id,
      score: 91,
      reasons: [
        'Exact city & Golf Course Road locality match',
        'Budget band overlaps asking price (₹5.4 Cr)',
        '4 BHK configuration & BUY purpose aligned',
      ],
      partnerInterested: false,
      introMessage:
        '[System Auto-Match · 91% Compatibility] Our internal matching engine paired a Seller Mandate (Golf Course Road, Gurugram, INDEPENDENT_HOUSE) with a Buyer Requirement (INDEPENDENT_HOUSE). Please discuss deal fit directly here.',
      partnerInterestedMessage: null,
    },
  ];

  for (const pair of seedAutoMatchPairs) {
    if (!pair.reqId) continue;
    const inv = await prisma.propertyInventory.findUnique({
      where: { slug: pair.invSlug },
      select: { id: true },
    });
    if (!inv) continue;

    let match = await prisma.coreMatch.findFirst({
      where: { inventoryId: inv.id, requirementId: pair.reqId },
    });

    const twoBusinessDaysLater = new Date(Date.now() + 48 * 60 * 60 * 1000);
    if (!match) {
      match = await prisma.coreMatch.create({
        data: {
          inventoryId: inv.id,
          requirementId: pair.reqId,
          inventoryAgentUserId: independentAgent.id,
          requirementAgentUserId: pair.reqAgentId,
          matchScore: pair.score,
          matchReasonsJson: pair.reasons,
          status: CoreMatchStatus.STAGE2_ACCEPTED,
          currentDisclosureStage: DisclosureStage.STAGE_2_MATCHED,
          requestedByUserId: pair.reqAgentId,
          requestedAt: new Date(),
          acceptedAt: new Date(),
          expiresAt: twoBusinessDaysLater,
        },
      });
    } else if (match.status === CoreMatchStatus.REQUESTED) {
      match = await prisma.coreMatch.update({
        where: { id: match.id },
        data: {
          status: CoreMatchStatus.STAGE2_ACCEPTED,
          currentDisclosureStage: DisclosureStage.STAGE_2_MATCHED,
          acceptedAt: new Date(),
          expiresAt: twoBusinessDaysLater,
        },
      });
    }

    const interestPayload = pair.partnerInterested
      ? JSON.stringify({
          invInterestedAt: null,
          reqInterestedAt: new Date().toISOString(),
          interestExpiresAt: twoBusinessDaysLater.toISOString(),
          dealConfirmedAt: null,
        })
      : 'AGENT_COMMUNICATION_ONLY';

    let collab = await prisma.coreCollaboration.findUnique({
      where: { matchId: match.id },
    });
    if (!collab) {
      collab = await prisma.coreCollaboration.create({
        data: {
          matchId: match.id,
          inventoryAgentUserId: independentAgent.id,
          requirementAgentUserId: pair.reqAgentId,
          status: CoreCollaborationStatus.ACTIVE,
          currentDisclosureStage: DisclosureStage.STAGE_2_MATCHED,
          stage3LockedReason: interestPayload,
        },
      });
    } else if (pair.partnerInterested && collab.stage3LockedReason === 'LOCKED_PENDING_APPROVED_CONFIRMATION_POLICY') {
      collab = await prisma.coreCollaboration.update({
        where: { id: collab.id },
        data: { stage3LockedReason: interestPayload },
      });
    }

    let conv = await prisma.coreConversation.findFirst({
      where: { collaborationId: collab.id },
    });
    if (!conv) {
      conv = await prisma.coreConversation.create({
        data: {
          collaborationId: collab.id,
          participantOneUserId: independentAgent.id,
          participantTwoUserId: pair.reqAgentId,
          lastMessageAt: new Date(),
        },
      });
      await prisma.coreMessage.create({
        data: {
          conversationId: conv.id,
          senderUserId: pair.reqAgentId,
          body: pair.introMessage,
        },
      });
      if (pair.partnerInterestedMessage) {
        await prisma.coreMessage.create({
          data: {
            conversationId: conv.id,
            senderUserId: pair.reqAgentId,
            body: pair.partnerInterestedMessage,
          },
        });
      }
    }
  }

  console.log('Seed completed successfully.');
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
