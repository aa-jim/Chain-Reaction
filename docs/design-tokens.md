# Design tokens — audit & provenance

Source: Figma file `nTUjLnYu80vcNNtxW5epdF`, page `0:1` (114 top-level frames = 38 screens × Desktop / Tablet / Phone). Audited live via Figma MCP on 2026-12-18.

## Why this is an audit and not a variable export

The Figma file has **no published design system**: no variable collections/modes (`get_variable_defs` → `{}`), no paint/text/effect styles, no attached libraries, no Code Connect mappings. The tokens below were therefore extracted with an exhaustive read-only layer audit (`use_figma` walk over every fill, stroke, radius, effect and text style in all 114 frames) and verified against `get_design_context` output for Desktop, Tablet and Phone frames.

Raw audit counts (top values across all 114 frames):

| Token group | Raw findings |
|---|---|
| Fills | `#252923` ×1944, `#fffbf0` ×1188, `#55554a` ×742, `#963b2c` ×576, `#364630` ×347, `#f5eedd` ×240, `#d2c8b0` ×240, `#dae0ca` ×232, `#efe1b6` ×158, `#eac769` ×127, image fills ×39, `#eed7c9` ×33, `#000000` ×33 (vector art), `#77876d` ×14, `#a43d2b` ×12, ink @48% scrim ×12, `#fff9e9` ×11, `#d59b42` ×10, `#89934f` ×6, `#ffffff` ×4, `#b9553e` ×3, `#34332e` ×1 |
| Strokes | `#252923` w1 (×1231), `#fffbf0` w1.4 (×114), `#364630` w1 (×108), `#d2c8b0` w1 (×81), `#ddd4bf` w0.7 (×33), `#bc7769` w0.85 (×33), `#55554a` w1 (×27), `#963b2c` w1 (×12), `#252923` w2–6 (×35) |
| Corner radii | only `1`, `2`, `4`, `7` exist. The visual language is square-cornered print. |
| Auto-layout gaps | 4, 6, 7, 8, 9, 10, 12, 13, 17, 18, 20, 22, 23 (8 dominates) |
| Type families | Fraunces Bold (display), DM Sans Regular/Bold (body/UI), DM Mono Medium (labels/eyebrows/colophon), Caveat Bold (handwritten notes & inputs) |
| Line height | Fraunces 106 %, DM Sans/DM Mono 136 %, Caveat 106 % |
| Letter spacing | DM Mono 3 % for uppercase eyebrow labels, 0 % otherwise |

## Primitives (`apps/client/src/styles/tokens.css`)

### Colour

| Token | Value | Role |
|---|---|---|
| `--c-ink-900` | `#252923` | ink: text, borders, footer, hard shadows |
| `--c-ink-600` | `#55554a` | muted text, helper copy |
| `--c-paper` | `#fffbf0` | cards, inputs, masthead, chalk ink |
| `--c-cream` | `#f5eedd` | page background |
| `--c-rust-600` | `#963b2c` | primary accent, eyebrows, print mark, tomato ink |
| `--c-rust-500` | `#a43d2b` | vector accent |
| `--c-rust-400` | `#b9553e` | vector accent light |
| `--c-rust-200` | `#bc7769` | vector hairline |
| `--c-moss-800` | `#364630` | leaf ink, margin-note text/rules |
| `--c-moss-500` | `#77876d` | vector accent |
| `--c-moss-100` | `#dae0ca` | margin notes / selected rows / confirmation panel |
| `--c-olive-400` | `#89934f` | vector accent |
| `--c-ochre-500` | `#eac769` | timer badge, step badges, ochre ink |
| `--c-ochre-600` | `#d59b42` | vector accent |
| `--c-butter` | `#efe1b6` | invite ticket, highlighted final reveal entry |
| `--c-sand-300` | `#d2c8b0` | printed rules, step-tracker rail |
| `--c-sand-200` | `#ddd4bf` | hairline dividers |
| `--c-peach-200` | `#eed7c9` | seat insignia tint, time-warning banner |
| `--c-white` | `#ffffff` | vector art |
| `--c-black` | `#000000` | vector art |
| scrim | `rgba(37,41,35,0.48)` | modal overlays |

Canvas ink palette (closed enum, `INK_COLORS` → hex only here):

| Enum | Hex |
|---|---|
| `ink` | `#252923` |
| `tomato` | `#963b2c` |
| `leaf` | `#364630` |
| `ochre` | `#eac769` |
| `chalk` | `#fffbf0` |

### Typography

Fonts are bundled locally through `@fontsource` packages (no runtime Google Fonts request):

- `@fontsource-variable/fraunces` → `Fraunces Variable` (display; Bold 700 in designs)
- `@fontsource/dm-sans` → `DM Sans` (400 Regular, 700 Bold)
- `@fontsource/dm-mono` → `DM Mono` (500 Medium)
- `@fontsource-variable/caveat` → `Caveat Variable` (Bold 700)

| Role | Desktop | Tablet | Phone | Family / weight | Line-height |
|---|---|---|---|---|---|
| Display (cover title) | 70 px | 56 px | 40 px | Fraunces 700 | 106 % |
| Display screen title | 60 px | 51 px | 42 px | Fraunces 700 | 106 % |
| Title | 30 px | 27 px | 25 px | Fraunces 700 | 106 % |
| Subtitle | 20 px | 19 px | 19 px | Fraunces 700 | 106 % |
| Brand | 21 px | 21 px | 18 px | Fraunces 700 | 106 % |
| Lead | 17 px | 16 px | 15 px | DM Sans 400 | 136 % |
| Body | 15 px | 15 px | 15 px | DM Sans 400 | 136 % |
| Body strong | 16 px | 16 px | 16 px | DM Sans 700 | 136 % |
| Small button / meta | 14 px | 14 px | 14 px | DM Sans 700 | 136 % |
| Helper | 13 px | 13 px | 13 px | DM Sans 400 | 136 % |
| Eyebrow (mono) | 11 px, +3 % | 11 px | 10 px, +3 % | DM Mono 500, uppercase | 136 % |
| Micro (mono) | 10 px, +3 % | 10 px | 9 px | DM Mono 500, uppercase | 136 % |
| Colophon (mono) | 11 px | 11 px | 10 px | DM Mono 500, uppercase | 136 % |
| Hand (Caveat) | 25 px | 25 px | 23 px | Caveat 700 | 106 % |

### Spacing, radius, elevation

- Spacing scale: `4, 8, 12, 16, 18, 23, 32, 48`. Page gutter: **66 px** desktop, **40 px** tablet, **20 px** phone. Content max-width 1308 px.
- Radius scale: `2 / 4 / 7 px` (pills and circles are the only 999 px exceptions: seat badges, step pips, timer dot).
- Border: `1px solid var(--color-ink)` for cards/inputs/buttons; `0.7px–1px solid var(--c-sand-200/300)` for printed rules inside cards.
- Hard shadow: `4px 4px 0 var(--c-ink-900)` on paper cards, primary buttons and the invite ticket; `3px 3px 0` on small buttons; `2px 2px 0` on badges. Active/pressed state translates `2px, 2px` and reduces shadow to `2px 2px 0`.
- Motion: 120–160 ms ease-out for menus, modals and button press. Respect `prefers-reduced-motion`.

### Breakpoints

| Name | Width | Layout behaviour |
|---|---|---|
| Phone | ≤ 600 px | single column, 20 px gutters, compact masthead (brand + room code, no tagline), footer shows `NN / 12`, phone-ordered sections (Lobby: ticket then table; Draw: margin note before canvas) |
| Tablet | 601–1024 px | two-column cards become single column stacked, 40 px gutters, larger display type |
| Desktop | ≥ 1025 px | 66 px gutters, 1308 px max content, main + 360 px side margin notes, footer `WRITE → DRAW → GUESS` |

## Component conventions

- **Masthead** (`72 px` desktop/tablet, `64 px` phone): paper background, 1 px ink rule; 32 px rust print-mark with folded-page glyph + brand; session meta either tagline (cover/create/join/rules) or `ROOM / CODE`; right-side `Rules ↗` or `Room ▾` button.
- **Colophon footer** (`47 px` desktop/tablet, `44 px` phone): ink background, paper mono text; left brand/vol, right arrows or screen index on phone.
- **Eyebrow**: rust mono uppercase `01 / THE CLUBHOUSE` etc.
- **Buttons**: paper background + 1 px ink border (`secondary`), rust background + paper text (`primary`), 44 px min height, bold 14 px DM Sans; hard offset shadow.
- **Card**: paper background, 1 px ink border, hard 4 px shadow (largest cards), 23–24 px padding.
- **Margin note**: moss-100 background, 1 px ink border, mono eyebrow, Fraunces title, rule, Caveat handwritten line.
- **Invite ticket**: butter background, 1 px ink border, mono red eyebrow, giant Fraunces room code, copy buttons, split by printed rule, primary Start, secondary ready toggle.
- **Badges**: mono 9–10 px uppercase, bordered paper pill (radius 2) or ochre fill for timers/counters.
- **Step tracker**: N segments (rail sand-300, done moss-800, active rust-600), label below each segment in mono 9 px.
- **Seat insignia**: 32 px (desktop) squares of 7 px radius with pastel tints and ink glyph marks (✣ ◈ ✿ ✦ ✷ ◇); third seat peach tint, fifth/fourth sand/ochre variations.

## Provenance notes / known gaps

- All values come from the Figma frames; no value was invented where the audit had data. Additional neutral alphas (e.g. hover tints) use `color-mix` over audited tokens.
- Files/asset export: the cover illustration panel was exported from Figma node `1:31` (`Printed cover plate`) as `cover-plate.png` (578×558, local asset). The folded page glyph is drawn inline as SVG from the Figma vector geometry (node `1:7`).
- Fonts: the Figma file uses variable Fraunces with `SOFT 0, WONK 1`; the bundled `Fraunces Variable` supports `wght`/`opsz`/`SOFT`/`WONK` axes, exposed through `font-variation-settings`.
