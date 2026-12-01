# Design system

MobaXTauri's interface is built from in-house components in `src/ui/`, styled with CSS modules over the design tokens in `src/styles/tokens.css`, and animated with [motion](https://motion.dev) (`motion/react`). There is no third-party component library.

## Principles

- **Neutral first.** Surfaces, text, and primary buttons use plain light and dark ink. The brand accent appears in a few places only: the logo mark, focus rings, the active tab underline, selection, and small status indicators. Never fill large areas with it.
- **2px borders.** Every border and divider is `var(--border-width)` (2px). Use `var(--border)` or `var(--border-strong)`.
- **No borders around icons or logos.** Icons sit directly on the surface. Icon buttons are borderless and only show a background on hover or when active.
- **One spacing scale.** Gaps, padding, and margins come from `--space-*` (4px base). Never hard-code pixel spacing; use `<Stack gap={n}>`, `<Row gap={n}>`, or `var(--space-n)` in CSS.
- **No glow.** No colored or blurred shadows, no `box-shadow` used as a halo, no text-shadow. Floating layers (dialogs, menus, toasts) may use `var(--shadow-overlay)`, a neutral drop shadow.
- **No eyebrow text.** No small uppercase labels or pills above titles and headers. A heading stands on its own; supporting text goes below it.
- **No animated borders.** Borders never animate around an element (no "snake" or gradient borders).
- **Bento cards for information.** Group related facts into `BentoCard`s on a `BentoGrid` instead of long lists of label/value pairs.
- **Real screenshots.** Docs and the README use screenshots of the running app, never drawn mockups.
- **Copy:** sentence case, short, and no em dashes (use a period, comma, colon, or parentheses).

## Tokens

Color tokens are generated in Rust (`src-tauri/src/ui_theme.rs`) from the user's appearance preferences and applied as `--color-*` custom properties. Always reference tokens; never write hex values in components.

| Token | Use |
| :--- | :--- |
| `--color-bg-app` | Window background, terminals area |
| `--color-bg-surface` | Panels, sidebars, cards |
| `--color-bg-raised` | Secondary buttons, hovered cards, list headers |
| `--color-bg-overlay` | Dialogs, menus, popovers, toasts |
| `--color-bg-inset` | Inputs, code blocks, wells |
| `--color-bg-hover` / `--color-bg-active` | Row and button hover / selected or pressed |
| `--color-border` / `--color-border-strong` | Default borders / hover and emphasis |
| `--color-text`, `-muted`, `-subtle`, `-disabled` | Primary, secondary, tertiary, disabled text |
| `--color-primary`, `-hover`, `-fg` | Primary action fill and its ink (mono by default) |
| `--color-brand`, `-text`, `-subtle` | Accent fill, accent as text, accent tint |
| `--color-focus` | Focus outlines and focused input borders |
| `--color-{danger,warning,success,info}` | Status text and icons |
| `--color-{status}-solid`, `-fg`, `-subtle` | Status fill, ink on that fill, tinted background |
| `--color-backdrop`, `--color-shadow`, `--color-selection` | Modal scrim, overlay shadow, text selection |

Other tokens: `--space-{0,0-5,1,1-5,2,3,4,5,6,8,10,12,16}`, `--radius-{xs,sm,md,lg,xl,full}` (scaled by the radius preference), `--text-{2xs..4xl}` (scaled by the font-size preference), `--control-{xs,sm,md,lg}` and `--row-height` (scaled by density), `--icon-{sm,md,lg}`, `--font-sans`, `--font-mono`, `--duration-{fast,base,slow}`, `--ease-out`, and `--z-{sticky,dropdown,modal,popover,toast,tooltip}`.

Status mapping used across the app: production tag is danger, staging is warning, development is success. Connected is success, connecting is warning, error is danger.

## Components

Import from `src/ui` (`import { Button, Stack } from '../ui'`).

| Component | Notes |
| :--- | :--- |
| `Stack`, `Row`, `Spacer` | Flex layout. `gap`/`padding` take spacing steps. `Row` is horizontal and vertically centered. `grow` fills and allows shrinking. |
| `Text`, `Heading` | `size` (`2xs`..`4xl`), `tone` (`default`, `muted`, `subtle`, `brand`, `danger`, ...), `weight`, `mono`, `truncate`, `tabular`. |
| `Button` | `variant`: `primary` (one per view), `secondary`, `ghost`, `subtle`, `danger`. `size`: `xs`..`lg`. `icon`, `trailingIcon`, `loading`, `fullWidth`. |
| `IconButton` | `icon`, `label` (required: accessible name and tooltip), `variant`: `ghost`, `subtle`, `danger`, `primary`. `active` for toggles. `tooltip` placement or `false`. |
| `Input`, `Textarea` | `size`, `invalid`, `icon` (leading), `trailing`, `mono`. Forward `ref`. |
| `Field` | Wraps one control: `label`, `helper`, `error`, `required`. `orientation="horizontal"` is the settings row (text left, control right). |
| `Select` | Listbox select. `options: { value, label, description?, icon?, disabled? }[]`. Needs `aria-label` or a `Field` label. |
| `Switch`, `Checkbox` | `checked`, `onCheckedChange`, optional `label`/`description`. |
| `SegmentedControl` | Small option sets (2 to 5). Sliding selection. Needs `aria-label`. |
| `Slider` | `value`, `onChange`, `onCommit`, `min`, `max`, `step`, `trackBackground`. |
| `Tabs` | `variant="underline"` for bars (brand underline) or `"list"` for vertical nav. `iconOnly` keeps names accessible. |
| `Dialog` | `open`, `onClose`, `title`, `description`, `footer`, `size` (`sm`..`xl`), `height`, `padded`, `dismissible`, `initialFocusRef`. Handles focus trap, Escape, backdrop, and animation. |
| `ContextMenu`, `MenuItem`, `MenuSeparator`, `MenuLabel` | Pointer menus. Render `ContextMenu` conditionally with `x`, `y`, `onClose`; it closes itself on outside press, Escape, blur, and resize. `MenuItem`: `label`, `onSelect`, `icon`, `tone` (`danger`, `warning`, `success`, `muted`), `shortcut`, `checked`. |
| `Popover` | Anchored floating panel (dropdown menus). `anchorRef`, `open`, `onClose`, `placement`, `role`. |
| `Tooltip` | Wraps one element. `IconButton` already includes one. |
| `toaster` | `toaster.create({ title, description, type })` with `type` of `info`, `success`, `warning`, `error`, `loading`; also `update`, `dismiss`. |
| `Card` | Surface with `padding`, `interactive` (hover lift), `stagger`. |
| `BentoGrid`, `BentoCard` | 12-column bento layout. `colSpan`, `rowSpan`, `title`, `icon`, `action`. Collapses to two columns, then one. Cards stagger in when the grid's parent uses `staggerVariants`. |
| `Badge` | Compact status label in rows and cards (`tone`). Never above a heading. |
| `StatusDot`, `Kbd`, `Spinner`, `Divider`, `EmptyState`, `ScrollArea`, `Logo` | As named. |

## Motion

Shared values live in `src/ui/motion.ts`: `springSnappy` (controls, indicators), `springSoft` (content entering), `tweenFast` (exits, fades), `popVariants` (overlays), `riseVariants` and `staggerVariants()` (lists and grids entering), `staggerOnMount`.

- Animate `opacity` and `transform` only; never animate layout properties like `width` with CSS when a `layout` animation can do it.
- Use `layoutId` for moving selection indicators (tabs, nav rail, segmented controls).
- Lists: `AnimatePresence` with `initial={false}` so existing items do not replay on mount; new items rise in, removed items fade out.
- Keep durations short (under 300ms for UI feedback). Hover and press feedback uses CSS transitions.
- The user's motion preference is applied globally (`MotionConfig` plus `data-motion` on `:root`), so components need no special handling.

## Building a screen

- One CSS module per component (`Sidebar.module.css` next to `Sidebar.tsx`). Class names are camelCase.
- Layout with `Stack`/`Row`; component-specific styling in the module using tokens only.
- Text in the UI comes from `t()` keys in `src/i18n/en.ts` and `src/i18n/id.ts` (both locales must have the same keys).
- Keep accessible names: every icon-only control has a label, every dialog a title or `aria-label`, lists and tabs keep their roles.
- Empty lists render an `EmptyState`; loading states use `Spinner` or a muted line, not a blank panel.
