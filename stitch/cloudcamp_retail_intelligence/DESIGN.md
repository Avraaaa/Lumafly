---
name: CloudCamp Retail Intelligence
colors:
  surface: '#f8f9fb'
  surface-dim: '#d9dadc'
  surface-bright: '#f8f9fb'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f2f4f6'
  surface-container: '#eceeef'
  surface-container-high: '#e7e8ea'
  surface-container-highest: '#e1e2e4'
  on-surface: '#191c1e'
  on-surface-variant: '#454652'
  inverse-surface: '#2e3132'
  inverse-on-surface: '#f0f1f3'
  outline: '#eceef0'
  outline-variant: '#c6c5d3'
  surface-tint: '#4e56ab'
  primary: '#000000'
  on-primary: '#ffffff'
  primary-container: '#dbe1ff'
  on-primary-container: '#747cd3'
  inverse-primary: '#bdc2ff'
  secondary: '#954a00'
  on-secondary: '#ffffff'
  secondary-container: '#ffdcbe'
  on-secondary-container: '#612d00'
  tertiary: '#000000'
  on-tertiary: '#ffffff'
  tertiary-container: '#191b25'
  on-tertiary-container: '#828390'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#e0e0ff'
  primary-fixed-dim: '#bdc2ff'
  on-primary-fixed: '#010766'
  on-primary-fixed-variant: '#353e91'
  secondary-fixed: '#ffdcc6'
  secondary-fixed-dim: '#ffb785'
  on-secondary-fixed: '#301400'
  on-secondary-fixed-variant: '#723600'
  tertiary-fixed: '#e2e1f0'
  tertiary-fixed-dim: '#c6c5d4'
  on-tertiary-fixed: '#191b25'
  on-tertiary-fixed-variant: '#454652'
  background: '#f8f9fb'
  on-background: '#191c1e'
  surface-variant: '#e1e2e4'
typography:
  display-lg:
    fontFamily: Playfair Display
    fontSize: 48px
    fontWeight: '700'
    lineHeight: '1.1'
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Playfair Display
    fontSize: 32px
    fontWeight: '600'
    lineHeight: '1.2'
  headline-lg-mobile:
    fontFamily: Playfair Display
    fontSize: 28px
    fontWeight: '600'
    lineHeight: '1.2'
  headline-md:
    fontFamily: Playfair Display
    fontSize: 24px
    fontWeight: '600'
    lineHeight: '1.3'
  body-lg:
    fontFamily: IBM Plex Sans
    fontSize: 18px
    fontWeight: '400'
    lineHeight: '1.6'
  body-md:
    fontFamily: IBM Plex Sans
    fontSize: 16px
    fontWeight: '400'
    lineHeight: '1.5'
  body-sm:
    fontFamily: IBM Plex Sans
    fontSize: 14px
    fontWeight: '400'
    lineHeight: '1.5'
  label-md:
    fontFamily: IBM Plex Sans
    fontSize: 13px
    fontWeight: '500'
    lineHeight: '1.0'
    letterSpacing: 0.05em
  numeric-data:
    fontFamily: IBM Plex Sans
    fontSize: 28px
    fontWeight: '450'
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  full: 9999px
spacing:
  xs: 4px
  base: 8px
  sm: 12px
  md: 24px
  lg: 40px
  xl: 64px
  gutter: 24px
  container-max: 1280px
---

## Brand & Style
The brand personality is **Corporate Modern with an Editorial Edge**. It balances the systematic reliability of enterprise software with the sophisticated, high-end feel of a luxury publication. This "Elite Intelligence" aesthetic targets executive decision-makers who require data-heavy environments that remain legible, calm, and authoritative.

The design utilizes a **Minimalist-Modular** approach, often referred to as "Bento-style" layouts, where information is contained in crisp, outlined modules. It avoids heavy shadows in favor of structural clarity, using high-contrast typography and a restrained color palette to define hierarchy.

## Colors
The palette is anchored by a deep **Midnight Navy** (Primary), evoking stability and institutional trust. An **Energetic Orange** (Secondary) is used sparingly for "Ask AI" features and urgent calls-to-action, providing a vibrant counterpoint to the sober primary tone.

Backgrounds utilize a cool-toned off-white (#f8f9fb) to reduce eye strain, while containers use pure white (#ffffff) to create a subtle layered effect against the background. State-driven colors, like the soft orange container for warnings, help draw immediate visual attention without overwhelming the user.

## Typography
The system uses a high-contrast pairings: **Playfair Display** for headlines provides an editorial, authoritative feel, while **IBM Plex Sans** provides a technical, systematic clarity for data and UI controls.

- **Headlines:** Use Playfair Display with tight tracking for a premium "dashboard-as-a-report" aesthetic.
- **Body & Data:** Use IBM Plex Sans. For financial or metric data, always use `tabular-nums` to ensure vertical alignment in tables and KPI grids.
- **Labels:** Small caps or increased letter spacing (0.05em) should be applied to `label-md` when used for section headers or KPI titles to distinguish them from interactive text.

## Layout & Spacing
The layout follows a **Fixed-Width Adaptive Grid**. The main content area is capped at `1280px` and centered on desktop to maintain readability. 

- **Sidebar:** A fixed `256px` (64 units) sidebar houses primary navigation.
- **Bento Grid:** KPIs and "Needs Attention" items are organized in a responsive grid. On mobile, these stack or move to a 2-column layout; on desktop, they expand to a 5-column or 3-column split.
- **Rhythm:** An 8px base unit drives all spacing. Standard component padding is `24px` (md), while smaller utility elements use `12px` (sm).

## Elevation & Depth
This system relies on **Low-Contrast Outlines** and **Tonal Layering** rather than traditional shadows. Depth is achieved through:
- **Surface Tiers:** The background is `surface`, while cards and active modules are `surface-container-lowest` (pure white).
- **Borders:** All cards and containers use a 1px solid border in `#eceef0`. This creates a crisp, architectural feel.
- **Overlays:** Navigation headers use a `sticky` position with a bottom border to define the scroll plane, maintaining a flat but structured hierarchy.
- **AI Highlight:** Use secondary-colored containers or subtle tinted backgrounds to elevate AI-generated content above standard manual data.

## Shapes
The shape language is **Conservative & Professional**. 
- **Standard Corners:** Most UI components (buttons, cards, inputs) use a `4px` (0.25rem) radius. This sharp-but-not-harsh look maintains the serious, enterprise-focused tone.
- **Pill Tags:** Use `full` rounding only for status chips or badges to make them visually distinct from buttons and cards.
- **Data Visuals:** Progress bars and dividers should use slightly rounded ends (4px) to remain consistent with the container language.

## Components
- **Buttons:** Primary buttons are solid blocks of color. The "Ask AI" button uses the Secondary color (#fc820c). Ghost buttons or outlined buttons use the `outline` color for borders.
- **KPI Cards:** Minimalist blocks with a top-aligned label (uppercase) and a large, primary-colored numeric value.
- **Action Items:** Use a horizontal layout with a priority badge, a descriptive sentence, and a trailing action button.
- **Side Navigation:** Vertical list with high-contrast active states (white background for the active link against the navy sidebar). Icons are `Material Symbols Outlined`.
- **Data Tables:** Bordered, no-frills design. Headers have a subtle background tint (#f8f9fb) and use the `label-md` type style.
- **Input/Select:** Traditional boxed appearance with sharp corners (4px) and 1px borders. Use the Primary color for focus states.