# Spec 42 — Layout: Navbar, tabs, main view, footer

**Completion promise:** `<promise>LAYOUT-COMPLETE</promise>` · **Max iterations:** 15

**Depends on:** spec 41 Reviewed. **Plan rulings:** 4, 7, 13. **Closes:** R61.

## Why

The brief, stage 13 task 5: a home page at `/` or `/rules` with a React component for each part: Navbar, TabsBar, MainView,
Footer. The Navbar has buttons for the logo, Overview, Kernel Modules, Firewall Rules, API Interface, Logs & Testing, the settings
page, the profile page, and an icon that links to the home page. The main view shows the selected tab, and each tab is its
own component. The footer has credits and a website map. The brief also asks for a deliberate choice between client and
server rendering.

## What to do

1. The five tabs are defined **once**, in `src/config/ui.ts`: key, label. Keys: `overview`, `kernel`, `rules`, `api`, `logs`. Navbar,
   TabsBar, MainView and the website map all read that list.
2. The tab is the `tab` query parameter. Missing → `overview`. Unknown, repeated or empty → 404 with the not-found page. `/rules` redirects to
   `/?tab=rules`. *(Changed by the user 2026-12-25, Q14; before: `rules` in all these cases.)*
3. Components in `src/components/layout/`: `Navbar`, `TabsBar`, `MainView`, `Footer`. Tabs in `src/components/tabs/`, one each. Navbar and
   Footer are in the root layout, so every page has them.
4. In this spec each tab shows its heading and one true sentence about what the tab is for. No numbers, no "coming soon" lists.
5. `/profile` and `/settings` exist with a heading each, so no Navbar link is broken. Stage 14 fills them.
6. Server components everywhere. Only a part that needs the browser becomes a client component; the log names each one and why.
7. Accessibility: `header`, `nav`, `main` and `footer` elements; both navigations have their own label; the current tab is marked with
   `aria-current="page"`; the icon link has a text name; a "Skip to content" link; visible keyboard focus.
8. Every page has a title and a description. A not-found page keeps Navbar and Footer.
9. The footer's credits name the project and link to its GitHub repository. No personal data.
10. The layout works from 360 px width: the Navbar wraps or scrolls inside itself, the page does not scroll sideways.
11. `docs/ARCHITECTURE.md` gets a short "Front end" section: folders, what runs on the server and what in the browser, and why.

## Acceptance criteria

1. ☐ Component tests: the Navbar has every item of the brief with the right link; TabsBar has the five tabs; the website map links
   every page and tab.
2. ☐ For each of the five keys, MainView shows that tab and only that tab, and exactly one link per navigation is `aria-current`.
3. ☐ `?tab=`, `?tab=nope`, `?tab=rules&tab=api`, `?tab=<script>alert(1)</script>` and `?tab=__proto__` all answer status 404 with
   the not-found page, Navbar and Footer, and the value does not appear in the HTML (read as in Q12). `/` shows Overview with status 200. *(Changed, Q14.)*
4. ☐ Against the running dev stack: `/`, each tab, `/profile`, `/settings` → 200 with the expected heading in the HTML **as sent by the
   server** (`curl`, no browser). `/rules` → redirect to `/?tab=rules`. `/nope` → 404 with the Navbar.
5. ☐ `grep -rln "use client" frontend/src` pasted; each file justified.
6. ☐ Adding a sixth tab to the list in a scratch edit makes the type check fail until MainView handles it. Reverted.
7. ☐ The full front-end gates pass; coverage stays 100%.
8. ☐ R61 updated in the review file. G1–G10.

**Commit:** `feat(frontend): add the dashboard layout`

**Manual — not a loop criterion:** M9.

## Out of scope

API calls (43); shadcn/ui, dark mode, a designed logo (14). A plain text or simple inline-SVG logo is enough.

## If blocked

Reading the query parameter conflicts with `cacheComponents` → read its docs page first; still stuck → Question.
