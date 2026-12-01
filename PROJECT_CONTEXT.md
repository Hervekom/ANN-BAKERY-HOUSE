# PROJECT_CONTEXT — ANN BAKERY HOUSE

> Handover document for a brand-new Trae account. Read this fully before touching
> anything. It describes the current, real state of the project — not a proposal.
>
> **This file contains no secrets.** No passwords, API keys, or service-role keys
> are stored here. Secret values live only in the git-ignored `.env.local` and in
> the Vercel project settings.

---

## 1. Project identification

| Item | Value |
| --- | --- |
| Project name | ANN BAKERY HOUSE |
| Repository | `Hervekom/ANN-BAKERY-HOUSE` (GitHub, branch `main`) |
| Production URL | https://annbakeryhouse.vercel.app |
| Local path | `F:\untitled` |
| Business | African homemade food & artisanal bakery, Taguig City, Philippines |

### Technology stack
- **React 19** (`react`, `react-dom` ^19.0.1)
- **TypeScript 7** (`tsc --noEmit` used for lint)
- **Vite 8** (build) + `@vitejs/plugin-react`
- **Tailwind CSS v4** (`@tailwindcss/vite`)
- **Express 4** (legacy dev/start server via `tsx server.ts`; the production app is a static SPA on Vercel)
- **Supabase JS v2** (`@supabase/supabase-js`) — database, auth, storage
- **lucide-react** (icons), **motion** (animation)
- **Deployment**: Vercel (auto-deploys from GitHub `main`)

### NPM scripts
- `npm run dev` → `tsx server.ts`
- `npm run build` → `vite build`
- `npm run lint` → `tsc --noEmit`
- `npm run preview` → `vite preview`

---

## 2. Current architecture and important files

Single-page React app with a minimal dependency-free router in the entry file:
`/admin` (and `/admin/*`) renders the private dashboard, anything else renders the
public website.

### Entry & public site
- `src/main.tsx` — entry. Routes `/admin` → `AdminApp`, else `App`. Also holds the
  global `focusin` handler that keeps a focused form control visible above the
  mobile keyboard.
- `src/App.tsx` — public website (hero, menu, cart, reviews, sharing, checkout).
- `src/index.css` — Tailwind entry + global CSS (mobile input zoom fix at 16px,
  `scroll-margin-block`).
- `index.html` — viewport meta includes `interactive-widget=resizes-content`.

### Public building blocks
- `src/components/` — `Navbar`, `HeroSection`, `MenuCard`, `DishModal`,
  `PriceLabel`, `OrderDrawer`, `ShareMenu`, `AuthModal`, `CustomerProfileModal`,
  `AboutSection`, `ReviewsSection`, `ContactSection`.
- `src/data/menu.ts` — static fallback menu (`MENU_ITEMS`, all prices `null`) and
  the pricing helpers (see §5).
- `src/hooks/usePublicContent.ts` — loads public content, starts on static
  content, upgrades to Supabase, revalidates on `focus` / `visibilitychange` /
  `pageshow`.

### Admin dashboard (private `/admin`)
- `src/admin/AdminApp.tsx`, `src/admin/AdminDashboard.tsx`
- `src/admin/sections/` — Products, Categories, Content, Orders, Reviews, Media,
  Settings
- `src/admin/ui.tsx`, `src/admin/ImageField.tsx`, `src/admin/notices.tsx`

### Shared logic
- `src/lib/supabase.ts` — single Supabase client (uses only the public URL +
  publishable key; all requests use `cache: 'no-store'`).
- `src/lib/content.ts` — public content loader + `resolveImagePath` (maps legacy
  `/src/assets/...` refs to hashed production URLs via `import.meta.glob`).
- `src/lib/adminData.ts` — admin CRUD helpers (RLS-gated, never service-role).
- `src/lib/dbTypes.ts` — row types mirroring the SQL schema.
- `src/lib/orders.ts` — order placement, calls the `place_order` RPC.
- `src/lib/auth.ts`, `src/lib/format.ts`, `src/lib/analytics.ts`
- `src/services/api.ts`, `src/types/account.ts`, `src/utils/lastOrderStorage.ts`

### Database & deployment config
- `supabase/migrations/001_initial_schema.sql` … `005_variant_pricing.sql`
- `supabase/seed.sql`, `supabase/schema.sql`
- `vercel.json` — SPA rewrite (all non-`/api` routes → `index.html`)
- `.env.local` — local Supabase config (**git-ignored, never commit**)

---

## 3. Supabase configuration and migration status

- **Managed manually by the owner** through the Supabase Dashboard. Do **not**
  attempt to connect Supabase through Trae; the owner has stated they handle all
  Supabase operations themselves.
- Configuration is read from two env vars (values are secret and not in this file):
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_PUBLISHABLE_KEY` (publishable/anon key only — never the
    service-role/secret key in frontend code)
- These must also be set in **Vercel → Project → Settings → Environment Variables**;
  Vite bakes them in at build time, so a redeploy is required after changing them.
- **Migrations 001–006 have been applied** to the live project:
  - `001_initial_schema.sql` — tables, `updated_at` triggers, auth trigger
  - `002_rls_policies.sql` — Row Level Security + `public.is_admin()`
  - `003_storage_policies.sql` — storage bucket policies
  - `004_orders.sql` — `orders` / `order_items` + `place_order` RPC
  - `005_variant_pricing.sql` — adds `product_options.price_php` and makes
    `place_order` variant-aware
  - `006_review_autopublish_and_blocks.sql` — `profiles.is_blocked`, instant
    review publishing, admin block/delete tooling
  - plus `seed.sql` (initial content)
- **Migration 007 is prepared and must be run manually** by the owner in the
  Supabase SQL editor (`007_admin_activity_log.sql`): the administrator activity
  log (table + triggers + RLS). Read-only for clients; written only by triggers.
- Storage bucket: `ann-bakery-assets` (public read, admin write; JPEG/PNG/WebP/AVIF,
  5 MB max).
- Admin authorization relies **only** on the JWT claim `app_metadata.role = 'admin'`
  (`user_metadata` is client-writable and never trusted). RLS is the real security
  boundary.

---

## 4. Completed features

- **Admin dashboard** (private `/admin`): full CMS for products, categories,
  homepage content (hero/about/contact), business settings, reviews moderation,
  and a media library — all backed by Supabase.
- **Authentication**: Supabase Auth for administrators (`app_metadata.role =
  'admin'`) and for customers. Legacy SQLite accounts are preserved as read-only
  historical archives (no password hashes migrated).
- **Orders**: real order capture. Checkout records the order in Supabase via the
  secure `place_order` RPC (server-side price validation + snapshot, idempotent)
  **before** opening the WhatsApp message. Admin can search/filter/change status
  (pending, confirmed, preparing, completed, cancelled).
- **Sales analytics**: KPI cards, SVG charts, ranked product performance, CSV
  export; figures computed only from `completed` orders.
- **Menu sharing** (whole menu) and **individual product sharing**: WhatsApp,
  Facebook, Messenger (with copy-link fallback), native `navigator.share`, and copy
  link. Product links use `?product=<id>#menu`.
- **Persistent cart**: the shopping bag is stored in the visitor's browser
  (`localStorage`, key `ann_bakery_cart_v1`) via `src/utils/cartStorage.ts`, so a
  page refresh or a returning visitor keeps the selected dishes — no account
  required. Cart lines are re-resolved against the live menu so restored items
  show the current name/image/price.

---

## 5. Pricing implementation and the current unresolved issue

### How pricing is designed to work
- **Base price**: `products.price_php` (nullable). `NULL` = "price to be confirmed".
- **Variant override**: `product_options.price_php` (nullable, added by migration 005).
  When a variant has a price, it overrides the product base price; otherwise the
  base price is used. Prices are **never invented**.
- **Single source of truth**: `getUnitPrice(item, selectedOption)` in
  `src/data/menu.ts` — used by menu cards, `DishModal`, the cart
  (`OrderDrawer`), and `hasPendingPricing`/`bagSubtotal`. `getPriceRange` computes
  min/max from base + variant prices.
- **Server authority**: the `place_order` RPC re-reads prices from the database and
  snapshots them into `order_items`; browser-submitted prices are never trusted.
- Two `formatPhp` helpers exist: `src/data/menu.ts` (public, no decimals) and
  `src/lib/format.ts` (admin, 2 decimals).

### Current unresolved issue: prices are not displaying
Diagnostic already performed (read-only query against the live database):

- **All 19 products have `price_php = null`.**
- **All 8 `product_options` rows have `price_php = null`.**

Conclusion reached: the site displays "Price not available" because **no price is
stored in the database** — this is the documented `NULL` behaviour, **not a
rendering bug**. The full load/save/display pipeline was verified end to end and is
correct (`content.ts` → `MenuCard`/`DishModal`/`OrderDrawer`; admin form →
`adminData` → Supabase).

Fixes already applied and shipped (commit `f049c74`):
- `MenuCard` passed `{...getPriceRange(item)}` (→ `{min,max}`) instead of the
  expected `minPrice`/`maxPrice` props, which could block display. Fixed.
- A shared `?product=` link now resolves the product against **live** Supabase
  content instead of a stale static snapshot, so it shows the real current price
  and image.

**Open next step:** The owner must **enter prices in the admin dashboard**
(Admin → Products → "Price in PHP"). Prices stay `NULL` until the owner provides
them (a hard project constraint — do not invent or backfill prices). If the owner
reports that entered prices do **not** persist, investigate the admin **write**
path (RLS / admin JWT / `updateProduct` + `replaceProductOptions`) — that path was
reviewed and appears correct, but it has not been reproduced as failing.

---

## 6. FIXED — Blank screen when opening the shopping cart (2026-11-26)

**Symptom:** items could be added to the cart, but clicking to open the cart
(`OrderDrawer`) rendered a completely blank page.

**Root cause:** a React **Rules of Hooks violation** in
`src/components/OrderDrawer.tsx`. Commit `fb37bf4` ("feat(pricing):
variant-specific prices and variant-aware cart totals") added two `useMemo` hooks
(`hasPendingPricing`, `bagSubtotal`) for the variant-aware totals **after** the
`if (!open) return null;` early return. The component therefore ran 15 hooks
while closed but 17 hooks while open. React detects the changing hook count,
throws **"Rendered more hooks than during the previous render"**, and — because
there is no error boundary — unmounts the entire app. That is why the page went
blank exactly when the cart was opened (and only then).

**Fix:** in `src/components/OrderDrawer.tsx`, the early return was moved to
**after every hook**. `if (!open) return null;` now sits below
`hasPendingPricing` / `bagSubtotal`, with an inline comment warning that it must
stay after all hooks. No other component had the same issue — `DishModal`,
`ShareMenu`, `AuthModal` and `CustomerProfileModal` already return only after
their hooks (verified).

**Verification:** the cart now opens without crashing. Add item, open cart,
close (✕ and Escape), quantity +/- , Remove, Clear Cart, and the pricing footer
all behave correctly. Because prices are still `NULL` in the database,
`getUnitPrice()` correctly returns `null`, `hasPendingPricing` is `true`, and the
footer shows the "Price to be confirmed by ANN BAKERY HOUSE" label instead of a
numeric subtotal — missing prices no longer crash the cart. Existing pricing
(`getUnitPrice`) and sharing logic were left untouched.

---

## 6.1 FIXED — Cart lost on page refresh (2026-11-26)

**Symptom:** items added to the shopping bag disappeared on page refresh. Guests
(no account) could never get their selection back.

**Root cause:** the bag lived only in React state
(`useState<Record<string, BagEntry>>({})` in `src/App.tsx`) and was never
persisted, so any reload reset it to empty.

**Fix:**
- Added `src/utils/cartStorage.ts` (same pattern as `lastOrderStorage.ts`):
  `loadSavedCart()` / `saveCart()` read and write a sanitized cart to
  `localStorage` under `ann_bakery_cart_v1`. Each line stores an item snapshot
  (`{ item, selectedOption, quantity }`), validated on read so corrupt/partial
  data can never crash the app.
- `src/App.tsx`:
  - `bag` is now lazily initialised from `loadSavedCart()`.
  - a `useEffect([bag])` saves the cart after every change;
  - a `useEffect([items])` re-resolves each line against the live menu (replacing
    the stored snapshot when the product still exists), so a restored cart shows
    the current name/image/price and never regresses to stale data. It returns the
    previous state when nothing changed, so there is no render loop.

**Why a snapshot:** restoring by id against the bundled static menu only would
drop products that exist solely in the dashboard. The snapshot guarantees the
selection survives the refresh; the live re-resolution keeps it current.

**Verification:** `npm run lint` → 0 errors; `npm run build` → success. Manual:
add items → refresh → bag and quantities remain; change quantity / remove / clear
→ refresh → state matches; opening the cart still works (no hooks regression).

---

## 6.2 CHANGED — Checkout no longer redirects to WhatsApp (2026-11-26)

**History:** confirming the cart used to open a blank WhatsApp tab
(`window.open('', '_blank')`) and then navigate it to WhatsApp — a blank flash
followed by a hard redirect away from the site (poor UX). An interim fix rendered
a branded waiting page into that tab; it is now **superseded**.

**Current behaviour (final):** confirming the order records it in Supabase
(`place_order`) and shows an **on-site confirmation popup** ("Order sent!" with the
reference number). The customer **stays on the website** — no tab is opened and
nothing is redirected. WhatsApp is no longer opened automatically; it remains an
optional action from the cart ("Send on WhatsApp", "Copy Order Message") and from
the "Last Prepared WhatsApp Order" panel.

**Implementation (`src/components/OrderDrawer.tsx`):**
- `handleSubmitOrder` records the order then sets the new `showSuccess` state; it
  no longer calls `window.open` / `location.href`. The now-unused
  `WHATSAPP_WAITING_PAGE` constant was removed.
- New success popup (`role="alertdialog"`, `z-[60]`) shows the reference and a
  "Continue browsing" button that closes the popup and the drawer.
- `showSuccess` resets whenever the cart signature changes.
- Copy aligned: primary button is now "Confirm Order" (was "Confirm Order on
  WhatsApp"); the in-drawer panel now reads "You can also send the summary … on
  WhatsApp if you wish."
- Ledger note: the order still reaches the bakery via the Supabase admin
  dashboard (Orders). WhatsApp is now opt-in, never a forced redirect.

**Verification:** `npm run lint` → 0 errors; `npm run build` → success. Manual:
confirm an order → the popup appears on the same page with the reference; no new
tab and no redirect.

---

## 6.3 CHANGED — Brand red buttons recoloured to purple (2026-11-26)

**Request:** to align with the restaurant's colours, the **red of the buttons** was
changed to **purple**.

**Choice (confirmed by the owner):**
- Purple shade = **Prune `#7E22CE`** (hover `#6B21A8`).
- Scope = **buttons / active states only** — red *accents* (text, icons, badges,
  notices, charts) are intentionally **left unchanged**.

**Mapping applied:** solid `bg-[#AF140B]` → `bg-[#7E22CE]`; `hover:bg-[#8E1009]` →
`hover:bg-[#6B21A8]`.

**Files touched (button backgrounds + active tab states):**
`src/App.tsx` (category tab active state, "Show Full Menu", "Review & Send Order"),
`src/components/OrderDrawer.tsx`, `DishModal.tsx`, `MenuCard.tsx`, `HeroSection.tsx`,
`AboutSection.tsx`, `Navbar.tsx`, `CustomerProfileModal.tsx`,
`src/admin/AdminDashboard.tsx` (active tabs), `src/admin/ui.tsx` (primary button
variant), `src/admin/sections/OverviewSection.tsx`, `AnalyticsSection.tsx`,
`ReviewsSection.tsx`, `ProductsSection.tsx`.

**Intentionally NOT changed (accents, not buttons):** translucent accent chips and
notices (`bg-[#AF140B]/10`, `/8`, `/30`), red text/icons, chart palette colours,
and the admin load progress bar — e.g. `AuthModal`, `components/ReviewsSection`,
`admin/ImageField`, `admin/sections/OrdersSection`, `admin/charts.tsx`.

**Verification:** `npm run lint` → 0 errors; `npm run build` → success. A control
`grep` confirms no solid button background still uses `#AF140B`.

---

## 6.4 FIXED — Admin image upload failed on mobile (2026-11-27)

**Symptom:** in the admin dashboard, images could be uploaded from a computer, but
on a phone the file/gallery picker would not open.

**Root cause:** in `src/admin/ImageField.tsx` the native file input was hidden with
`className="hidden"` (`display: none`) and the picker was opened by calling
`inputRef.current.click()` from the button's `onClick`. Programmatically clicking a
`display: none` file input is unreliable on several mobile browsers (notably iOS
Safari), so the gallery never opened on a phone — while it worked fine on desktop.

**Fix (native activation, no JS gesture needed):**
- The "Choose from Gallery" and "Upload new image" controls are now `<label
  htmlFor>` elements bound (via `useId`) to the native `<input type="file"
  accept="image/*">`. Tapping the label lets the browser open the picker natively —
  the most reliable path on both mobile and desktop.
- The input is now `className="sr-only"` (visually hidden but **not**
  `display: none`), which keeps programmatic/native activation working.
- The `inputRef` / `useRef` programmatic-click wiring was removed.

**Constraints preserved:** still a native `type="file"` + `accept="image/*"` input;
controls keep a ≥ 40px touch target; JPEG/PNG/WebP/AVIF, 5 MB max validation
unchanged.

**Verification:** `npm run lint` → 0 errors; `npm run build` → success.

---

## 6.5 CHANGED — Variant options now show their own price (2026-11-27)

**Request:** when a product has variants/options with prices, each option should be
presented (like the existing "Rice / Fried Plantain" chooser) **and each option
button must show its own price**.

**Change:** in `src/components/MenuCard.tsx` and `src/components/DishModal.tsx`,
each option button now renders the option name followed by its price when a price
exists (`formatPhp(option.pricePhp)`). Options without a price keep showing the
name only — prices are still never invented. The option price uses a muted tone
normally and the gold accent when the option is selected, so it stays readable.
The card/modal headline price already follows the selected option via
`getUnitPrice`.

**Verification:** `npm run lint` → 0 errors; `npm run build` → success.

---

## 6.6 FIXED — Stale images, hidden variant labels, no image deletion (2026-11-30)

**Request:** three issues — (1) opening a dish briefly showed the old/default image
before the correct one appeared; (2) in the admin product editor the variant fields
only had placeholders, so the entered labels were not visible; (3) there was no
findable way to delete an uploaded image from the media library.

**Change 1 — correct images on first paint.**
`src/lib/content.ts` now persists the last live Supabase content in
`localStorage` (`ann_bakery_public_content_v2`) after every successful load, and
exposes `cachedPublicContent()` which returns it with image paths re-resolved for
the current build. `src/hooks/usePublicContent.ts` seeds its initial state from
that cache (falling back to the bundled content), so a returning visitor sees the
real uploaded images immediately instead of a flash of the bundled defaults.
`src/components/DishModal.tsx` also keys the image (`key={item.id}`) so switching
dishes never reuses the previous image node.

**Change 2 — visible variant labels.**
`src/admin/sections/ProductsSection.tsx` variant editor now shows visible labels:
"Group label", and a column header row "Option name" / "Price (₱, optional)" above
the option rows, plus `aria-label`s on the option name and price inputs.

**Change 3 — delete uploaded images.**
`src/admin/sections/MediaSection.tsx` delete button now carries a visible "Delete"
label (was icon-only) and uses 40 px touch targets. The "Choose existing image"
picker in `src/admin/ImageField.tsx` gained a per-image delete control (with
confirmation) so unwanted uploads can be removed without leaving the product form;
deleting the currently selected file also clears the field.

**Verification:** `npm run lint` → 0 errors; `npm run build` → success.

---

## 6.7 FIXED — Variant editor fields were squeezed (2026-11-30)

**Request:** in the admin variant editor (example: Fried Rice), the option
**name** could not be read clearly, while prices were fine; the fields should be
resized proportionally, for every product.

**Cause:** `TextInput` always applies a base `w-full`; the option row used
`flex-1` for the name and `w-32` for the price, so the utility order could let
`w-full` win and squeeze the name column.

**Change:** in `src/admin/sections/ProductsSection.tsx` the option rows now use a
proportional grid `grid-cols-[minmax(0,1fr)_7rem_2.25rem]` (name = all remaining
width, price = fixed, delete = auto), with the header row mirroring the same
columns ("Option name" / "Price (₱)"). The group-label input also gets `min-w-0`
so it can shrink on small screens instead of overflowing.

**Verification:** `npm run lint` → 0 errors; `npm run build` → success.

---

## 6.8 FIXED — Customer reviews failed with "try again later" (2026-11-30)

**Request:** submitting a customer review always failed with a generic
"could not be submitted, please try again later" message.

**Cause:** the customer review functions in `src/services/api.ts`
(`fetchApprovedReviews`, `fetchMyReviews`, `createReview`, `updateReview`,
`deleteReview`) called the legacy Express backend (`/api/reviews`, …) through a
memory-token `apiRequest` helper. That backend lives in `server.ts`, which is
**not** deployed: `vercel.json` only contains SPA rewrites, so every `/api/*`
call returns the `index.html` fallback instead of JSON → the request "fails".

**Change:** rewrote `src/services/api.ts` so the reviews read/write
`public.reviews` **directly through Supabase**, matching the RLS policies
already in place:
- `fetchApprovedReviews` / `fetchMyReviews` → `select` on `reviews`.
- `createReview` → `insert` with `status: 'pending'` and a
  `product_name` snapshot resolved from the product `slug`.
- `updateReview` → `update` resetting `status: 'pending'` (and clearing
  `moderated_by` / `moderated_at`) so edits are re-moderated.
- `deleteReview` → `delete` (RLS restricts to the author or an admin).

The auth functions (register/login/reset/update/password) were kept unchanged on
Supabase. The unreferenced legacy Express admin helpers (`apiRequest`,
`*AdminToken`, `fetchAdminStatus`, `bootstrapAdminPasscode`,
`loginAdminModerator`, `fetchAdminReviews`, `moderateAdminReview`,
`deleteAdminReview`) were removed — the admin already used Supabase via
`src/lib/adminData.ts`. Public signatures used by `ReviewsSection.tsx` and
`App.tsx` are unchanged (verified by grep).

**Verification:** `npm run lint` → 0 errors; `npm run build` → success.

---

## 6.9 CHANGED — Reviews publish instantly; admin deletes/blocks instead (2026-11-30)

**Request:** customer reviews must appear on the website **immediately after
submission** (no a-priori moderation). The admin only needs two reactive tools:
delete a review, and block a customer who spams.

**Change:**
- `src/services/api.ts` — `createReview` now inserts directly with
  `status: 'approved'` (visible at once) and, like `updateReview`, first calls a
  new `assertNotBlocked()` guard. A blocked account gets a clear message; an
  RLS rejection is mapped to a friendly one via `reviewErrorMessage()`.
- `supabase/migrations/006_review_autopublish_and_blocks.sql` (NEW, run manually
  in Supabase **before** deploying):
  - `profiles.is_blocked boolean not null default false`.
  - `profiles_update_admin` policy so admins can toggle the flag.
  - `current_user_is_blocked()` SECURITY DEFINER helper.
  - `reviews_insert_own_published` / `reviews_update_own_published` replace the
    old `*_own_pending` policies: a customer self-publishes as 'approved' and
    cannot publish/edit while blocked.
- `src/lib/adminData.ts` — added `listProfiles()` + `setProfileBlocked()` and the
  `ProfileSummary` type; `src/lib/dbTypes.ts` `ProfileRow` gained `is_blocked`.
- `src/admin/sections/ReviewsSection.tsx` — defaults to the "All" tab, adds a
  per-review **Block / Unblock author** button and a **Blocked customers** panel.
- `src/components/ReviewsSection.tsx` — customer-facing copy updated
  ("published immediately"), status labels now Pending / Published / Hidden.
- `src/admin/sections/OverviewSection.tsx` — the dashboard no longer shows a
  (now always-zero) "Pending reviews" KPI nor "Review moderation" wording;
  replaced by a **Published reviews** KPI, a **Blocked customers** KPI and a
  "Customer reviews" card describing instant publishing + delete/block.

**Note:** the DB roles for this feature require migration 006; until it is run,
review inserts will be refused by RLS (mapped to a friendly message).

**Verification:** `npm run lint` → 0 errors; `npm run build` → success.

---

## 6.10 ADDED — Administrator activity log / audit trail (2026-11-30)

**Request:** an admin dashboard reporting exactly what each administrator did on
the site, so that if someone deletes something they cannot shift the blame onto
another person. Agreed scope: **content + reviews + customers (blocking) + orders**
(method: database triggers — tamper-proof).

**Design (why triggers, not the browser):** the log is written **only by
PostgreSQL triggers**, which capture the real actor from the signed JWT
(`auth.jwt()`). A client — even a signed-in admin — cannot forge, skip or rewrite
an entry. The log table is append-only for clients: RLS grants SELECT to admins
and provides **no** insert/update/delete policy; the SECURITY DEFINER trigger
writes as the table owner.

**Change:**
- `supabase/migrations/007_admin_activity_log.sql` (NEW, run manually **before**
  deploying):
  - table `public.admin_activity_log` (`actor_id`, `actor_email`, `action`,
    `entity_type`, `entity_id`, `entity_label`, `details` jsonb, `created_at`).
  - `public.log_admin_activity()` — generic SECURITY DEFINER trigger function
    (search_path pinned). It records only `public.is_admin()` actors, derives a
    best-effort label from the row, stores before/after for inserts & deletes and
    only the changed columns for updates, and ignores no-op updates. A guard
    restricts the storage trigger to the `ann-bakery-assets` bucket.
  - triggers attached to `categories`, `products`, `product_options`,
    `site_settings`, `reviews`, `profiles`, `orders`, `order_items` and
    `storage.objects` (the last wrapped in a DO block so an under-privileged role
    cannot abort the migration).
  - RLS: `admin_activity_log_select_admin` (SELECT for admins only); SQL-level
    write grants revoked from `anon`/`authenticated`.
- `src/lib/dbTypes.ts` — added `AdminActivityAction` and `AdminActivityLogRow`.
- `src/lib/adminData.ts` — added `listActivityLog(filters)` + `ActivityLogFilters`
  (read-only; nothing mutates the table from the client).
- `src/admin/sections/ActivityLogSection.tsx` (NEW) — filters (admin / action /
  entity), a **Report by admin** banner (totals + deletions per admin, the current
  admin marked "(you)") and the chronological entry list with colour-coded action
  badges (Deleted in red).
- `src/admin/AdminDashboard.tsx` — new **Activity Log** nav entry + section wiring.

**Note:** the section shows a setup notice until migration 007 is applied;
nothing else in the app depends on it.

**Verification:** `npm run lint` → 0 errors; `npm run build` → success.

---

## 6.11 FIXED — WhatsApp number: order links used a stale hard-coded value (2026-11-30)

**Report:** after changing the WhatsApp number in Admin → Settings to
`+63 998 309 3879`, the site displayed the new number, but placing an order
redirected to the **old** number.

**Root cause:** `src/components/DishModal.tsx` accepts an optional
`whatsappDigits` prop and otherwise falls back to the static
`BUSINESS_INFO.whatsappDigits` constant (the old `639541438031`). `App.tsx` was
passing the live digits to `OrderDrawer` and `AuthModal` but **not** to
`DishModal`, so the single-dish "Order on WhatsApp" button — and the order it
records — used the bundled old number. A second stale path existed in
`src/utils/lastOrderStorage.ts`, whose URL guard was keyed to the same hard-coded
old number.

**Change:**
- `src/App.tsx` — pass `whatsappDigits={settings.whatsapp_digits}` (and the live
  `business_name`) to `DishModal`; pass the live `business_name` and
  `address` to `OrderDrawer`.
- `src/components/DishModal.tsx` — new `businessName` prop used in the WhatsApp
  message (falls back to the bundled constant).
- `src/components/OrderDrawer.tsx` — new `businessName` / `pickupAddress` props
  used in the order message; the "Reopen WhatsApp" link is now rebuilt from the
  saved message with the **live** digits instead of trusting the stored URL.
- `src/utils/lastOrderStorage.ts` — the URL guard now accepts any
  `https://wa.me/…` link instead of a single hard-coded number.
- `src/admin/sections/SettingsSection.tsx` — editing the displayed WhatsApp
  number now auto-syncs the digit-only field, so the number shown and the number
  used for `wa.me` links can no longer diverge.

**Lesson:** components must never fall back to a bundled constant for values the
admin can edit; the live `settings` value has to be threaded to every consumer.

**Note for the owner:** if the amount stored in `site_settings` still has an old
`whatsapp_digits` value, open Admin → Settings and re-enter the WhatsApp number
(the digits field fills automatically), then Save.

**Verification:** `npm run lint` → 0 errors; `npm run build` → success.

---

## 6.12 ADDED — Fixed price OR explicit price range (min–max) per dish (2026-12-01)

**Report:** some dishes do not have a single price — e.g. Brochette Beef is
"from ₱50 to ₱500". The owner asked to keep the ability to set a **fixed price**
on a dish and also to set a **range**.

**Change:**
- `supabase/migrations/008_price_range.sql` *(new, applied manually by the
  owner)* — adds two nullable columns to `products`: `price_min_php` /
  `price_max_php` (`numeric(10,2)`, `≥ 0`), plus a `products_price_range_check`
  constraint (`max ≥ min` when both are set). No RLS change.
- Two pricing modes per product:
  - **Fixed price** → `price_php` set, `price_min_php`/`price_max_php` NULL.
  - **Price range** → `price_php` NULL, `price_min_php` + `price_max_php` set.
- `src/lib/dbTypes.ts` / `src/lib/adminData.ts` — `ProductRow` / `ProductInput`
  carry `price_min_php` / `price_max_php`.
- `src/data/menu.ts` — `MenuItem` gains optional `priceMinPhp` / `priceMaxPhp`;
  `getPriceRange()` now returns the **explicit** range when set and otherwise
  falls back to the previous automatic base+variant calculation.
- `src/lib/content.ts` — `toMenuItem()` maps the two new columns.
- `src/admin/sections/ProductsSection.tsx` — a "Fixed price / Price range"
  toggle; range mode shows **From (₱)** / **To (₱)** (both required, To ≥ From).
  Saving in range mode writes `price_php = NULL`; saving in fixed mode clears
  the two range columns. The product list previews the range as "₱50 - ₱500".
- `src/components/DishModal.tsx` / `src/components/ShareMenu.tsx` — show the
  range when a dish has no single unit price.
- `PriceLabel` already supported `minPrice`/`maxPrice` (used by `MenuCard`), so
  the menu card needed no change.

**Order semantics (agreed):** a range is **indicative only**. Because
`place_order()` reads `price_php` server-side, a range-priced dish (whose
`price_php` is NULL) is treated exactly like today's "price to be confirmed":
no price is ever invented and the order total stays NULL until the real price is
agreed on WhatsApp. No change to the RPC was required.

**Verification:** `npm run lint` → 0 errors; `npm run build` → success.

---

## 7. Ongoing pricing task and progress (unchanged by the cart fix)

**Task:** Make product prices display correctly end to end.

**Progress:**
1. Verified the live database: zero prices stored (see §5). ✔
2. Verified the public rendering path (cards, modal, cart) and the admin save path
   are correct. ✔
3. Fixed `MenuCard` price-range props. ✔
4. Fixed stale content on shared product links (live resolution). ✔
5. Confirmed lint + build pass, committed and pushed. ✔
6. **Remaining:** confirm whether the owner can save a price and see it persist.
   If saving works, the issue is simply that no prices have been entered yet.
   If saving silently fails, debug the admin write path next.

---

## 8. Build / lint status and latest Git status

- `npm run lint` (`tsc --noEmit`) → **0 errors**
- `npm run build` (`vite build`) → **success** (single JS bundle ≈ 822 kB; only
  the standard "chunks > 500 kB" warning)
- Branch: `main`
- Recent fixes shipped on `main`: cart hooks-order fix, cart persistence, on-site
  order confirmation popup (no WhatsApp redirect), and the purple button recolour
  (§6–§6.3).
- Local-only artifacts: `.vercel/`, `.vercelignore` (keep out of commits).

---

## 9. Important constraints (do not violate)

- **Never reset or discard existing work.** Continue from the current workspace
  state; do not regenerate the project from scratch.
- **Never repeatedly request a Supabase connection.** Supabase is managed manually
  by the owner via the Dashboard. Do not block progress waiting for a Trae-side
  connection.
- **Never execute SQL / migrations without explicit approval.** The owner applies
  migrations manually in the Supabase SQL Editor.
- **Never commit, push, or deploy without explicit authorization.** (Vercel
  deploys automatically from GitHub `main`, so a push implies a deploy.)
- **Preserve existing features and data.** Do not redesign, rebrand, or remove
  working functionality. Do not migrate legacy customer password hashes.
- **Work directly in the existing workspace** (`F:\untitled`).
- Additional standing rules:
  - Product prices remain `NULL` ("price to be confirmed") until the owner supplies
    them — never invent prices.
  - Never expose the service-role/secret key in frontend code.
  - Admin authorization = JWT `app_metadata.role = 'admin'` only.
  - Keep form controls ≥ 16px on touch devices (prevents mobile auto-zoom); do not
    disable user zoom.
  - All Supabase requests use `cache: 'no-store'`; revalidate public content on
    `focus` / `visibilitychange` / `pageshow`.
  - `vercel.json` keeps the SPA rewrite for frontend routes.
  - Orders must be recorded in Supabase **before** opening the WhatsApp message;
    revenue/analytics count only `completed` orders.
