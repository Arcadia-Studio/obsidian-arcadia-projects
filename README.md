# Arcadia Projects

Arcadia Projects turns the notes you already have into a project board. Point it at a folder and it reads each note's YAML frontmatter to build a sortable table and a drag-and-drop Kanban board for free, plus premium Calendar, Gallery and Timeline views, with no separate database and no duplicate task lists. Move a card and the plugin writes the new status straight back into the note's frontmatter, so your notes stay the single source of truth.

![Arcadia Projects](docs/screenshot.png)

![Version](https://img.shields.io/badge/version-1.1.0-blue)
![Obsidian](https://img.shields.io/badge/Obsidian-1.7.2+-purple)
![License](https://img.shields.io/badge/license-MIT-green)

## Features

| Feature | Free | Premium |
| --- | :---: | :---: |
| Table view: sortable, filterable spreadsheet of your notes with frontmatter columns | Yes | Yes |
| Kanban view: drag-and-drop board grouped by a status field | Yes | Yes |
| Card move via right-click or long-press menu (works on mobile) | Yes | Yes |
| Create notes directly from the board with valid frontmatter | Yes | Yes |
| Live sync: vault edits update the views automatically | Yes | Yes |
| Text filter across titles and properties | Yes | Yes |
| Calendar view: notes on a month grid by a date property you choose, with previous, next and today buttons | | Yes |
| Gallery view: cards showing a cover property image or the note's first embedded image | | Yes |
| Timeline view: one bar per note from a start date to an end date, with day, week and month scales | | Yes |
| CSV export of the Table view's visible rows and columns | | Yes |
| Saved filter presets: save, load and delete named filter and sort combinations | | Yes |

Planned, not yet built: Portfolio view for high-level dashboards.

All views work on desktop and mobile. Without an active license, the Calendar, Gallery and Timeline tabs and the Presets and CSV buttons show a lock icon and open a short premium dialog instead.

## Installation

The Community Plugins listing is pending review. Until it is approved, install with one of these methods:

### Manual install from GitHub releases

1. Download `main.js`, `manifest.json`, and `styles.css` from the latest [GitHub release](https://github.com/Arcadia-Studio/obsidian-arcadia-projects/releases)
2. Create the folder `.obsidian/plugins/arcadia-projects/` in your vault and copy the three files into it
3. Reload Obsidian, then enable Arcadia Projects under Settings > Community plugins

### BRAT

1. Install the [BRAT](https://obsidian.md/plugins?id=obsidian42-brat) plugin from Community plugins
2. In BRAT, choose "Add beta plugin" and enter `Arcadia-Studio/obsidian-arcadia-projects`
3. Enable Arcadia Projects under Settings > Community plugins

## Quick start

1. Open Settings > Arcadia Projects and set the project folder (for example `Projects/`)
2. Give each project note a `status` frontmatter field, for example:

   ```yaml
   ---
   status: in-progress
   due: 2026-07-01
   tags:
     - client-work
   ---
   ```

3. Click the layout-dashboard ribbon icon, or run the "Open project view" command
4. Switch views with the tabs at the top of the panel, or with the "Switch to ... view" commands
5. Drag cards between Kanban columns to update a note's status. On mobile, long-press a card and pick "Move to" instead

### Premium views and tools

- **Calendar**: notes appear on the day given by the calendar date property (the date property by default). Pick another property from the dropdown in the calendar header. Click a note to open it; Ctrl or Cmd-click opens it in a new tab.
- **Gallery**: each card shows the image in the gallery cover property (`cover` by default; a vault path, `[[link]]`, `![[embed]]` or an https address), or else the first image embedded in the note.
- **Timeline**: bars run from the timeline start property (`start` by default) to the timeline end property (the date property by default). A note with only one of the two dates shows as a one-day bar.
- **CSV export**: the CSV button in the Table view writes exactly the rows and columns the table is showing (after the filter and sort) to a `.csv` file in your vault, in the CSV export folder.
- **Filter presets**: the Presets button in the Table and Gallery views saves the current filter text and sort under a name, and loads or deletes saved presets.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| Project folder | (empty) | Folder containing your project notes. Subfolders are included. |
| Status property | `status` | Frontmatter field used to group notes into Kanban columns. |
| Status values | `todo, in-progress, done` | Comma-separated list that defines the columns and their order. Notes with other values get their own column; notes without the field land in Uncategorized. |
| Date property | `due` | Frontmatter field used for due dates. |
| Default view | Table | View shown when the panel opens. Premium views fall back to Table without an active license. |
| Card display fields | `status, due, tags` | Frontmatter fields shown on Kanban and Gallery cards. |
| Calendar date property (premium) | (empty) | Field that places notes on the calendar. Empty uses the date property. |
| Gallery cover property (premium) | `cover` | Field holding a card's cover image. |
| Timeline start property (premium) | `start` | Field for the start of each timeline bar. |
| Timeline end property (premium) | (empty) | Field for the end of each timeline bar. Empty uses the date property. |
| CSV export folder (premium) | (empty) | Vault folder for CSV exports. Empty means the vault root. |
| License key | (empty) | Premium license key. Click Validate to activate. |

## Pricing

Table and Kanban, with everything else in the Free column above, are free, with no account and no license key required. Premium features need an Arcadia Projects Premium subscription from [arcadia-studio.lemonsqueezy.com](https://arcadia-studio.lemonsqueezy.com). Premium stays unlocked while the subscription is active.

To activate: Settings > Arcadia Projects > License key > Validate, or enter the key in the dialog that opens from any premium feature. Keys for other Arcadia Studio products are not accepted here.

The license check is cached for 24 hours and rechecked in the background while Obsidian is open. If the license server cannot be reached, a previously validated license stays active for a 14-day offline grace period.

## Privacy

Arcadia Projects works entirely inside your vault. The only network request the plugin itself makes is the license check, which sends just your license key to `api.lemonsqueezy.com`. No note content, file names or usage data leave your device, and there is no telemetry. Without a license key, the plugin makes no license requests at all. (If you set a gallery cover to an https image address, Obsidian loads that image from its own site, as it would in a note.)

## Support

Questions, bug reports, and feature requests: open an issue on [GitHub](https://github.com/Arcadia-Studio/obsidian-arcadia-projects/issues) or email [arcadiastudio77@gmail.com](mailto:arcadiastudio77@gmail.com).

## License

The plugin code is released under the MIT license. See [LICENSE](LICENSE).
