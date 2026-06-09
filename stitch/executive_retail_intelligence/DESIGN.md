---
name: Executive Retail Intelligence
colors:
  surface: '#f8f9fc'
  surface-dim: '#d8dadd'
  surface-bright: '#f8f9fc'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f2f4f6'
  surface-container: '#eceef0'
  surface-container-high: '#e7e8eb'
  surface-container-highest: '#e1e2e5'
  on-surface: '#191c1e'
  on-surface-variant: '#464651'
  inverse-surface: '#2e3133'
  inverse-on-surface: '#eff1f3'
  outline: '#767683'
  outline-variant: '#c6c5d3'
  surface-tint: '#4e56ab'
  primary: '#000000'
  on-primary: '#ffffff'
  primary-container: '#010766'
  on-primary-container: '#747cd3'
  inverse-primary: '#bdc2ff'
  secondary: '#954a00'
  on-secondary: '#ffffff'
  secondary-container: '#ff8512'
  on-secondary-container: '#612d00'
  tertiary: '#000000'
  on-tertiary: '#ffffff'
  tertiary-container: '#311300'
  on-tertiary-container: '#cf6700'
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
  tertiary-fixed: '#ffdcc7'
  tertiary-fixed-dim: '#ffb787'
  on-tertiary-fixed: '#311300'
  on-tertiary-fixed-variant: '#723600'
  background: '#f8f9fc'
  on-background: '#191c1e'
  surface-variant: '#e1e2e5'
typography:
  display-lg:
    fontFamily: Playfair Display
    fontSize: 48px
    fontWeight: '700'
    lineHeight: '1.2'
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Playfair Display
    fontSize: 32px
    fontWeight: '700'
    lineHeight: '1.3'
  headline-lg-mobile:
    fontFamily: Playfair Display
    fontSize: 24px
    fontWeight: '700'
    lineHeight: '1.3'
  headline-md:
    fontFamily: Playfair Display
    fontSize: 24px
    fontWeight: '600'
    lineHeight: '1.4'
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: '1.6'
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: '1.5'
  label-md:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '600'
    lineHeight: '1'
    letterSpacing: 0.05em
  label-sm:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: '500'
    lineHeight: '1'
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  full: 9999px
spacing:
  sidebar-width: 280px
  container-max-width: 1440px
  gutter: 24px
  margin-mobile: 16px
  margin-desktop: 40px
  stack-sm: 8px
  stack-md: 16px
  stack-lg: 32px
---

## Brand & Style
The design system is engineered for retail intelligence and executive decision-making. It balances an authoritative, editorial aesthetic with high-density data utility. The personality is professional, decisive, and sophisticated.

Drawing from **Minimalism** and **Modern Corporate** styles, the UI utilizes generous whitespace in the main canvas to offset a dense, high-contrast navigation sidebar. The aesthetic is characterized by sharp precision, rigid grid alignment, and a sophisticated interplay between high-contrast editorial typography and functional UI elements. All teals, greens, and gradients are strictly omitted to maintain a focused, high-end professional environment.

## Colors
The palette is built on a foundation of "Deep Navy" and "High-Contrast White," accented by a singular, functional "Retail Orange."

- **Deep Navy (#000666):** Used exclusively for primary structural navigation (Sidebar). It provides a heavy visual anchor.
- **Retail Orange (#fc820c):** Reserved for Primary CTAs and critical active states. It must be the most prominent color on the main canvas.
- **Admin Canvas (#f8f9fb):** A clean, cool-toned gray used for the main workspace background to distinguish it from card-based content.
- **Surface (#ffffff):** Used for all data containers, tables, and cards to provide maximum legibility and "pop" against the canvas.

## Typography
The system uses a high-contrast typographic pairing to evoke an editorial, "intelligence report" feel. 

- **Playfair Display** is used for page titles, section headers, and key data callouts. It adds an authoritative, sophisticated layer to the retail data.
- **Inter** is used for all functional UI elements, body copy, and data tables. It ensures maximum readability at small scales and maintains a clean, systematic appearance. 
- **Labels** should frequently use uppercase with slight tracking (letter spacing) to provide clear hierarchy in data-heavy views.

## Layout & Spacing
The layout follows a **Fixed-Fluid** hybrid model. A fixed-width sidebar (280px) persists on the left, while the main canvas utilizes a fluid 12-column grid with a maximum cap for ultra-wide displays.

- **Grid:** Use a 24px gutter between columns. 
- **Vertical Rhythm:** Elements are stacked in multiples of 8px. Use 32px or 40px padding for major card containers to maintain the premium, airy feel of the canvas.
- **Mobile Adaption:** On mobile, the sidebar collapses into a hidden drawer. Margins reduce to 16px, and typography scales down according to the defined mobile tokens.

## Elevation & Depth
This design system avoids heavy shadows, favoring **Tonal Layers** and **Strong Outlines** to define depth.

- **Level 0 (Canvas):** The Admin Background (#f8f9fb).
- **Level 1 (Cards):** Pure white (#ffffff) surfaces with a subtle 1px border (#eceef0). No shadow.
- **Level 2 (Popovers/Modals):** Pure white with a 1px border (#c6c5d4) and a soft, neutral 15% opacity ambient shadow for separation.
- **Interactive Depth:** Elements do not lift on hover; instead, they use subtle color shifts or border weight changes to indicate interactivity.

## Shapes
The shape language is "Soft" and professional. While the design feels structured and geometric, a small 0.25rem (4px) radius on buttons and containers prevents the UI from feeling overly aggressive or dated. 

- **Standard Radius:** 4px (Soft) for buttons, inputs, and small widgets.
- **Container Radius:** 8px (Large) for primary cards and tables.
- **Sidebar Items:** Use 4px radius for active state backgrounds to match button geometry.

## Components
### Sidebar & Navigation
- **Sidebar Container:** Background #000666. 
- **Inactive Items:** Text and icons should be #ffffff at 70% opacity. 
- **Active Item:** Background #ffffff, Text #000666. The background should have a 4px corner radius.

### Buttons
- **Primary:** Background #fc820c, Text #ffffff. Hover state #e67300.
- **Secondary:** Transparent background, Border 1px #c6c5d4, Text #191c1e.
- **Tertiary/Ghost:** No border, Text #454652.

### Input Fields & Controls
- **Inputs:** White background, 1px #eceef0 border. On focus, the border changes to #000666.
- **Checkboxes/Radios:** When active, use #fc820c.

### Cards & Tables
- **Containers:** White background, 1px border #eceef0.
- **Table Headers:** Background #f8f9fb, Text #767683 (Label-md style), 1px bottom border #c6c5d4.
- **Table Rows:** Hover state uses #f8f9fb.

### Chips & Badges
- **Status Badges:** Use a light gray background (#eceef0) with #454652 text. Avoid semantic colors (green/red) unless absolutely necessary for error states, in which case use flat, high-contrast tones.