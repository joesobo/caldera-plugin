# Create a Caldera theme

Use this workflow when the user asks for a theme, colors, fonts, backgrounds or drawing effects in Caldera. A theme styles every diagram type. It lives in the user's theme library and leaves Mermaid source unchanged.

1. Read the user's references and choose a name. Infer a direction from the request. Ask about a reference only when it changes the result.
2. Start from [Field Notes](field-notes.css) or write a complete stylesheet. Define light and dark palettes. Choose one deliberate background treatment for each mode and keep text and controls readable.
3. Return the complete CSS in one code block and, when file output is available, a `.css` file. Tell the user to open **Custom theme**, name it, paste the sheet and choose **Apply theme**. Themes persist in that browser. The same CSS can be shared and pasted on another device.
4. When a live Caldera integration exposes theme operations, inspect its declared capabilities before using them. Verify the selected theme and unchanged source after applying. Otherwise deliver the CSS and describe what was checked. Do not claim that the theme was installed or visually verified from file creation alone.

Theme creation needs no diagram file. The local MCP diagram tools and snapshot link helper edit or transport Mermaid, so they cannot install a theme. Use this CSS workflow for themes. Keep the user's existing diagrams intact.

## CSS format

Caldera reads a flat stylesheet with its own settings blocks. These blocks declare theme data. Drawing rules use the separate selectors below. No JSON is needed.

| Block | Settings |
| --- | --- |
| `.theme` | `--font`, `--radius`, `--pattern`, `--spacing`, `--opacity`, `--motion`, `--group-dash`, `--line-width`, `--sketch` |
| `.light`, `.dark` | `--bg`, `--fg`, `--muted`, `--line`, `--surface`, `--surface-alt`, `--border`, `--node-border`, `--accent`, `--grid`, `--critical`, `--series` |
| `.ui` | `--font`, `--radius`, `--enabled` |
| `.light .ui`, `.dark .ui` | Palette settings plus `--syntax-keyword`, `--syntax-name`, `--syntax-string`, `--syntax-number`, `--syntax-operator`, `--syntax-comment` |
| `.override-pie` and other diagram kinds | Palette settings for that diagram kind |

Use hex colors. `--series` takes comma-separated colors. Fonts are `sans`, `serif`, `mono` or `hand`. Patterns are `plain`, `dots`, `grid`, `paper`, `ruled` or `aurora`. `--radius` is a number in pixels, from 0 to 32. Opacity is from 0 to 1. Boolean values are `true` and `false`. Set `.ui { --enabled: false; }` to keep Caldera's default controls.

| Drawing selector | Purpose |
| --- | --- |
| `.canvas` | Background declarations and box shadow |
| `.shape` | Shape fill, stroke and effects |
| `.text` | Label font, fill and spacing |
| `.arrow` | Connector stroke, width and dash pattern |
| `.arrowhead` | Arrowhead fill and stroke |
| `.diagram` | Whole drawing effects |
| `.editor` | Interface custom properties |

Prefix a drawing rule with `.light` or `.dark` to change one mode. For example, `.dark .shape { stroke: #9dcaa6; }`. Drawing CSS overrides palette settings. Use `.theme { --sketch: true; --font: hand; }` for Caldera's handwritten treatment.

`.editor` accepts `--bg`, `--panel`, `--fg`, `--accent`, `--muted`, `--hover`, `--border`, `--selection`, `--selection-ink`, `--font-ui`, `--ui-control-radius` and `--source-keyword`, `--source-string`, `--source-number`, `--source-name`, `--source-comment`, `--source-operator`. Use the structured `.ui` palette first when it covers the requested change.

Keep the sheet at 16 KB or less. Use flat rules and supported selectors. Caldera rejects scripts, external resources, `@` rules and nested CSS. Use a CSS gradient for a background instead of a remote image. Diagram-specific overrides need the kind identifier that Caldera supports. Check the current [theme guide](https://github.com/joesobo/caldera/blob/design/caldera-studio/docs/themes.md) before adding advanced settings.

This format is part of the Caldera Studio theme editor. A bundled editor from an earlier Caldera version may not expose **Custom theme** yet. Check the app's capabilities and use a compatible Caldera build for applying the CSS.

## Useful prompts

> Make a Caldera theme inspired by this website. Give me one CSS sheet with readable light and dark modes and restrained backgrounds.

> Make the drawing feel like pencil on grey paper, with a clean sans-serif interface. Keep my diagram source unchanged.

> Adapt this theme for Caldera. Preserve its palette, style the interface too, and explain any effect that Caldera cannot support.
