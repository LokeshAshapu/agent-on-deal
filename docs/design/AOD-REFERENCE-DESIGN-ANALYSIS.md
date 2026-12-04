# AOD — Reference UI Design System Analysis (Read-Only Inspection)

**Source Inspected:** `C:\Users\ASUS\Downloads\aod` (`React 19.3.1` + `Vite 8.3.6` + `@tailwindcss/vite 4.3.5` + `lucide-react 1.81.0`)  
**Visual Artifacts Reviewed:** `src/index.css`, `src/App.css`, `index.html`, `src/components/BrandLogo.jsx`, `src/components/Layout.jsx`, `src/components/WorkspaceChooserModal.jsx`, `src/pages/LandingPage.jsx`, `src/pages/SignIn.jsx`, `src/pages/workspace/*`, `src/pages/admin/*`, `src/pages/customer/*`, and `ui_AOD/*.png` (`AGENT ON DEAL.png`, `17 — Sign in.png`, `18 — Create account.png`, `27 — Agent overview.png`, `41 — Operations overview.png`).

---

## 1. Framework, Assets & Global CSS Architecture
- **Stack:** Single-page Vite React app (`src/main.jsx` -> `src/App.jsx`) using Tailwind CSS v4 (`@import "tailwindcss";`) loaded in `src/index.css`.
- **Visual Assets (`src/assets/figma/*` & `aod-logo.png`):** High-resolution architectural photography (`hero-villa.png`, `courtyard-residence.png`, `palm-grove-villas.png`, `skyview-apartment.png`, `neighbourhood-1..3.png`) and raster brand mark (`aod-logo.png`) wrapped in a rounded white pill (`bg-white px-2.5 py-1.5 rounded-lg`) when mounted inside `#111111` dark sidebars/footers.
- **Root Surface Defaults (`src/index.css`, `index.html`):**
  - `color-scheme: light`, `#ffffff` page background on marketing/auth surfaces (`body.bg-white text-[#141414] antialiased`), `#FAFAFA` warm neutral main canvas inside portals (`AgentWorkspace.jsx`, `AdminConsole.jsx`).
  - Smooth pointer feedback (`button { cursor: pointer; }`) and crisp font smoothing (`-webkit-font-smoothing: antialiased`).

---

## 2. Typography & Visual Hierarchy
- **Font Family:** `'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif` (weights `400`, `500`, `600`, `700`, `800`).
- **Editorial Type Scale:**
  - **Public Hero Headline (`LandingPage.jsx`):** `text-4xl sm:text-[60px] lg:text-[68px] font-medium tracking-[-2.6px] leading-[1.08]` — oversized tight-tracked weight-500 modern editorial display instead of blocky heavy bold.
  - **Portal Page Titles (`AgentOverview`, `OperationsOverview`, `SharedInventory`, `SignIn`):** `text-3xl font-bold tracking-tight` (`30px`, `-0.025em`) paired with subtle `text-xs text-neutral-500 mt-1` helper subtitle.
  - **Eyebrow / Breadcrumb Kickers:** `text-[10px] font-bold uppercase tracking-widest text-[#DC2626]` on public/auth sections; `text-[10px] font-semibold uppercase tracking-widest text-neutral-400` above workspace/admin titles; inline top-bar breadcrumb `Workspace / <crumb>`.
  - **Section Titles & Metrics:** `text-base font-bold` card headers (`16px`) and `text-3xl font-bold` (`30px`) uncrowded KPI figures with single-line caption hints.

---

## 3. Color Palette & Surface Contrast System
| Role | Reference Hex / Utility | Usage Pattern |
| :--- | :--- | :--- |
| **Primary Brand Accent** | `#DC2626` (`hover:bg-[#B91C1C]`) | Primary CTAs, active sidebar pill, inline action links (`Review queue`, `View all →`), focus indicator accents, active tab underline (`h-[3px] bg-[#DC2626]`) |
| **Soft Chart / Secondary Tint** | `#E5A4A4` | Non-current bar columns in `Lead momentum` chart (hover highlights `#DC2626`) |
| **Canvas (Public / Auth)** | `#FFFFFF` (`text-[#141414]` / `text-[#101010]`) | Generous open gallery canvas separating bands via spacing rather than heavy boxes |
| **Canvas (Workspace / Admin)** | `#FAFAFA` | Subtle off-white main workspace field so `bg-white` cards read cleanly |
| **Dark Navigation Sidebar & Footer** | `#111111` (surface `#1C1C1C`, hairline `border-neutral-800`) | Persistent `w-60` (`240px`) left rail in Workspace & Admin consoles, plus full 5-column landing footer |
| **Surface Borders** | `#E5E5E5` / `border-neutral-200`, dividers `border-neutral-100` | Ultra-light `1px` structural framing (`#E8E8E8` on modals) |
| **Inset Control Surface** | `#F8F8F8` (`#F7F7F7` subtle buttons) | Table `<thead class="bg-[#F8F8F8]">`, filter headers, `textarea` inputs |
| **Text Hierarchy** | `#101010` / `#141414` (primary), `#525252`–`#737373` (muted), `#A3A3A3` (micro labels — note WCAG AA contrast adjustment required for AOD) | Strict 3-step lightness hierarchy |
| **Status Tints** | `bg-emerald-50 text-emerald-700`, `bg-amber-50 text-amber-900`, `bg-red-50 text-[#DC2626]` | Compact `rounded` / `rounded-lg` pills, used sparingly |

---

## 4. Spacing, Radii, Elevation & Layout Proportions
- **Generous Whitespace:**
  - Public header height `h-20 sm:h-24` (`80px–96px`), container `max-w-7xl mx-auto px-4 sm:px-6 lg:px-8` (header spans `max-w-[1440px] lg:px-[72px]`).
  - Portal topbar height `h-16` (`64px`) sticky white bar with thin `border-b border-neutral-200`; main workspace padding `p-5 lg:p-8` (`20px–32px`) with `space-y-6` vertical rhythm and `gap-6` (`24px`) between 12-column grids (`lg:grid-cols-12`, e.g., `8/4` or `7/5` asymmetric splits).
- **Border Radii Scale:**
  - Hero / split photo containers: `rounded-2xl` / `rounded-[12px]`
  - Workspace & Admin cards: `rounded-2xl` (`16px`) `border border-neutral-200 p-5` or `p-6`
  - Inputs, buttons, active nav pills, filter bars: `rounded-xl` (`12px`) inside portals; crisp `rounded-[6px]`–`[8px]` on public search/hero/buttons
  - Modals: `rounded-[8px]` with `border-[#E8E8E8]` and `shadow-2xl`
- **Elevation Philosophy:** Flat hairline architecture. Avoid drop-shadows inside portals; reserve `shadow-[0px_12px_32px_0px_rgba(0,0,0,0.09)]` strictly for the overhanging hero card and `shadow-2xl` strictly for modal dialogs.

---

## 5. Navigation, Components & Interaction Patterns
1. **Public Chrome (`Layout.jsx`):**
   - Left `BrandLogo`, spacious centered single-row nav links (`text-[14px] font-medium`), right subtle `"Log in"` text action + crimson `"Post a property"` CTA.
   - `"Explore"` opens a right-aligned modal dialog card (`max-w-[560px]`) over a dimmed backdrop (`bg-black/35`) with uppercase red eyebrow, title, and structured list cards.
   - Dark `#111111` 6-column editorial footer (`col-span-2` brand statement + 4 concise link columns + thin bottom copyright row).
2. **Dark-Rail Workspace & Admin Shell (`AgentWorkspace.jsx`, `AdminConsole.jsx`):**
   - Fixed/desktop `w-60` `#111111` sidebar with white-pill logo, interactive `#1C1C1C` context switcher card (`ChevronDown`), subtle `text-[10px]` uppercase group label, uncluttered text nav pills (`bg-[#DC2626]` active, `hover:bg-neutral-900`), and bottom restricted-session/role metadata footer.
   - Mobile responsive bar below header (`lg:hidden overflow-x-auto flex gap-2`) of compact pill tabs (`bg-[#DC2626]` active / `bg-neutral-100`).
   - Top header combines context breadcrumb/title, inline search input (`rounded-xl`), subtle outline action buttons, and right-aligned signed-in persona indicator.
3. **Cards, KPIs, Tables, Forms & Modals:**
   - **KPI Cards:** Clean 4-column (`grid-cols-2 lg:grid-cols-4 gap-4`) clickable cards (`bg-white p-5 rounded-2xl border border-neutral-200 hover:border-neutral-400 transition`), label -> large bold tabular number -> crisp footnote (`text-[#DC2626]` when attention needed).
   - **Data Tables:** Contained inside `rounded-2xl` card with title + subtitle header, full-width `text-xs` table, `#F8F8F8` uppercase `10px` column strip, `divide-y divide-neutral-100` rows, bold primary column, and crimson right-aligned text action links.
   - **Two-Pane Split Auth (`SignIn.jsx`, `18 — Create account.png`):** `lg:grid-cols-12` (`6/6`), left full-bleed dark-gradient architectural visual panel (`rounded-2xl`), right centered uncluttered `max-w-md` form stack with large clean inputs (`rounded-xl py-2.5`).
   - **Split-View Inbox (`MessagesInbox.jsx`):** Left scrollable conversation cards with property metadata & preview; right structured message bubble thread with inline confirmation badges and composer bar.
   - **Split-View Verification (`VerificationCases.jsx`):** Banner header with status pill + asymmetric `7/5` grid separating Evidence/Decision form (`bg-[#F8F8F8]` textarea + safeguard note) from verification checklist summary.
   - **Micro-interactions & Transitions:** Subtle `transition-colors` (`150ms`), image hover zoom (`group-hover:scale-105 duration-500`), Escape key + outside-click dismissal on dialogs, clickable KPI drilldowns. No heavy motion libraries required inside portals.
