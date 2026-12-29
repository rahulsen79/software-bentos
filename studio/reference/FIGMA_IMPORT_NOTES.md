# Figma reference import notes

The five source artboards are in the [Software roadmap file](https://www.figma.com/design/lH71gZH2YrPiPZQR6MXCcr/Software-roadmap). The Studio adapts their composition to its L/M/S grid rather than reproducing the original artboard layouts. Text, tags, flags, icons, images and artwork overlays remain editable separately where they were recoverable; some source artwork itself contains flattened interface text. Source nodes are recorded in each story's source details.

| Release | Source artboard | Studio stories | Notes |
|---|---|---:|---|
| 2025-Q4 | `3333:4253` | 8 | Includes recovered artwork and separate following-distance and speed-cluster overlays. Several original tiles reuse the same photograph. |
| 2026-Q2 | `3333:4467` | 8 | Includes recovered product imagery and the separate Gemini artwork. Some screenshots and album art have text baked into the original image. |
| 2026-Q3 | `3333:4580` | 11 | The grouped steering feedback and mobile-app/tire-pressure tiles are represented as separate stories, with source-group context. The source's Swedish flag is retained. |
| 2026-Q4 | `3333:4693` | 13 | Recovered photos, illustrations, source icons, and Swedish and US flags are included. |
| 2027-Q1 | `3533:4691` | 11 | Ongoing draft, not a confirmed shipment. The artwork available in the source draft is included. |

## Review before publication

- **2025-Q4:** the source layer names and visible copy disagree for the manual battery preconditioning and speed-limit stories; the battery story also has tire-pressure supporting text. The connected-safety tile is named Emergency stop in the source. Conflicting copy is retained in story context rather than asserted as confirmed.
- **2026-Q2:** Google Play, Spatial Audio and Notifications include collapsed or placeholder source text; their layer names are used as titles and the placeholder is not presented as final copy. The Wallbox & bi-charge layer displays a conflicting Connected Safety headline. Some notification and music interface layers were not separable from their text.
- **2026-Q3:** the two steering-wheel improvements share one original feedback tile and artwork. The mobile-app and tire-pressure items share a source container. Generic `CATEGORY` labels in collapsed instances are not treated as actual classifications.
- **2026-Q4:** the two steering-related stories may overlap; check their scope against the published source. The source associates a parking icon with the CarPlay tile, which is retained for comparison rather than silently replaced.
- **2027-Q1:** the profile-picker supporting copy is a placeholder in the source; it is not shown as final copy. The impairment and small stories do not expose distinct visual layers in the source metadata, so no icons or artwork were invented.

Images extracted from a source subtree can contain interface numbers, labels, or other flattened visual details. Crops, overlays, fonts, and tile proportions may differ from Figma, and incomplete or opaque component instances can hide additional metadata. Review each story against its source before treating the result as an exact historical record.
