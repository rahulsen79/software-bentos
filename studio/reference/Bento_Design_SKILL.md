---
name: bento-design-rules
description: Visual design spec for OTA Bento slides — tile tiers, typography, colors, layout, and tag styling. Owned by the design lead and referenced by /bento-release.
---

# Bento Design Rules

Visual specification for OTA Bento presentation slides. This skill is the single source of truth for all bento design decisions. Update it whenever the design system evolves.

## Canvas

- Dimensions: 1920×1080px
- Background: pure black (#000000)
- Padding: 48px on all sides
- Corners: sharp (0px radius) everywhere except tags

## Header

- Volvo wordmark: white, spaced caps ("V O L V O"), 16px bold, 6px letter-spacing
- Title: 32px, bold, white, -0.02em letter-spacing
- Subtitle: 14px, regular, #969696
- Spacing: 8px below logo, 4px between title and subtitle, 32px below header

## Layout Structure

Three zones side-by-side, 2px gaps between zones:

- Zone 1 — Heroes: ~40% width, 2px internal gaps
- Zone 2 — Medium: ~40% width, 2×2 grid, 2px gaps
- Zone 3 — Small: 280px fixed width, 6 stacked rows, 2px gaps

## Tier: Hero (2–3 slots)

- Position: Zone 1 — Row 1 spans full width, Row 2 has 2 half-width tiles
- Background: linear gradient at 160° using deep tones (deep blue, deep green, deep red)
- Gradient examples: #0a0f2e→#131d5c (blue), #0a1f0a→#153015 (green), #2a0a0a→#401515 (red)
- Padding: 32px, content aligned bottom-left
- Headline: 48px (row 1) / 36px (row 2), bold, white, line-height 1.1
- Subheadline: 15px, regular, #969696, line-height 1.4
- Selection criteria: flagship customer-facing features, strong visual/emotional narrative, cross-platform impact

## Tier: Medium (4 slots)

- Position: Zone 2, 2×2 grid
- Background: #171717, 1px border rgba(255,255,255,0.16)
- Padding: 32px, content bottom-left aligned
- Emoji icon: 32px at top of tile
- Headline: 24px, bold, white, -0.02em letter-spacing, line-height 1.2
- Subheadline: 13px, regular, #969696, line-height 1.4
- Selection criteria: meaningful narrower-scope features, clear emoji/icon representation, 1–2 sentence explanation

## Tier: Small (6 slots)

- Position: Zone 3, single column, equal height stacked rows
- Background: #171717, 1px border rgba(255,255,255,0.16)
- Layout: horizontal — icon container (24×24px) + label, 12px gap
- Icon: 18px emoji
- Label: 13px, semibold, white
- Padding: 12px vertical, 16px horizontal
- Selection criteria: incremental improvements, single-line description, settings/toggles/minor UX refinements

## Tag System

Shape: pill (9999px border-radius), padding 3px top/bottom, 10px left/right

Typography: 10px, semibold, uppercase, 0.06em letter-spacing, 8px gap between tags

Category colors:
- SAFETY: #FC6408 background, black text
- SUSTAINABILITY: #048220 background, white text
- CONNECTIVITY: #3354FF background, white text
- CONVENIENCE: #3354FF background (80% opacity), white text
- UX: #787878 background, black text

Platform tags (COMMON, SPA2, SPA3): transparent fill, 1px border rgba(255,255,255,0.16), text #787878

## Font Stack

1. Volvo Centum (preferred)
2. Helvetica Neue (fallback)
3. Inter (safe fallback)

Weights used: Regular (400), SemiBold (600), Bold (700)

## Design Principles

- Dense but clean — 2px gaps create visual separation without wasting space
- Typography is editorial/bold — heavier weights than typical UI
- Premium, minimal, Scandinavian — like a Volvo press release
- Purely dark-mode — no white backgrounds anywhere
- Content hierarchy through tile size, not decoration
