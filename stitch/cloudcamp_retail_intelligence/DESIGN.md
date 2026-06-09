---
name: CloudCamp Retail Intelligence
colors:
  surface: '#f9f9f9'
  surface-dim: '#dadada'
  surface-bright: '#f9f9f9'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f4f3f3'
  surface-container: '#eeeeee'
  surface-container-high: '#e8e8e8'
  surface-container-highest: '#e2e2e2'
  on-surface: '#1a1c1c'
  on-surface-variant: '#444748'
  inverse-surface: '#2f3131'
  inverse-on-surface: '#f1f1f1'
  outline: '#747878'
  outline-variant: '#c4c7c7'
  surface-tint: '#5f5e5e'
  primary: '#171818'
  on-primary: '#ffffff'
  primary-container: '#2c2c2c'
  on-primary-container: '#949393'
  inverse-primary: '#c8c6c5'
  secondary: '#3d6930'
  on-secondary: '#ffffff'
  secondary-container: '#bdf1a8'
  on-secondary-container: '#426f35'
  tertiary: '#181816'
  on-tertiary: '#ffffff'
  tertiary-container: '#2d2c2a'
  on-tertiary-container: '#969390'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#e4e2e1'
  primary-fixed-dim: '#c8c6c5'
  on-primary-fixed: '#1b1c1c'
  on-primary-fixed-variant: '#474747'
  secondary-fixed: '#bdf1a8'
  secondary-fixed-dim: '#a2d48f'
  on-secondary-fixed: '#022100'
  on-secondary-fixed-variant: '#25501a'
  tertiary-fixed: '#e6e2de'
  tertiary-fixed-dim: '#c9c6c3'
  on-tertiary-fixed: '#1c1b1a'
  on-tertiary-fixed-variant: '#484644'
  background: '#f9f9f9'
  on-background: '#1a1c1c'
  surface-variant: '#e2e2e2'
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
    lineHeight: '1'
    letterSpacing: 0.05em
  numeric-data:
    fontFamily: IBM Plex Sans
    fontSize: 16px
    fontWeight: '450'
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  full: 9999px
spacing:
  base: 8px
  xs: 4px
  sm: 12px
  md: 24px
  lg: 40px
  xl: 64px
  container-max: 1280px
  gutter: 24px
---

## Brand & Style
The design system is built on the philosophy of **Editorial Utility**. It bridges the gap between high-end commerce publications and functional accounting software. The brand personality is calm, authoritative, and helpful, designed to reduce the cognitive load for SME owners managing complex retail data.

The style is rooted in **Minimalism** with an **Editorial** lens. It prioritizes white space (specifically "warm space") and high-quality typography over decorative elements. The interface should feel like a well-laid-out broadsheet newspaper or a premium inventory ledger: structured, legible, and timeless. There are no shadows, no gradients, and no unnecessary layers. Depth is achieved through purposeful color shifts and thin, disciplined borders.

## Colors
The palette is anchored by a warm off-white surface (`#FDFCFB`) to eliminate the harsh glare of pure white screens, creating a "paper-like" reading experience. 

- **Primary Canvas:** The primary text color is a soft charcoal (`#2C2C2C`), providing high contrast without the vibration of pure black.
- **Functional Accents:** Status colors are intentionally muted to ensure they don't break the editorial flow. Green is used for growth and stability, Amber for items requiring attention, and Red for critical stock or financial alerts.
- **Infrastructure:** Dividers and borders utilize a soft gray (`#E5E5E5`), acting as subtle guides rather than rigid barriers.

## Typography
This design system employs a sophisticated dual-font strategy. 

- **Display & Headlines:** Use **Playfair Display**. It provides a confident, editorial character for page titles and high-level summaries. It should be used sparingly to maintain its impact.
- **Interface & UI:** Use **IBM Plex Sans**. It is a technical, neutral typeface that excels in data-heavy environments. 
- **Tabular Data:** All metrics, prices, and IDs must use **Tabular Lining** figures (`tnum`, `lnum`) to ensure numbers align vertically in tables, facilitating quick scanning and comparison.

## Layout & Spacing
The layout follows a **Fixed-Fluid Hybrid** model. The main content container is capped at 1280px to ensure line lengths remain readable for editorial content, while sidebars and navigation panels occupy fixed widths.

- **Grid:** Use a 12-column grid for desktop with 24px gutters.
- **Rhythm:** Spacing should be generous. Use 64px (`xl`) for section separation and 24px (`md`) for internal card/component padding. 
- **Mobile:** On mobile devices, margins shrink to 16px, and multi-column tables should collapse into "card-list" views or utilize horizontal scrolling with frozen ID columns.

## Elevation & Depth
In line with the editorial aesthetic, this design system avoids shadows entirely. Depth is communicated through **Tonal Layering** and **Line Work**:

- **Surface Levels:** The base canvas is `#FDFCFB`. Secondary surfaces (like sidebars or drawers) can use a very subtle shift to `#F5F3F1`.
- **Outlines:** Instead of shadows, use 1px borders in `#E5E5E5` to define boundaries. 
- **Modals & Drawers:** When an element is "elevated" (like a side-drawer for product details), use a solid 1px border and a semi-transparent overlay on the background content rather than a drop shadow. This maintains the flat, printed-matter feel.

## Shapes
Shapes are disciplined and mostly "Soft" (`roundedness: 1`). 

- **Buttons & Inputs:** Use a 0.25rem (4px) corner radius. This is enough to feel approachable while remaining professional and structured.
- **Large Containers:** Cards and major containers may use up to 0.5rem (8px), but never more. 
- **Status Badges:** Use a pill shape (fully rounded) to differentiate them from interactive buttons or input fields.

## Components
- **Buttons:** Primary buttons are solid charcoal (`#2C2C2C`) with white text. Secondary buttons are outlined with 1px `#E5E5E5`. No gradients.
- **'Ask AI' Button:** A floating or anchored component using a distinct but muted accent (e.g., a very light tint of the primary color) with a subtle "sparkle" icon, styled as a refined assistant tool rather than a flashy toy.
- **Tables:** The core of the platform. Use generous vertical padding (16px+). Headers should be `label-md` (uppercase, tracked out). No vertical lines; only horizontal dividers in `#E5E5E5`.
- **Status Badges:** Muted background tints with dark text of the same hue (e.g., light green background with `#4A773C` text).
- **Drawers:** Prefer right-aligned drawers for "Retailer Intelligence" deep-dives (e.g., clicking a product row) to maintain context of the main list.
- **Tabs:** Use simple horizontal text tabs with a 2px bottom border on the active state. Avoid "boxed" or "pill" background tabs.
- **Inputs:** Clean, 1px bordered boxes. Labels should always be visible above the field, never as placeholder text only.