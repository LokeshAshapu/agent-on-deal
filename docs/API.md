# AGENT ON DEAL — REST & WebSocket API Reference

Base URL: `/api/v1` • Interactive Swagger/OpenAPI available at `/api/docs`.

## Response Envelopes
- Success: `{ "success": true, "data": ..., "meta": { "page", "limit", "total", "totalPages" }, "timestamp": "..." }`
- Error: `{ "success": false, "error": { "code": "...", "message": "...", "details": ... }, "timestamp": "..." }`

## Core Route Groups
- `/auth`: `POST /register`, `POST /login`, `POST /refresh`, `POST /logout`, `POST /verify-email`, `POST /forgot-password`, `POST /reset-password`, `POST /otp/request`, `POST /otp/verify`, `GET /google`, `GET /me`, `GET /sessions`, `DELETE /sessions/:id`
- `/users`: `GET /me/dashboard`, `PATCH /me/profile`, `PATCH /me/preferences`
- `/organisations`: `GET /mine`, `POST /`, `GET /current`, `POST /current/branches`, `POST /current/teams`, `POST /current/members`, `PATCH /current/members/:memberId`
- `/locations`: `GET /hierarchy`, `GET /autocomplete`, `GET /popular`, `GET /guides/:slug`
- `/properties`: `GET /featured`, `GET /my-inventory`, `GET /:slug`, `POST /`, `PATCH /:id`, `POST /:id/submit`, `POST /:id/pause`, `POST /:id/renew`, `POST /:id/media/presign`, `POST /:id/media`, `DELETE /:id`
- `/search`: `GET /properties`
- `/favourites`: `GET /`, `POST /:listingId/toggle`, `GET/POST /saved-searches`, `GET /recently-viewed`, `GET/PUT /comparisons`
- `/projects` & `/units`: `GET /projects`, `GET /projects/:slug`, `GET /projects/manage/mine`, `POST /projects`, `POST /projects/:projectId/phases`, `POST /projects/phases/:phaseId/buildings`, `POST /projects/:projectId/buildings/:buildingId/units`, `POST /units/reserve`, `PATCH /units/:unitId/status`, `GET/POST /projects/channel-partners`
- `/enquiries`, `/leads`, `/crm`, `/site-visits`, `/messages`, `/notifications`
- `/agents`, `/agencies`, `/developers`, `/property-management`, `/home-services`
- `/subscriptions`, `/payments`, `/promotions`, `/advertising`
- `/verification`, `/reports`, `/support`, `/cms`, `/admin`, `/integrations`, `GET /health`
- **WebSocket**: Namespace `/realtime` (`token` handshake auth; events `lead.created`, `lead.assigned`, `message.created`)
