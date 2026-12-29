---
name: bento-release
description: Turn release screenshots or feature lists into a populated REL16-format worksheet and refresh the same Bento builder plugin.
---

# Bento Release Generator

Quarterly workflow for turning a screenshot of a spreadsheet or feature list from another application into an OTA Bento presentation system. PDF and text exports are also supported; a PDF is not required.

## Workflow contract

1. The user supplies the source screenshot or feature list and identifies the release.
2. The agent translates the source into a new release worksheet, helps populate its content, and preserves the established REL16 worksheet formatting unchanged.
3. The same persistent Bento builder plugin is reused. The agent updates its release dataset when a new release is worked on; do not create a different plugin per release or turn the plugin into a live worksheet-reading interface.
4. /bento-design-rules defines the generated bento draft canvas and auto-layout, not the worksheet's format.

## Prerequisites

- Source: a screenshot of an external spreadsheet/feature list, an existing source image on the canvas, a PDF export, or a supplied feature list.
- The user specifies the target release (e.g. REL18, REL19) and/or VUSW code (e.g. VUSW2707). Infer these from supplied material when unambiguous.
- Read /bento-design-rules before generating a bento draft or updating the builder's visual behavior.
- Inspect the existing REL16 tagging worksheet before creating a new release worksheet. In the established working design, REL16 worksheet is node 2871:218 on page 2860:18344 in file lH71gZH2YrPiPZQR6MXCcr. These are reference identifiers, not a requirement for unrelated files; locate the user's supplied equivalent when necessary.

## Step 1 — Extract release items

Read the screenshot, PDF, or supplied list and locate the target release section. Extract all relevant groups, including SPA2/SPA3 In-Vehicle SW, SPA1/CMA if present, and Mobile App SW.

Capture the source's actual fields and wording: Jira Key, Business Name/Summary, Leading Solution, Status when provided; also retain group, comms priority, solution manager, feature type, source notes, market qualifiers, uncertainty and strikethrough when present. Do not invent missing Jira keys, delivery statuses, solution names, or acronym expansions. A solution manager is not a solution, comms priority is not delivery status, and a comms Hero label does not automatically assign a tile tier.

Keep original order and an index back to the source. Clearly flag cancelled, deferred, outside-release, uncertain, duplicate or internal-only items for review. Do not silently discard source entries or present deferred/outside-release items as confirmed target-release scope. Deduplicate or filter only when the source or user makes the treatment clear; preserve a record of exclusions.

Present the extracted list to the user for confirmation before proceeding, unless the user has already confirmed the source list or explicitly authorized preparing the release draft. Mark unreadable or clipped text rather than guessing.

## Step 2 — Generate headlines and subheadlines

For each extracted item, generate proposed consumer-facing copy suitable for the bento slide. This is the agent's responsibility; do not leave all content columns blank and ask the user to populate them manually.

**Headline rules:**
- Short, punchy, benefit-led — what does this mean for the driver?
- Hero tiles: max 5–6 words, emotionally resonant
- Medium tiles: max 6–8 words, clear and specific
- Small tiles: max 6–8 words, concise descriptor
- Never use internal/technical jargon (no Jira keys, no SPA2, no acronyms)
- Write in sentence case, no period at end

**Subheadline rules:**
- One sentence explaining the feature in plain language
- Hero/Medium tiles only in the bento draft (small tiles show the headline only); the worksheet may retain proposed subheadlines for candidate items before tiering
- Max ~15 words, benefit-oriented
- Tone: confident but not hyperbolic — Volvo brand voice (calm, factual, Scandinavian restraint)
- Keep benefits within the supplied facts; do not invent availability, performance or safety claims

**Tag category assignment:**
Use the canonical categories and palette from /bento-design-rules. The current categories are Safety, Sustainability, Connectivity, Convenience and UX. Map battery/charging/energy to Sustainability, ADAS/alerts to Safety, connectivity/voice/media connections to Connectivity, access/comfort/app convenience to Convenience and display/control-interface changes to UX. If the design lead changes the rules, use their updated categories rather than maintaining a competing palette here.

**Examples of good transformations:**
| Jira name | Headline | Subheadline |
|---|---|---|
| Connected Safety Pot Hole Alert | Roads that warn you | Real-time pothole alerts from connected vehicles ahead. |
| 175 kW booster charging | Full charge, faster | 175 kW booster charging gets you back on the road sooner. |
| Unlock frunk from mobile app | Open up, remotely | Unlock your frunk straight from the Volvo app. |
| Wi-Fi hotspot (subscription) | Wi-Fi on every ride | In-car hotspot keeps everyone connected on the go. |
| Easy Ingress/Egress + levelling | Step in with ease | Your car adjusts height and seat position as you approach. |

Propose meaningful icon names using the enabled Volvo icon library when available, and keep resolved component or component-set keys in the builder dataset rather than requiring the user to type keys in the worksheet. Do not substitute unrelated icons or invent library handles.

Present proposed copy beside original feature names for review. Preserve user-authored/approved edits. If feature meaning is genuinely unclear, flag that item for clarification and leave the unsupported benefit unclaimed; this must not prevent populating the other understood items.

## Step 3 — Create the tagging worksheet

Create or restore a [Release] Tagging Worksheet on the target page by reusing the REL16 worksheet's formatting. Keep its ten-column structure and order:

Source data:
- #, Jira Key, Feature Name, Solution, Status

Editable inputs:
- Tier, Headline (pre-filled with proposed copy), Subheadline (pre-filled), Tag Category (pre-filled), Icon (proposed human-readable library icon name)

Preserve the reference's background, font, header colors, column widths, padding, spacing and cell structure. Do not redesign the worksheet or add source-specific metadata as new columns. Extra metadata belongs in the retained source feature list or a separate indexed source reference, not a rigid replacement 13-column schema. Missing source fields stay blank/em dash; do not repurpose Solution or Status to hold unrelated metadata.

### Worksheet formatting safeguards

- **Background**: preserve REL16 near-black (#0A0A0A)
- **Text**: preserve reference light text; never dark text on dark backgrounds
- **Editable headers**: preserve the reference treatment; teal (#1FC5BF) distinguishes inputs where the reference uses it
- **Headline/Subheadline**: textAutoResize = HEIGHT and layoutSizingHorizontal = FILL so copy wraps inside the original cell widths
- **TIER**: preserve 115px minimum width; clipsContent = false for the selector cell
- **Rows**: horizontal auto-layout, fill worksheet width; allow only the minimum vertical growth required to contain wrapped content. Fix source-reference clipping rather than reproducing clipped copy
- **Font**: preserve reference fonts; the approved stack is Volvo Centum → Helvetica Neue → Inter
- **Font size**: preserve 11px cell content and the reference's header hierarchy

Keep or reuse the Tier Selector where available, with no automatic assignments unless authorized. Include the tier-capacity legend from /bento-design-rules (currently Hero 2–3, Medium 4, Small 6). Label proposed copy as draft once in the heading/footer, not repeatedly in every cell. Source entries retain their original index, including flagged entries, so metadata remains traceable.

## Step 4 — Create or maintain the rules reference

Use /bento-design-rules as the single source of truth for the bento draft canvas and its auto-layout. Reuse an existing rules reference when sufficient; do not duplicate it unnecessarily. If a rules canvas is needed, include:
- A card for each tier with specs and selection criteria
- The tag color palette
- The workflow: Source screenshot/list → Agent-populated worksheet → Tier assignment → Rules validation → Refresh bento draft

Do not infer new bento layout rules from the source spreadsheet or worksheet geometry.

## Step 5 — Update the same Bento builder plugin

Find the existing Bento builder plugin and update it in place. Its established identity is 1a22a855-526e-427b-a101-4df3105b1f37. Keep its name and identity; create a plugin only if none exists.

The agent prepares and supplies the current release dataset after translating/populating the worksheet: release name/code, source provenance, original items and metadata, proposed/approved headlines and subheadlines, canonical categories, icon references and any agreed tiers. Preserve source uncertainty and review notes separately from consumer copy. Use stable internal item IDs when Jira keys are unavailable.

For a new release, update this dataset in the existing plugin, leaving its interaction model and layout engine unchanged unless the user requests a tool change or /bento-design-rules has changed. Do not require a particular worksheet node ID, live page reader, exact header wording or 13-column schema for the builder to run. The worksheet is the collaborative preparation/review artifact, not a mandatory runtime interface. After worksheet edits are approved, the agent refreshes the builder dataset accordingly.

The plugin must provide:
- Scrollable list of current-release candidate items with tier buttons
- Tier cycling: unset → HERO → MEDIUM → SMALL → unset
- Counter bar showing assignments against capacity
- Refresh bento generates the draft with the current release's prepared copy and the visual/auto-layout specification from /bento-design-rules

Hero and medium tiles show prepared headlines and subheadlines; small tiles show headlines only. Title/subtitle reflect the current release, VUSW code and supplied platforms, not a previous release. Persist tier assignments scoped to release and working context so earlier releases are not overwritten or leaked into new ones. Keep deferred/outside-release items visible with review notes; require explicit inclusion rather than silently treating them as confirmed scope. Never silently truncate over-capacity assignments or invent copy for an unresolved feature.

## Step 6 — Present the system

Report what was actually prepared:
1. Tagging worksheet — REL16 format preserved, proposed copy populated for review
2. Rules reference — /bento-design-rules governs the generated draft
3. Same Bento builder plugin — current release content updated, ready for tier assignment and refresh

Distinguish draft copy and unresolved source questions from approved release facts. Invite review or tier assignment without claiming stakeholder approval.

## Notes

- Each release produces its own worksheet/source artifacts on a new page or the current page, per user preference; the builder plugin stays the same.
- Tier assignments persist in the file so collaborators share the same working state.
- Sara Jange (visual design lead) owns /bento-design-rules — check it each run for the latest visual spec.
- Generated copy is a starting point — the user or their copywriter should review and refine before finalizing.
- Screenshots are a supported primary input; do not demand PDF or live external-system access. An authenticated integration is not part of this workflow.
