# NoteX — Knowledge Nexus

The approved violet/charcoal mark and wordmark were traced from the chosen logo image, cleaned and recolored into editable SVG paths. They are a close vector reconstruction, not original vector source. The Studio extension was added with outlined lettering. No fonts are bundled.

## Palette
- Violet: #7852EE (primary mark)
- Charcoal: #222222 (light-background wordmark)
- Light violet: #A882FF (dark-background mark)
- White: #FFFFFF (dark-background wordmark)
- Paper: #F8F7F4 (optional presentation background)

## Use
- Primary: logos/svg/notex-primary.svg for light surfaces.
- Dark: logos/svg/notex-dark.svg for dark surfaces.
- Black / white: single-color printing or special contexts.
- Symbol: compact placements; use the rounded-square application icon for favicon and desktop.
- Leave at least 1/4 of the symbol height in clear space around the logo. Do not stretch, rotate or add effects. Recommended minimum horizontal display width: 100 CSS px; below that use the icon.
- Import SVGs into Figma as editable paths.
- PNGs have transparent backgrounds except social preview / full-bleed icons.

## Integration
Copy the contents of web/ into apps/web/public/ in the NoteX platform repo, then add the tags in head.html to the shared head layout. Check existing PWA settings before replacing any manifest. Use desktop/notex-studio.ico for NoteX Studio (dark tile, violet edge), so it is told apart from the website installed as an app, which keeps the violet tile. Social preview: social/og-light-1200x630.png.

No changes were made to GitHub or Figma. Trademark clearance has not been performed.

## Color revision
Purple values are based on Obsidian developer documentation: https://docs.obsidian.md/Reference/CSS%20variables/Foundations/Colors . The original blue reference is included only to document the approved geometry. All production assets use the new violet palette.
