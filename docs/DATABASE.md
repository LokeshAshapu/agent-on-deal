# AGENT ON DEAL — Database Architecture

- **Engine**: PostgreSQL 16+ with `postgis` and `pg_trgm` extensions managed via Prisma ORM (`apps/api/prisma/schema.prisma`).
- **Spatial Indexing**: `properties."geoPoint"` (`geometry(Point, 4326)`) automatically kept in sync by `trg_properties_sync_geopoint` trigger and indexed with a spatial `GIST` index (`apps/api/prisma/postgis-indexes.sql`).
- **Domain Tables**:
  - **Identity**: `users`, `user_profiles`, `credentials`, `sessions`, `roles`, `permissions`, `role_permissions`, `user_roles`, `organisations`, `organisation_members`, `branches`, `teams`, `team_members`
  - **Locations**: `countries`, `states`, `cities`, `localities`, `neighbourhoods`, `postal_codes`, `location_aliases`, `jurisdiction_stamp_duty_rules`
  - **Marketplace**: `property_types`, `amenities`, `properties`, `property_features`, `property_amenities`, `property_ownership_records`, `property_listings`, `property_media`, `property_documents`, `property_status_history`
  - **Developments**: `developers`, `projects`, `project_phases`, `buildings`, `floors`, `unit_types`, `floor_plans`, `units`, `unit_status_history`, `reservation_records`, `project_media`, `channel_partners`, `channel_partner_referrals`
  - **Discovery**: `favourites`, `saved_searches`, `comparisons`, `recently_viewed`
  - **CRM**: `enquiries`, `leads`, `lead_assignments`, `lead_notes`, `lead_tasks`, `follow_ups`, `site_visits`, `conversations`, `messages`, `communication_events`
  - **Property Management**: `managed_properties`, `rental_agreements`, `rent_schedules`, `rent_payment_records`, `vendors`, `maintenance_requests`, `work_orders`, `property_inspections`, `owner_statements`
  - **Commercial**: `subscription_plans`, `subscriptions`, `entitlements`, `listing_credits`, `promotion_credits`, `coupons`, `invoices`, `payments`, `refunds`, `campaigns`, `advertisements`
  - **Trust & CMS**: `verification_cases`, `verification_documents`, `moderation_records`, `reports`, `reviews`, `support_tickets`, `disputes`, `audit_logs`, `notifications`, `notification_preferences`, `cms_pages`, `cms_sections`, `blog_posts`, `faq_items`, `testimonials`, `seo_metadata`, `integration_settings`, `analytics_events`
