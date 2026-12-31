# AMP22

<p align="center">
  <img src="src/renderer/assets/icon.png" width="220" height="220" alt="AMP22: orange AMP signature and purple 22 over a charcoal football field" />
</p>
<p align="center">
  <strong>Synced All-22 film study and football analysis for macOS and Windows.</strong><br />
  <a href="https://github.com/apulianas/AMP22/releases/latest">Download the latest release</a>
</p>

AMP22 is a desktop app for macOS and Windows for studying NFL and college (FBS and FCS) All-22 film. It plays the sideline and end zone angles side by side, kept in sync. Jump to a play and step through its linked film frame by frame. NFL play-by-play comes from nflverse; college play-by-play comes from the free cfbfastR downloads, automatically supplemented by their NCAA-derived data.

Switch between **Film Room** and **Analysis Lab** in the toolbar. Analysis Lab works without film: compare efficiency over a game or team week range, inspect contributing plays, and export graphics and summary CSVs. NFL games can also be grouped by personnel when charting is available. The app remembers your workspace; Analysis Lab never opens or analyzes saved film automatically.

Click a play in Analysis Lab's left sidebar, then switch to **Film Room** to watch that play's linked film, including the matching offense, defense, or special-teams file in split-film mode. The active play follows you between workspaces; a play without linked film stays selected rather than jumping to another clip.

Analysis Lab opens with the selected side's key statistics, chart, and comparison table; source details, play selection, definitions, and package rules are available on demand. **Ask a question…** shows the active intelligence provider above its button. On supported Macs without a configured cloud provider, **Apple Intelligence · On device** is the default; an unavailable local model shows its setup or recovery guidance instead of redirecting to cloud settings. Windows can use a separately installed local Ollama model. You can also explicitly configure your own OpenAI or Anthropic API account on either platform, or use **Share → Copy analysis…** with an existing chat subscription. No model is bundled with AMP22.

**Study the players, not just the play result.** Capture a whole game's on-field participation and available NFL Pro/Next Gen Stats charting with the optional browser extension, then let AMP22 import the CSV automatically while you study. Find plays featuring combinations of players with live matching-play counts, team-grouped filters, and ordered on-field rosters. Supplement missing charting without overwriting FTN, retain source disagreements for review, and export participation alongside box counts, pass rushers, EPA, and other available play data for analysis in Excel—even without loading film.

[Install the optional NFL Pro extension for Chrome, Edge, or macOS Safari](#optional-nfl-pro-browser-extension). An NFL Pro subscription and permission to collect its data are required for capture; the desktop app and its other data sources work without the extension.

## Quick start

On first launch, the welcome checklist points to the main workflow. Select **NFL** or **College (FBS + FCS)**, choose a season, then search for a team and choose a game. College sources are selected automatically; there is no provider setting or account to manage. Drop in your All-22 video or click **Choose film…**. For NFL games, you can also set a film folder to see suggested files. AMP22 keeps the original video in place and analyzes it once; you can use Analysis Lab while that scan runs. Click a linked play to watch it.

Use the common filters above the play list to narrow by play type, offense, quarter, or result. **More filters** organizes detailed controls into expandable **Play situation**, **Play result**, **Pre-snap**, **Passing**, **Receiving**, **Defense**, and **Players** groups; charting groups appear when that game's data supports them, and active filters remain visible as removable chips. **⌘K** (macOS) or **Ctrl+K** (Windows) searches games and common actions. **Game library** lists games with saved or suggested film, and your last game and selected play are restored on relaunch. Bookmark plays, add private notes, and organize them into per-game playlists.

Open the **Export** menu in the toolbar and choose **Export clip…** for video, or **Export stats…** for a CSV without film. Clip export starts in **Quick export**; choose **Customize** for trimming, rewinds, overlays, player highlights, and companion reports. Social vertical, Coach cut-up, and Review packet presets provide useful starting points. **Settings** groups playback, folders and data, exports, analysis, and shortcuts; appearance, text size, and play-list width are adjustable there.

## Screenshots

### Search for a team

The team picker searches names, nicknames, and abbreviations in either league. College results also show divisions and conferences: searching `Miami` in 2024 finds both the Miami (OH) RedHawks (FBS, MAC) and the Miami Hurricanes (FBS, ACC). Search `FCS` or a conference name to narrow the college list.

![College team picker showing Miami (OH) RedHawks and Miami Hurricanes with their abbreviations, divisions, and conferences](docs/screenshots/team-search.png)

### College play-by-play analysis

In the 2024 Western Kentucky at Alabama game, **Win probability → Increase** finds 23 Alabama offensive snaps with positive WPA. **Data quality & sources** identifies cfbfastR and explains that full on-field lineups aren't available. No film was loaded.

![AMP22 Analysis Lab showing Alabama's 23 offensive snaps with positive win probability added against Western Kentucky](docs/screenshots/college-football-analysis.png)

### Automatic FCS coverage

The 2025 Cornell at Harvard game loads NCAA-derived play-by-play automatically: this view contains 73 Harvard offensive snaps. Available yardage supports the run/pass comparison, while EPA and success rate show **N/A**, not zero. **Data quality & sources** identifies the fallback and missing metrics. No film was loaded.

![AMP22 analyzing 73 Harvard offensive snaps against Cornell using automatic NCAA fallback, with missing EPA clearly marked N/A](docs/screenshots/college-football-fcs.png)

### Synced sideline and end zone

Browse color-coded plays and drive summaries while watching both angles together. The glossy toolbar wordmark blends into the UI without a black badge. Playback and frame-stepping controls are centered below the film, with speed and end-of-play behavior on the left and sync-offset controls on the right. Under them, the selected play's result comes first, followed by its charting in separate offense and defense cards. An asterisk marks personnel inferred from positions, and source disagreements appear above the cards. **Players on the field**, **Data sources**, and **Fix alignment** expand below. **Film setup** stays in the viewer's lower-right corner for changing files without a separate film-selection bar. This running-app capture uses the supplied 2026 Jaguars at Ravens single-file All-22, real play-by-play, imported NFL Pro participation, and an existing `0.03`-threshold analysis with 148 film pairs. The selected Q1 14:17 play is paused at 9.49 seconds, showing both actual pre-snap angles at Jacksonville's 27-yard line; the solid green marker just ahead of the playhead is its confirmed snap at 10.18 seconds, with the snap controls below the scrub bar. The genuine import has 148 complete player lists and 109 NGS-charted plays; the app also warns about nine source disagreements, retaining existing values.

<img src="docs/screenshots/synced-viewer.png" alt="AMP22 Film Room with actual Jaguars at Ravens All-22 at Q1 14:17: one-row toolbar with Library, Search, Export and More, both pre-snap angles, centered playback controls, a green confirmed-snap marker at 10.18 seconds, and offense and defense charting cards" />

### Snap markers and local learning

In **Film Room** or the **Customize** export preview, scrub or frame-step to the snap and choose the green **Mark snap here** button. The contrasting playhead is visible even before the first playback, distinct from the green snap marker. The confirmed snap is saved for that play and source film, shared across both cameras, and shown as a solid green timeline marker. **Go to snap** seeks both cameras without starting playback; **Clear snap** removes the confirmation and its learned example. You can mark snaps without enabling player highlights. New player highlights inherit a confirmed snap. Marking in the export preview also updates existing highlight cutoffs in that draft for both angles; the older player-highlight snap controls confirm the play's snap too. Film Room marking does not rewrite saved player tracks or their existing cutoffs.

After at least **three different confirmed plays**, a dashed blue marker shows the **expected snap** for other clips. This is a local timing estimate, not verified ball movement: it uses the median timing from the latest 60 distinct confirmed plays, preferring the same play type when enough examples exist. Corrections replace a play's example rather than adding votes. Successfully exported, manually trimmed clips with confirmed snaps also teach your usual pre-snap lead-in; the export preview uses that context when its start is trimmed. Unconfirmed guesses and trims without a confirmed snap never train the model. Estimates outside the retained range are omitted, and confirmed snaps always take precedence.

There is **no automatic video scan, extra decoder, network/model call, or inference in the playback loop**. Estimates update on play selection and relevant edits, without progress dialogs, automatic seeking, or automatic trimming. **Settings → Playback → Learn expected snap timing on this device** disables learning and estimates without hiding confirmed markers. **Forget learned snap timing**, followed by **Save**, clears the timing history but preserves confirmations.

This running-app capture shows the unconfirmed Q1 14:54 Jaguars pass from the supplied Jaguars at Ravens film after five other plays in the game were confirmed. The dashed estimate is at 5.27 seconds; the white playhead is on the actual snap at about 11.1 seconds, after a long pre-snap motion. Here the estimate is roughly 6 seconds early, so treat it as a starting point for review, not an answer. Choose the green **Mark snap here** button to confirm the real snap; it replaces the estimate and becomes a learned example.

<img src="docs/screenshots/film-snap-expected.png" width="1000" alt="Actual AMP22 Film Room on an unconfirmed Jaguars pass with a dashed expected-snap marker at 5.27 seconds, the playhead at the real snap near 11.1 seconds, and Mark snap here, Go to snap and a disabled Clear snap button" />

### Choose film in the viewer

Select **Single file** and click **Choose film…** directly in the empty video area. The setup panel also shows film analysis and its progress, then gets out of the way when the analyzed film is ready. This running-app capture uses real 2026 Bengals at Ravens play-by-play before assigning film.

![AMP22 with its film-format selector and Choose film button centered in the empty viewer, without a separate film-selection bar](docs/screenshots/film-selection.png)

### Automatic play-cut detection and missing-film alerts

AMP22 knows how many plays each game should contain, so film analysis tries several cut sensitivities and keeps the one that best matches the play-by-play. You don't need to tune a threshold for broadcasts with subtle camera changes. If more than 5% of expected plays still have no film, AMP22 says so once and offers to re-analyze automatically or review the unmatched plays.

In this running-app capture, the actual 2026 Jaguars at Ravens All-22 was previously analyzed with the fixed Standard sensitivity, so **21 of 140 expected plays (15%)** had no film. Choosing **Re-analyze automatically** selected a `0.03` threshold. That found 148 plays on film, linked **140 of 140** expected plays, and the dialog did not reappear.

![AMP22 dialog over the actual Jaguars at Ravens film reporting that 21 of 140 plays have no film, with Not now, Review unmatched plays and Re-analyze automatically buttons](docs/screenshots/film-coverage-alert.png)

### Hardware test

Computers differ a lot in how fast they decode video, and in whether their graphics hardware helps. The first time you open this version, AMP22 spends 10 to 20 seconds finding out, then analyzes film the fastest way it found. On Windows it compares the processor alone with Intel Quick Sync and NVIDIA NVDEC, or with Direct3D 11 if neither helps, which works with AMD graphics too. On Macs it compares different numbers of media engine decoders. The test runs once per computer, and on Windows once for each new graphics card, in the background, on a made-up clip. If you start an analysis right away, it waits for the test to finish.

**Every method finds the same plays.** Before using graphics hardware on a film, AMP22 checks that it scores that film's frames exactly like the processor. If it does not, or if it fails partway, the processor does that work instead.

**Settings → Analysis → Film decoding** shows the results. **Test again** repeats the test, which helps after a graphics driver or macOS update, or if other apps were busy the first time. **Processor only** turns graphics hardware off. If a test never finishes because the computer or AMP22 crashed, AMP22 does not repeat it by itself.

This running-app capture shows the actual result on a Mac with an M1 Pro.

<img src="docs/screenshots/hardware-test.png" width="640" alt="AMP22 Film decoding setting on Automatic, with hardware test results showing the Apple media engine with 12 decoders chosen at 1.4 times the speed of the processor alone" />

### First-run checklist

The one-time welcome checklist explains the main path from choosing a game to watching a linked play. Film is optional for browsing statistics, and the checklist can be dismissed permanently.

![AMP22 welcome checklist with the four first-run steps, shown over real game data before film analysis](docs/screenshots/first-run-checklist.png)

### Game library

Open **Library** from the toolbar, or **Game library** from the command palette, to see scheduled games alongside saved or suggested film. The status distinguishes suggested, analyzed, saved-but-not-analyzed, and missing film; **Analyze saved film not yet analyzed** works through the available files. This actual capture uses the 2026 Ravens schedule and files found in the configured folder.

<img src="docs/screenshots/game-library.png" width="1000" alt="AMP22 Game library with the actual 2026 Ravens schedule, suggested filenames, and analyzed or missing-film statuses" />

### Command palette

Click the search button in the toolbar, or press **⌘K** on macOS or **Ctrl+K** on Windows, to search games and common actions. Use the arrow keys to choose, **Enter** to open, or **Esc** to close. **More (⋯) → Refresh data** re-downloads the schedule and selected game's play-by-play. This running-app capture shows actual Ravens games and available AMP22 actions.

<img src="docs/screenshots/command-palette.png" width="1000" alt="AMP22 command palette listing real scheduled games and actions such as opening film, settings, and exports" />

### Split offense, defense, and special teams

Choose **Split offense / defense / ST** in the viewer's setup panel to assign three files. Offense and defense refer to the team selected above; each file contains both camera angles and aligns independently. This is the running app with real Bengals at Ravens play-by-play, before film selection—not a playback or alignment demonstration.

![AMP22 viewer-hosted split-film setup with separate Ravens offense, Ravens defense, and special-teams file pickers](docs/screenshots/split-film-setup.png)

### Filters and charting

Combine the quick offense, play-type, quarter, and result filters with advanced controls grouped by play situation and result, pre-snap, passing, receiving, defense, and players. Expand a group only when you need it; groups without applicable charting data stay hidden. Play-type buttons and every offense, quarter, result, and available advanced dropdown choice show **(N)** matching plays. Counts include search, numeric bounds, selected players, and all other active filters, but replace that control's current selection so you can preview switching choices. **Any/All** counts preview clearing just that filter. Zero-count choices stay selectable, including unavailable preset values. Counts use the full selected scope in Analysis Lab, including week ranges, not just the displayed game's play list.

Result filters are available both beside the quarter selector and under **More filters → Play result**; both dropdowns stay synchronized. Choose **Incompletions** to show passes recorded as incomplete, including recorded spikes but excluding nullified no-plays. Sacks, interceptions, and zero-yard completions are not treated as incompletions. Combine it with offense, quarter, air yards, or other filters, and save the combination as a preset.

**Clear all filters** appears beside search whenever any filter is active. It clears search, play type, offense, quarter, result, numeric bounds, advanced choices, and player tags together, and deselects the applied preset without deleting saved presets. The selected game, film links, and export selections remain unchanged.

**Ball carrier / receiver**, under **More filters → Players**, finds the plays where one player was directly involved. Choose a player, then an **Involvement**:

- **Touches** (default): carries and catches.
- **Carries**: plays credited to the player as the rusher, including scrambles, kneels, and two-point tries.
- **Catches**: completions to the player.
- **Targets**: catches plus incompletions and interceptions thrown to the player.

Being on the field or mentioned in the description, such as for a tackle or penalty, is not enough to match. Plays nullified by penalty, sacks, and kick, punt, or turnover returns do not count. Players are grouped with the selected team first and sorted by matching plays; counts follow the other active filters. The filter also works in Analysis Lab and saved presets. It uses play-by-play credits, so it needs no participation import, and it works for college games whose play-by-play names the ball carrier or receiver. College sources have no player IDs, so college players are matched by team and name. Common nicknames (Nate and Nathan), a missing Jr. or III, capitalization, and punctuation are treated as the same player, shown under the fullest spelling. If two such spellings appear for one team in the same game, AMP22 assumes they are different people and keeps them separate. Misspellings and unrelated nicknames are not merged.

<img src="docs/screenshots/ball-carrier-filter.png" width="380" alt="Running AMP22 sidebar for the 2026 Week 16 Browns at Ravens game with Justice Hill chosen under Ball carrier / receiver, Touches selected, and only the matching plays listed" />

**Add player** lists only players appearing in plays that match the other active filters: Jacksonville offense, for example, offers actual Jaguars offensive participants and Ravens defenders in that subset, not the whole game roster. Each option shows **(N plays)**: how many plays would match if you added that player alongside everyone already selected. Counts update immediately when players or other filters change, and count each play once. Players with zero matching plays are hidden from the dropdown; removing a selected player restores any newly compatible options without clearing the remaining tags.

The dropdown groups the **selected team first**, followed by the other team, even when the offense filter selects the other team. Group headers and offense choices show the actual team names, not generic team-role labels. Player names are alphabetical within each team by default; **Settings → On-field player dropdown order** also offers matching-play and position ordering.

Select players to add name tags; the play must include **all selected players together** on either side. Each tag's **×** removes just that player; removing the last tag clears the player filter. Selected tags remain visible and removable if other filters exclude their plays, rather than silently clearing a selection. This sidebar capture from the running app uses actual 2026 Jaguars at Ravens play-by-play and imported NFL Pro participation: **148 complete plays**, including **109 with NGS charting**. **Incompletions** matches **16 plays** across both offenses, with the first incomplete pass visible below the expandable filter groups. Film was not analyzed in this capture.

<img src="docs/screenshots/filters-and-charting.png" width="380" alt="Actual AMP22 Jaguars at Ravens sidebar with Incompletions selected, 16 matching plays, expandable filter groups, NFL Pro charting status, and the first incomplete-pass result" />

### Bookmarks, notes, and playlists

From a play's details, bookmark it, save a private note with optional comma-separated tags, or use the **Playlist** menu to add it to a playlist, create one with **New playlist…**, or remove it. Use the **Bookmarks** result filter to return to saved plays. **Export “name”…** in the same menu selects only that playlist's plays with linked film and opens the regular clip exporter; it does not create an export automatically. This actual running-app capture shows the controls for a selected, filmed 2026 Jaguars at Ravens play, with no export completed.

<img src="docs/screenshots/play-actions.png" width="1000" alt="Actual AMP22 play details for Lawrence to Boerkircher, with Bookmark, Add note and Playlist controls, the result, and Jaguars offense and Ravens defense charting cards" />

An earlier, genuine NFL Pro capture of 2026 Jaguars at Ravens supplies the additional charting controls below. **NGS pressure → Yes** matches **14 plays**; all 148 plays have complete player lists, and **109 plays have usable NGS charting**. This running-app screenshot uses the subscriber's schema v2 CSV, not generated charting. The capture also tags one quarterback kneel, which AMP22 excludes under its existing run/pass charting rules. Film is not loaded.

<img src="docs/screenshots/nflpro-charting.png" width="380" alt="Running AMP22 sidebar with genuine NFL Pro alignment, motion, play-action and separate NGS filters, pressure set to Yes, 14 matching plays, and 109 charted plays among 148 complete imports" />

Sources can genuinely disagree. A second subscriber capture, 2026 Week 4 Titans at Ravens, matches all **159 plays** with complete player lists and overlaps existing FTN charting. It has **29 plays with disagreements**: 23 motion, five play-action, and four alignment differences, with some on the same play. AMP22 retains every existing FTN value, adds the separate NGS fields, and exposes the alternatives in play details and both data-export layouts. This running-app capture shows a play from 2026 Week 9 Jaguars at Ravens, Q1 12:44: **FTN No retained; NFL Pro Yes** for motion. The comparison does not establish which provider is correct; no disagreement has been automatically reconciled or fabricated.

<img src="docs/screenshots/nflpro-source-disagreement.png" width="1000" alt="Actual Jaguars at Ravens play details with a highlighted disagreement: FTN records no motion and is retained, while NFL Pro records motion" />

### Reusable filter presets

At the top of **More filters**, name the current filter set and click **Save current**, then choose it from **Filter preset** in another game. Presets save search, play type, offense, quarter, result, numeric bounds, and advanced selections locally across app restarts. Offense is stored relative to the selected team or its matchup opponent, so it follows that role in another game. The UI displays the resolved team name, not the internal role. Applying a preset replaces the current filters; editing them does not change the saved snapshot. Use a new name to save a variation, or **Delete** to remove the selected preset without changing current filters.

Specific players bind a preset to the analyzed team, even when some selected players belong to the opponent. For a different analyzed team, AMP22 offers **Apply without players** or **Cancel** before changing filters. Missing player/personnel data prompts guidance to capture and import the game's NFL Pro CSV (subscription required); historical participation can also satisfy those filters. Updated captures can supplement alignment, motion, and play action, and add separate NGS filters; unavailable FTN-only fields and coverage remain missing. Unavailable preset choices remain visible and applied rather than silently broadening results, and can match after imports refresh. Plays without the required data do not match.

This refreshed running-app capture uses the real 2024 Bills at Ravens game and **Third-down passes**, an analyzed-team preset with six matching Baltimore plays. Live counts preview the other choices, and **Clear all filters** resets the current set without deleting the preset. Film is not loaded. Choose a preset again after loading another game; preset-derived current filters reset on game load so its team and data checks run afresh.

<img src="docs/screenshots/filter-presets.png" width="380" alt="Running AMP22 with the saved Third-down passes preset, Baltimore Ravens offense, Pass and 3rd down selected, live counts, Clear all filters, and six of 146 actual Bills at Ravens plays shown without film" />

### Ordered players on the field

Expand **Players on the field** below the viewer. Offense is ordered **WR, RB, FB, TE, eligible extra OL, QB, LT, LG, C, RG, RT**; defense is ordered **DE, DT, OLB, ILB, CB, safeties**. NT groups with DT and MLB with ILB, without changing their listed labels. Players within a group are ordered by jersey number. Generic or unusual listed positions remain visible rather than being guessed.

For generic offensive T/G/OL positions, AMP22 uses published nflverse depth charts to infer compatible left/right roles by **team and GSIS ID**. An asterisk, such as **LT***, marks a depth-chart estimate—not confirmed alignment on that snap. Hover over the position for its source, snapshot date, and original listed position. Modern charts use the latest snapshot on or before the game's date; older charts use the exact season, week, and game type. Equally ranked left/right assignments remain generic. Explicit source LT/LG/C/RG/RT positions are never replaced. Charts are downloaded automatically when needed, cached for offline use, and failures produce a data warning while retaining listed positions.

An eligible extra lineman appears as **OL-E** between TE and QB only when the play description explicitly reports that offensive lineman eligible, uniquely matched by jersey number, and the on-field list contains at least six linemen. A depth chart or an extra lineman alone does not establish eligibility. This running-app capture uses the actual Jaguars–Ravens Q1 10:31 play: Carson Vinson is explicitly reported eligible, while the other linemen's asterisks distinguish chart-derived sides.

<img src="docs/screenshots/on-field-personnel.png" width="1000" alt="Actual Jaguars at Ravens play details with on-field lists ordered by position, Carson Vinson shown as an explicitly eligible extra lineman between TE and QB, inferred left/right offensive-line roles marked with asterisks, and an inference legend" />

### CSV analysis without film

**Export stats** saves filtered, selected, or all game plays, with all available statistics and participation. Choose one row per play or one row per player per play. This is the actual export dialog in the running app; an independent player-row CSV was exported successfully without loading film. It does not demonstrate live NFL Pro collection.

**Defensive package** uses the same classifier and saved package rules as Analysis Lab, including **Big nickel***, **Standard nickel***, **Standard dime***, and **Rush dime*** when complete, unique eleven-player position evidence supports them. **Inferred defensive package** also records composition-based labels. The asterisk marks a listed-position estimate, not verified alignment; partial or ambiguous lists retain supplied broad packages or blank unknown values. Base and named heavy packages use short names: **3-4**, **4-3**, **Jumbo**, **Jumbo nickel**, and **32 dime**, without redundant front counts. Broad packages retain useful composition details, such as **Nickel 2-4-5** or **Dime 1-4-6**. The same formatting applies to clip-export CSV/text/PDF breakdowns.

<img src="docs/screenshots/analysis-csv-export.png" width="560" alt="Running AMP22 Export stats dialog with play scope, play or player row layout, and Save CSV controls" />

### Analysis Lab

Analysis Lab puts the selected side's summary and chart ahead of optional setup and methodology. The controls use two aligned rows: game/group/split above graphic/metric/actions. **Share** groups copying and graphic/CSV exports, while **Reload data** sits beside the scope description. Chart package names stay large and follow the app's text-size setting rather than shrinking with the window; wide heatmaps scroll horizontally. Bar charts put the play count to the left of a bold metric value, both aligned with the bar. **Data quality & sources**, **Select plays for analysis**, **Definitions & package rules**, and **Ask Analysis Lab** expand only when needed.

Choose **Analysis side** at the top of the left sidebar: the selected team's **offense** or **defense**, labeled with its actual name (for example, **Baltimore Ravens offense**). It sits alongside the Film Room filters instead of in the results toolbar. Switching sides automatically narrows the sidebar play list to that side's scored snaps in the current analysis scope; no separate possession filter is needed. Entering Analysis Lab starts with the full side unless Film Room **Multi-select** is active, an advanced filter is set, or a filter preset was applied. A Film Room multi-selection carries over as **Only selected plays**. Switching sides within Analysis Lab preserves its current filters and hidden play selections. The possession filter below Analysis side can further narrow the chosen side, including individual opponents across a week range.

Estimated package charts show one **Packages estimated from listed positions** note instead of repeating `*` on each label. Analysis Lab's tables, question results, and summary exports use the same uncluttered names. These remain composition estimates, not confirmed alignment; classification, contributing plays, and inference markers in Film Room and detailed play-data exports are unchanged.

Click a sidebar play, then **Shift-click** another to turn on **Multi-select** and select the entire visible range, including both endpoints. You do not need to enable Multi-select first. Use its checkboxes for individual plays, or expand **Select plays for analysis** for the full analysis scope and **Select all filtered plays**.

**Plays to analyze** stays visible in the top bar while the sidebar and results scroll. When plays are selected while **All filtered plays** is active, the control highlights and explains that the selection is not yet applied. Choose **Only selected plays** to study that set, or **Exclude selected plays** to remove it. Selecting plays within Analysis Lab does not automatically change this mode. Charts, statistics, evidence, and exports use your choice together with the sidebar filters and perspective. The picker still lists excluded plays so you can restore them; **Show → Selected plays** also exposes selections hidden by other filters.

Selections span the full analysis scope using game/play IDs, so matching play numbers from different weeks stay distinct. An empty selection means zero snaps in **Only selected plays**, and excludes nothing in **Exclude selected plays**. **Clear play selection** removes the checks; **Clear all filters** restores **All filtered plays** without erasing them. Selections survive data reloads and are cleared when the selected game, team, season, or week scope changes. Summary CSVs and graphics record the selection mode and count; CSVs also list selected game/play IDs. Film Room's cutup selection behavior is unchanged.

This refreshed AMP22 1.1.0 capture shows a Shift-click selection of Jacksonville's first three scored snaps in the actual 2026 Jaguars at Ravens game: two passes and a run. The highlighted top bar reports **3 selected**, while **All filtered plays** still includes all **55 Baltimore defensive snaps**. Choosing **Only selected plays** narrows this set to 3; **Exclude selected plays** leaves 52. Switching from Film Room unloaded the viewer; Analysis Lab did not reopen or analyze film.

<img src="docs/screenshots/analysis-play-selection.png" width="1000" alt="Running AMP22 Analysis Lab with three real Jaguars plays selected and a highlighted persistent play-filter control explaining that all 55 Ravens defensive snaps are still included" />

Entering Analysis Lab without an active advanced filter, applied preset, or Film Room multi-selection starts with all scored snaps for the chosen side. This real 2026 Jaguars at Ravens capture shows **55 Baltimore defensive snaps** with the selection filter left at **All filtered plays**. The image below uses a laptop-sized **1100×800** app window: statistics and readable package comparisons appear immediately, with the remaining rows available by scrolling. A Film Room multi-selection instead switches Analysis Lab to **Only selected plays**.

<img src="docs/screenshots/analysis-side-default.png" width="1000" alt="Running AMP22 Analysis Lab with all 55 Ravens defensive snaps from the actual 2026 Jaguars game and no Film Room result filter" />

Introduced in **0.6.0**, Analysis Lab compares defensive packages with run/pass efficiency, EPA, success, explosives, and conversion rates. Packages are ordered by their combined snap counts, with run and pass rows adjacent (run first). Base packages use the short names **3-4** and **4-3**, without redundant personnel counts; other broad package labels retain their composition details. Switch to a personnel matchup heatmap or half comparison, then click a graphic or table row to inspect the actual plays. The refreshed AMP22 1.1.0 capture uses actual 2026 Jaguars at Ravens play-by-play and participation: **55 Baltimore defensive scored snaps**, with yards and EPA known for all 55, summarized above the chart and table. The on-screen graphic omits the long report header and methodology block retained in saved graphics. Switching from Film Room unloaded the viewer; Analysis Lab did not reopen or analyze film.

![Result-first Analysis Lab with actual Jaguars at Ravens defensive stats, one package-estimation note, and play counts beside bar-aligned averages](docs/screenshots/analysis-lab.png)

**WRs on defense are assumed to be cornerbacks for package identification.** This applies to broad defensive packages, Analysis Lab's default and custom composition rules, and data exports. Recorded player positions remain WR; the assumption is not verified alignment. Complete, unique eleven-player lists are still required for on-field composition estimates.

This running-app capture uses real 2024 Seahawks at Falcons play-by-play and historical participation, filtered to Dee Williams's four scored defensive snaps. His recorded position is WR, counted as CB for packages: three **Nickel 4-2-5** snaps and one **Jumbo nickel*** snap. The expanded evidence shows the Q4 2:00 run for three yards. No film was loaded.

![Running AMP22 with four actual Dee Williams defensive snaps, WR treated as CB for Nickel and Jumbo nickel identification, and the contributing Jumbo nickel play expanded](docs/screenshots/analysis-lab-wr-defense.png)

**Jumbo*** identifies a complete eleven-player defense with at least four listed defensive linemen (DE/DT/NT), at least two OLBs, and no more than four defensive backs. This is a heavy-front composition estimate, not verified alignment or a field-position filter. Generic LB positions are not assumed to be OLBs; ordinary 3-4, 4-3, and nickel packages retain their classifications. Exact custom package rules take precedence in Analysis Lab. Jumbo is also available in the defensive-package sidebar filter and play-data exports.

This running-app capture uses the actual 2026 Week 9 Jaguars at Ravens game and imported NFL Pro participation, with the **Jumbo** defensive-package filter selected. The **Jumbo*** bucket contains two Baltimore defensive snaps at its 1-yard line: Q1 12:08 (incomplete pass) and Q1 11:24 (1-yard touchdown run). No film was loaded.

![Running AMP22 Analysis Lab with actual Jaguars at Ravens defensive results and two Jumbo snaps, split into one run and one pass](docs/screenshots/analysis-lab-jumbo.png)

**32 dime*** identifies three listed DL/OLB combined, **two explicit inside linebackers** (ILB/MLB), and six defensive backs. Generic LB positions do not establish an inside role, and `1-4-6` alone is not enough to assign this label. Complete, unique on-field lists are required for composition estimates; custom exact-composition rules still take precedence in Analysis Lab. Sidebar filters and play-data exports use the same classification.

This actual 2026 Jaguars at Ravens capture shows the **32 dime** filter and its one snap, Q1 2:11: an incomplete pass to Parker Washington. Calais Campbell plus OLBs Trey Hendrickson and Mike Green form the three; Roquan Smith and Trenton Simpson are the two inside linebackers. No film was loaded, so the asterisk marks listed-position inference rather than verified alignment.

![Running AMP22 Analysis Lab with the actual Jaguars at Ravens 32 dime snap and its incomplete-pass result](docs/screenshots/analysis-lab-32-dime.png)

**Jumbo nickel*** identifies **three DL, one OLB, two explicit ILB/MLB, and five DBs**: a nickel composition with one OLB replaced by a defensive lineman. Both standard nickel's three CB/two safeties and big nickel's two CB/three safeties qualify. Complete, unique eleven-player position lists are required for on-field estimates; generic LB positions do not establish inside/outside roles. This classification is shared by Analysis Lab, defensive-package filters, and exports, with exact custom rules taking precedence in Analysis Lab and exports. The Seahawks at Falcons WR-on-defense capture above demonstrates one actual Jumbo nickel snap using the WR-as-CB assumption.

**Extra offensive linemen count as tight ends for personnel packages.** One RB, one TE, and six OL is **12 (6)**; with seven OL it is **13 (7)**. The parenthesized number is the total offensive-lineman count, not the number of eligible reports. Supplied personnel counts or complete, unique eleven-player lists establish the package; Analysis Lab explains estimates in its shared note rather than on every label. These labels appear in offensive-personnel groups, splits, matchups, Summary CSV, and both play and player layouts of **Export stats**. Original player positions, explicitly reported eligibility, and QB alignment/formation charting remain unchanged.

This running-app capture uses real 2024 Bills at Ravens play-by-play and historical participation. Buffalo's **13 (6)*** package has two runs for 11 yards and one incomplete pass; the expanded run evidence shows both contributing plays, including Alec Anderson's reported-eligible snap. No film was loaded.

![Running AMP22 with actual Bills at Ravens six-lineman 13 (6) personnel, separate run and pass results, and two real rushing plays in the evidence panel](docs/screenshots/analysis-lab-extra-ol.png)

**Formation modifiers** distinguish **Wildcat** (an explicit direct snap to a listed RB/HB/FB or WR) from **Tush push** (an explicit direct snap to a listed TE, or a positive FTN **QB sneak** flag). Direct-snap descriptions must say **Direct snap to**; the recipient's position comes from participation or an unambiguous nflverse player-directory match, not whoever eventually runs or passes. FTN's `is_qb_sneak` can identify a sneak even without direct-snap wording, including an aborted snap. Ordinary rushes and short yardage alone do not establish either modifier; punt/field-goal formations and special teams are excluded. Unresolved recipients stay unclassified unless FTN positively identifies a sneak, and lookup failures are shown as warnings. **QB sneak (FTN)** is also available in data exports and selectable play-breakdown fields, preserving Yes, No, and missing values.

The modifier follows the personnel package and any extra-OL notation, for example **12 (6) Wildcat** or **12 (6) Tush push**. It appears in offensive-personnel filters, Analysis Lab groups/splits/matchups, Summary CSV, and play/player data exports. Complete direct-snap lineups may omit a listed QB; package counts still use recorded RB/TE positions. Missing counts remain **Unknown Wildcat** or **Unknown Tush push**, rather than invented personnel. QB alignment and recorded formation charting remain unchanged.

This actual 2026 Jaguars at Ravens capture shows Baltimore's **ten Wildcat snaps** (eight runs for 33 yards and two passes for −3 yards) separately from **two Mark Andrews Tush push plays**: the explicit TE direct snap at Q2 5:20 and an aborted-snap fumble at Q3 3:07 flagged by FTN as a sneak. Across both teams the game has 12 Wildcat snaps and two Tush push plays. The public 2026 participation file was unavailable and no NFL Pro capture was supplied for this screenshot, so personnel counts honestly remain Unknown; positions were resolved from nflverse's player directory. No film was loaded.

![Running AMP22 with actual 2026 Jaguars at Ravens formation modifiers, separate Unknown Wildcat and Unknown Tush push groups, and both Mark Andrews sneak plays in the evidence panel](docs/screenshots/analysis-lab-direct-snaps.png)

Returning to the 2024 Bills at Ravens game, **Analysis side → Baltimore Ravens offense** and **Group by → Offensive personnel** shows **54 scored offensive snaps**: 34 runs and 20 passes, with known personnel and EPA. The sidebar automatically shows only those Ravens offensive snaps, rather than both teams' plays. This is an actual running-app capture; no film was loaded.

![Running AMP22 with Baltimore Ravens offense selected in the left sidebar and 54 actual offensive snaps grouped by personnel](docs/screenshots/analysis-lab-offense.png)

Run/pass results use bold green **RUN** and blue **PASS** badges, matching the charts, with subtle row tints and colored edges. Scramble and sack inclusion remains explicit. Snap counts and per-metric sample sizes remain visible without automatic "small sample" warnings. This refreshed detail of the same Bills–Ravens results table shows the adjacent comparisons.

![Actual Bills at Ravens results table with green RUN and blue PASS badges, row tints, and adjacent package comparisons](docs/screenshots/analysis-lab-table.png)

This actual 2026 Jaguars at Ravens matchup heatmap compares defensive packages against offensive personnel across 55 Baltimore defensive snaps. A single note identifies the position-based package estimates. Each populated cell shows yards per play and its play count; click it to inspect the contributing plays. Empty cells are unavailable, not zero. Wide heatmaps scroll horizontally to keep labels readable.

![Actual Jaguars at Ravens personnel matchup heatmap with one estimation note, yards per play, play counts, and unavailable combinations](docs/screenshots/analysis-lab-heatmap.png)

### On-device Analysis Lab questions

This running-app capture uses real Apple Intelligence and the actual 2026 Jaguars at Ravens data. The question compares yards per play across **55 Baltimore defensive snaps**: **26 passes at 9.31 YPP** and **29 runs at 2.69 YPP**, calculated by AMP22 rather than generated by the model. The on-device provider, interpreted query, play counts, and contributing results remain visible. No cloud provider or film was used.

![Running AMP22 with Apple Intelligence on device and locally computed Jaguars at Ravens run/pass results, play counts, and query provenance](docs/screenshots/analysis-lab-questions.png)

Player-presence questions compare the same cohort with and without one named player. This actual Apple-model capture uses **2024 Bengals at Ravens** participation data, not inferred absences or simulated results: **39 defensive snaps with Kyle Hamilton and 36 confirmed without**, with no unknown-participation snaps. The interpreted query identifies the player, each group's snaps remain inspectable, and the expanded **All computed metrics** table includes separate denominators.

![Actual AMP22 comparing Baltimore defensive performance with and without Kyle Hamilton using recorded participation, with sample sizes, presence coverage and all locally computed metrics](docs/screenshots/analysis-player-presence.png)

### Optional cloud accounts and external-chat export

The actual running-app cloud configuration dialog is shown **without a connected account or API key**. It explains separate API billing, encrypted credentials, per-request confirmation and immediate provider saves. This is a setup capture, not a demonstration of successful cloud inference.

<img src="docs/screenshots/cloud-question-settings.png" width="820" alt="Actual AMP22 cloud provider settings with OpenAI selected, no saved API key, disabled connection checking and explicit billing, encryption and Keychain guidance" />

The external-chat preview below contains the same game's **actual computed defensive-package/run-pass table**, including metric samples. It is scrolled to the aggregate CSV rows; the full text also contains scope, definitions and source caveats. Nothing has been copied or transmitted in this capture. This manual workflow works with an existing chat subscription without integrating its login into AMP22.

<img src="docs/screenshots/analysis-chat-export.png" width="820" alt="Actual AMP22 external-chat preview with real Bills at Ravens computed aggregates, an optional question, clipboard privacy guidance and explicit Copy text and Save TXT actions" />

### Multi-play clip export

**Space** (or your configured Play / pause shortcut) toggles the visible video in Film Room and the **Customize** preview, including after scrubbing or using a snap button. In Customize, text/number fields, selectors, and checkboxes keep their normal keyboard behavior. During preview scrubbing, completed frames appear as you drag rather than waiting for release; intermediate seek requests are coalesced, and the final position still uses precise seeking. The playhead follows your cursor immediately without jumping back to an older decoded frame.

Export selected plays as sideline, end zone, stacked portrait, or all sideline followed by all end zone (and the reverse) in one video. Clip export opens in **Quick export**; choose **Customize** for trimming, play information, and player highlighting in **one live video preview**. Drag the **Start** and **End** handles above the original clip's scrub bar to trim both cameras together. Each handle supports arrow-key, one-frame adjustments: Start previews the first retained frame; End previews the last retained frame before the exclusive end boundary. Handles cannot cross, and exported clips start and end on the same frames the handles preview. Numeric seconds and the current-frame buttons remain available. Scrub or step through the original timeline, move the play card, and review player tracks without switching video views. Removed portions stay visible in red; playback and overlays use only the retained range. Editing sections scroll beside the preview; play information applies to all selected plays, while trims apply to the selected play and highlights to its selected camera. Team/saved themes, custom colors and opacity, named positions, clean exports, and CSV/plain-text/PDF breakdowns remain available.

**Duration suggestions** learn on this device from manually trimmed clips only after a successful video export. After three examples, AMP22 suggests the median of the most recent 30 durations per camera (for example, around 7–8 seconds if that is how you edit). **Use suggested duration** keeps the selected play's start and adjusts its end, limited to available film; nothing changes automatically, and the suggestion does not detect the snap or guarantee the whole play is included. Review the preview before exporting. Unedited clips, cancelled/failed exports, repeated exports of the same draft play, and accepted suggestions without further manual editing do not train the history. Uncheck **Learn duration from my exported trims on this device** to stop collection and suggestions, or choose **Forget learned durations** to clear the history. No film or editing history is sent to an AI service.

This running-app capture shows **Customize** for the 2026 Jaguars at Ravens Q1 14:17 play, Lawrence to Boerkircher for 52 yards, before any trimming. The green marker on the timeline is the confirmed snap at 10.18 seconds; nothing has been exported.

<img src="docs/screenshots/clip-export.png" width="1000" alt="Actual AMP22 Customize export preview for Jaguars at Ravens Q1 14:17, with camera and preset choices above a large film preview, Start and End handles, a confirmed-snap marker, and trim controls" />

**Rewinds** replay a moment inside a play export. Move the playhead and choose **◀◀ Add rewind here**: the clip plays forward to that frame, runs in reverse for **2.5 seconds** (or back to the start of the play, whichever is shorter) at **2×**, then plays forward again from the rewound point, so the rewound footage is shown a second time. Each rewind adds a numbered, colored marker above the timeline, like the green snap marker, and a matching colored band under the scrubber shows how far back it reaches. Rewinds can overlap, and each additional one gets its own color. Click a marker (or press Enter on it) to open its editor: change the **Length** (up to 6 seconds or the start of the play) and **Speed** (0.5×–4×), or **Delete** the rewind; **Esc** closes only the editor, not the export dialog. A play can have up to six rewinds. Each fires once, and the preview status shows the added time, for example “12.00 seconds retained, plus 8.76s of rewind.”

Rewinds are part of the current export draft, like trims, and are not saved with the play. They are timed from the trimmed start, a rewind that falls outside the trimmed range is shown dimmed and ignored, and a length that would reach before the trimmed start is shortened. They apply with every layout, with clean exports, and with player highlights, which follow the footage backward. The play-information card still follows the output's own timeline, so it appears over the opening seconds rather than replaying. The live preview steps the video in reverse, so it is choppier than the export and silent; the exported MP4 is smooth, with reversed audio at the chosen speed. Exporting a rewind needs more memory while encoding (about 1.5 GB for a few seconds at 1080p), so keep rewinds short on very constrained machines.

This running-app capture of the Q1 14:17 Jaguars play shows three rewind markers, each with a matching band below the scrubber. The second marker's editor is open: 2.5 seconds of footage plays backward at 2×, then replays forward, adding 3.75 seconds to the export.

<img src="docs/screenshots/rewind-editor.png" width="1000" alt="Actual AMP22 Customize export preview for Jaguars at Ravens Q1 14:17 with three numbered, colored rewind markers above the timeline, colored bands below the scrubber showing how far back each rewind reaches, and the second rewind's editor open with Length, Speed, and Delete controls" />

### Overlay theme examples

These examples use AMP22's actual overlay renderer with a simulated field and illustrative play, not game film. Ravens, Chiefs, Eagles, and Bengals presets use dark team-colored panels with contrasting text. The custom light theme and 40%-opacity Ravens example demonstrate editable colors and transparency; text remains opaque and outlined.

<img src="docs/screenshots/overlay-themes.png" width="1000" alt="Six AMP22 overlay examples on simulated turf: Ravens, Chiefs, Eagles, Bengals, a custom ice-and-orange theme, and Ravens at 40 percent background opacity" />

### Selected-clip player highlights

Choose **Edit on video → Place / correct highlighted player** and expand **Player highlight** to place a translucent circle, optionally with a manually assigned name and available headshot. Choose **Through the play** or **Before the snap only**. Player overlays default to **Match play information**, but can independently use any team/saved theme, custom background/accent, and opacity. This actual running-app capture follows Ravens #44 Marlon Humphrey 14 seconds from the original start of the supplied Jaguars at Ravens Q1 14:17 sideline clip, with **1.25 seconds removed from the start** and **2.5 from the end** shown in red. The solid green timeline marker is the play's confirmed snap at 10.68 seconds. His player label uses the Baltimore Ravens player theme at 77% background opacity, independently of the play information. The saved assisted track covers roughly 18 seconds, not the entire play; it is not automatic player identification or a verified uninterrupted trajectory.

<img src="docs/screenshots/player-highlights.png" width="1000" alt="Actual unified AMP22 preview following Marlon Humphrey with a named player label, trim handles, a green confirmed-snap marker, and player display, identity, theme and opacity controls in a scrolling channel beside the same video" />

Clicking the player starts background analysis immediately. This actual pre-snap capture reruns tracking from Humphrey's saved position 1.5 seconds into the original clip, just after the start trim, showing the progress bar and cancellation control while the preview remains usable. Export waits until tracking finishes or is cancelled, unless you choose **Clean export**. A newly placed circle is only a starting marker until analysis finishes. Closing the clip-export dialog does not discard the background result.

<img src="docs/screenshots/player-highlights-tracking.png" width="1000" alt="Actual AMP22 Jaguars at Ravens highlight preview with background tracking progress, a Cancel tracking button, and enabled preview playback and timeline controls" />

### PDF play breakdown

PDF writeups include available player headshots alongside each play, including when the accompanying video uses **Clean export** or zero overlay duration. This is the first page of an actual two-play PDF exported from the running app with the supplied Bengals at Ravens film, showing Derrick Henry's headshot and real play-by-play and charting.

<img src="docs/screenshots/pdf-play-breakdown.png" width="640" alt="First page of an actual AMP22 PDF export, with a Derrick Henry headshot, one-yard rushing writeup, team colors, and available advanced statistics" />

### Settings and shortcuts

Settings opens with a sidebar on the left and only the selected section on the right. Open it with **More (⋯) → Settings…** in the toolbar, **AMP22 → Settings…** on macOS or **Help → Settings…** on Windows, or `Cmd+,` / `Ctrl+,`. In the sidebar, the up and down arrow keys move between sections:

- **General**: default NFL team, theme, text size, play list width, and on-field player order.
- **Playback**: end-of-play behavior, jump size, slow-motion speeds, skipping plays without film, and snap learning.
- **Film & data**: film folder, automatic analysis, and the participation CSV folder.
- **Analysis**: play-cut detection, film decoding and the hardware test, key-play definitions, and cloud question providers.
- **Export**: clip and play-breakdown defaults.
- **Shortcuts**: keyboard shortcuts.
- **About**: the installed version and update check.

**Save** applies changes from every section, and **Cancel** discards them. **Restore all defaults** resets every section except your two folders and saved filter presets, and takes effect when you save.

<img src="docs/screenshots/settings-navigation.png" width="880" alt="AMP22 Settings with a sidebar of seven sections and General selected, showing team, appearance, and player-order controls" />

**On-field player order** offers **Alphabetical** (default), **Most matching plays first**, or **Position, then most matching plays** within each team group. Play counts sort highest first and update with active filters and selected players; ties are alphabetical. Position sorting follows the offensive and defensive position sequences described above, with specialists and unknown positions last. Compatible depth-chart estimates appear with an asterisk; a player's reported-eligible snap does not turn eligibility into their overall dropdown position. Saving applies the order immediately and preserves it across restarts without changing selections or reanalyzing film. This crop from the running app shows the default alphabetical preference.

<img src="docs/screenshots/player-filter-order.png" width="640" alt="Running AMP22 Settings with Alphabetical selected for On-field player order and help explaining analyzed-team-first grouping and live matching-play counts" />

Customize playback, clip-start trimming, overlay duration, and play-breakdown defaults, including the report format, whether advanced statistics are enabled, and exactly which fields to include. This running-app capture shows the **Export** section with **Customize advanced fields** open.

<img src="docs/screenshots/settings.png" width="880" alt="Running AMP22 Settings with Export selected, showing play-breakdown defaults and the list of selectable advanced fields" />

### Update notifications

See the latest published release notes before opening the download page. This is the running app checking a real GitHub release; installation remains manual.

<img src="docs/screenshots/update-notification.png" width="800" alt="AMP22 update prompt showing the installed and available versions, published release notes, Later, and Open download page" />

## Features

- **Analysis Lab.** A film-independent workspace for one game or a completed-game week range for the selected team and season. Choose offense or defense, compare all snaps or halves, and break them down by run/pass or half. NFL games can also group by defensive package, offensive personnel, matchup, pass-rusher count, or exact defensive lineup, and split by personnel, motion, or play action when data is available. Tables show snaps, usage, yards, YPP, offensive EPA/play, offensive success rate, explosive rate, and third/fourth-down conversion rate with each metric's sample size. Efficiency bars, half comparisons, and the NFL personnel heatmap export as PNG/SVG; Summary CSV includes every group and definitions. Click a chart or table row for play evidence and a play CSV. Custom NFL package rules distinguish big nickel, standard nickel, standard dime, and rush dime when listed positions support them; ambiguous or partial lists retain broad supplied packages or Unknown. Rules and the workspace preference are saved locally.
- **Optional analytics questions.** Ask for computed efficiency comparisons using Apple's system model on supported Macs, an independently installed local Ollama model on Windows, or an explicitly configured OpenAI/Anthropic API provider on either platform. AMP22 interprets questions into bounded queries, calculates the results itself, and exposes the query, sample sizes and contributing plays. Cloud requests require confirmation of the exact payload, use OS-protected encrypted API keys and display reported token usage. No automatic cloud fallback or bundled model; setup guidance stays visible, while the question form appears only when a supported local model or explicitly configured cloud provider is available.
- **Copy analysis for external chat.** Preview the current computed table, scope, filters, selection provenance, sources and definitions, then copy text or save a TXT for an existing ChatGPT/Claude subscription. This manual export requires no model or API key, never sends data itself, and does not include raw play rows or film.
- **Two synced angles.** Each A22 file contains sideline followed by end zone for each play. The app finds the cuts, pairs the angles, and plays them together on one clock. Use **Single file** for continuous full-game film, or **Split offense / defense / ST** for separate offense, defense, and special-teams files. In split mode, offense means the selected team's offense and defense means that team defending; the special-teams file covers kicks and returns by either team. Each file aligns independently, and selecting a play switches both viewers to the appropriate source. You can load only the files you have; the other plays remain unlinked. File choices and corrections are remembered per game and team perspective, separately from single-file film. The layout switches between side-by-side and stacked depending on the window shape.
- **Multi-monitor viewing.** After film analysis, click **Pop out** on either angle to open it in a separate window. Drag that window to another display and maximize it or click **Fullscreen**. The remaining angle fills the main viewer. Playback, seeking, frame stepping, speed changes, sync offsets, and play navigation still use the same controls and clock; keyboard shortcuts also work in the pop-out. Click **Return angle** in either window, or close the pop-out, to restore the two-angle layout. One angle can be detached at a time.
- **Play-by-play navigation.** Pick a league, season, team, and game. The initial NFL view defaults to the current season, Ravens, and most recently completed game. The team picker searches as you type, with conference names on college results. The app remembers the last game in each league. Plays are color-coded:
  - **Run** is green, **pass** is blue, **special teams** is purple, and **no play** (penalty) is gray.
  - **Key plays** get a gold edge and badges: INT, FUM, TOD (turnover on downs), TD, FG, SAF, 2PT, BIG (run ≥ 10 or pass ≥ 20 yards), 4TH (4th-down conversion), and optionally SACK.
  - **Negative plays** get a red edge and a SACK or LOSS badge. These are sacks, plus runs and completions that lose 3 or more yards.
  - You can change the key-play and negative-play definitions in Settings.
  - Plays are grouped by drive. Each drive has a header showing the team, number of plays, yards, time of possession, and result.
  - Each play shows a box-score line first, for example `T.Huntley → Z.Flowers +48 TD`, with the full play description below it in smaller text.
  - The list can be searched and filtered by play type (run, pass, special teams), offense, quarter, and result. Result filters: key, negative, sacks, incompletions, turnovers, scores, big plays, first downs, penalties, bookmarks. The quarter list includes OT only when the game went to overtime.
  - Under **More filters → Receiving**, enter an inclusive minimum (`Air yards ≥`) and/or maximum (`Air yards ≤`). Leave either field blank for no limit; zero and negative bounds are supported. These filters combine with the other controls, and plays stay in game order with drive headers. Collapsing the section keeps its filters applied and active chips show the selected bounds; clear both fields to remove the air-yards filter. Plays without air yards (such as sacks and runs) are excluded only while a bound is set, not treated as zero.
  - Air yards measure pass depth from the line of scrimmage, excluding yards after catch; throws behind the line have negative values. Available values appear beside the play result, including on incomplete and intercepted passes. Historical coverage varies. Previously downloaded play-by-play is reprocessed automatically to include air yards.
  - **More filters → Play result** has inclusive **Yards gained** bounds (runs and passes only; kickoffs, punts, and no-plays are excluded while a bound is set). **Play situation** has **Yards to go** bounds and a **Down** selector. Active chips show the applied bounds and selections.
  - **College filters.** FBS and FCS teams share one searchable picker. AMP22 combines published schedules, prefers enriched ESPN-derived play-by-play, and uses the NCAA feed automatically when that game has no usable ESPN-derived data. In **Play situation**, filter by **Red zone**, or by whether the offense's expected points (EPA) or win probability (WPA) increased, decreased, or stayed the same on a scrimmage snap. Play details show EPA and WPA when available; college stats CSVs include WPA in percentage points. NCAA fallback does not provide EPA/WPA; missing values stay blank or **N/A** and do not match metric filters. Sources and coverage notices appear in Analysis Lab's **Data quality & sources**. College data includes players credited in the play-by-play where available, not complete on-field participation, personnel, or NFL-style charting. NCAA overtime drive summaries without individual snaps are omitted with a notice rather than presented as plays.
  - **Saved filter presets.** **More filters → Filter preset** applies a named snapshot of all current filters, including the search and controls above the advanced section. Enter a new preset name and click **Save current** to keep one across games and app restarts. Offense selections display team names while their saved roles adapt to each matchup. Presets containing player selections are marked with the selected team's abbreviation; another team requires **Apply without players** or **Cancel**. Missing participation produces NFL Pro import guidance, while unavailable preset choices remain applied and removable. Choose a preset again after loading a game. **Delete** removes the saved preset, not current filters.
  - **Personnel and charting.** When nflverse or an imported NFL Pro capture has advanced data for the game, applicable controls appear in **Pre-snap**, **Passing**, and **Defense** groups under **More filters**. Filters with data for the loaded game are shown, along with any unavailable choices retained from an applied preset, and all apply to runs and passes only:
    - From [FTN charting](https://github.com/nflverse/nflverse-data/releases/tag/ftn_charting) (2022 onward, updated during the season): QB alignment (shotgun, under center, pistol), backfield count, box count, motion, play action, RPO, screen, no-huddle, and, on dropbacks, pass rushers and blitzers.
    - From [participation data](https://github.com/nflverse/nflverse-data/releases/tag/pbp_participation) (2016 onward, published after each season ends, so not available for the current season): offensive personnel (RB count then TE count, e.g. `11`, `12`, `21`), defensive package, formation (before 2023), coverage (Cover 0/1/2/3/4/6/9, 2-Man…), and man/zone.
    - From an updated **NFL Pro CSV capture**: QB alignment (including pistol), motion, and play action fill missing existing values. Separate **NGS blitz**, **NGS pressure**, **NGS box**, and **NGS personnel** filters retain NFL Pro's boolean flags and categorical groupings rather than inventing exact counts or defensive fronts. Missing filter membership remains unknown, not **No**. These fields are applied only to scrimmage plays.
    - **Source priority and disagreements.** FTN stays authoritative where present, followed by existing historical participation data; NFL Pro fills remaining gaps. Every effective charting field has source metadata. Comparable values that differ produce a persistent data warning and a highlighted line in the play details showing the retained value and the NFL Pro alternative. Both sources and capture provenance are retained in **Export stats** and selectable advanced report fields. Disagreement can reflect different charting definitions, not necessarily an incorrect source. NGS box categories and blitz flags intentionally remain separate from FTN box/rusher/blitzer counts; NGS Base/Nickel/Dime remains separate from a charted or position-inferred defensive package.
    - Defensive packages are derived from the number of defensive backs: four DBs are labelled by their front (`4-3`, `3-4`), five are **Nickel**, six **Dime**, seven or more **Quarter**, and three or fewer **Goal line**. Each label also shows the DL-LB-DB count (for example `Nickel 2-4-5`).
    - Play rows show personnel as `12 v Nickel`. The play details below the video list every personnel and charting tag, and **Players on the field** lists both sides' players in position order (jersey numbers from 2023 onward). Compatible depth-chart left/right offensive-line estimates are marked with an asterisk, with source/date tooltips; ambiguous positions remain generic. Explicitly reported eligible extra linemen appear between TE and QB. Search also matches these tags, for example `nickel` or `play action`.
    - Each season's files (about 10–50 MB) are downloaded once and cached for offline use.
  - **Local NFL Pro participation imports (experimental).** The optional WebExtension's **Capture game & save CSV** button fetches the game's unfiltered NFL Pro playlist and participation for every returned play, then automatically requests the CSV download. No manual play navigation or separate export click is required. AMP22 checks `nflpro-*.csv` in your Downloads folder by default, imports matching plays when loading a game, and watches for new files while running. A persistent sidebar indicator shows imported-play counts across the entire open game, complete/partial counts, and the last automatic update or check; filtering does not change these counts. Updates preserve the current play, selections, and loaded film. No manual refresh is required. Choose another folder or disable imports in **Settings → Film & data → Participation CSV folder**. It verifies game metadata and play situations, never joins by list order, and reports invalid files, ambiguous matches, and unavailable folder watching in the indicator. Historical participation and FTN charting remain available; partial imports do not displace complete historical sides, and more complete captures are preferred over partial ones. Imported participation is labelled complete or partial per play; this is not a whole-game coverage claim.
  - **Player filtering and inferred personnel.** **More filters → Players → On-field players** supports multiple players as removable name tags. Only plays with all selected player IDs on the field together match, across either side—not just the passer, receiver, or players mentioned in the description. Choose **Add player…** to add another, or use a tag's **×** to remove that player. Options follow all other active filters, using actual snap participation rather than a roster's listed offensive/defensive positions. Each option's **(N plays)** count predicts the combined result of adding that player; counts and available options update when selected players or other filters change. Candidates with zero matching plays are hidden and reappear when compatible again. An empty subset disables the picker with an explicit message; existing tags stay removable and are not silently cleared. Removing all tags restores unrestricted player matching. Player selections survive participation refreshes while those players remain available in the game, and filtered CSV exports use the same combined filter. Search also matches on-field names, positions, and jersey numbers. To find only a player's own carries, catches, or targets, use **Ball carrier / receiver** in the same group. Complete eleven-player sides with known positions can supply missing offensive personnel or defensive package labels. An asterisk and detail tag identify inferred values; listed positions do not establish actual alignment. Supplied offensive personnel is retained. Complete defensive composition can refine a broad label to Jumbo, Jumbo nickel, or 32 dime; Analysis Lab and exports also apply detailed nickel/dime and custom package rules. Inferred values are exported separately, and source CSVs are never modified.
- **Game library and command palette.** The library lists scheduled games for the selected team, with saved or suggested film, analysis status, and an action to analyze saved film that is not yet analyzed. The command palette opens with **⌘K** (macOS) or **Ctrl+K** (Windows) and searches games and common actions with arrow-key and Enter navigation.
- **Bookmarks, private notes, and playlists.** Save a bookmark, note, or tags on a play and organize plays into named per-game playlists. The **Bookmarks** result filter finds saved plays; The **Playlist** menu exports linked plays to the standard clip exporter, where you can review them before exporting. Unlinked plays remain saved but are not included in a film export.
- **Independent analysis CSV.** **Export stats** works without film and exports filtered, selected, or all plays in game order. Every available advanced field is included, regardless of clip-export report preferences. **One row per play** includes parallel semicolon-separated player lists; **One row per player per play** includes individual player identity, team, side, original position, and jersey number alongside repeated play statistics. Depth-chart position estimates, their sources and snapshot dates, and explicitly reported eligibility are separate fields; original positions are never overwritten. An empty **Reported eligible** field means not identified, not confirmed ineligible. Both layouts include game and play IDs and available participation provenance and inference fields. Plays without participation retain a blank-player row. Missing statistics stay blank, while zero and **No** remain distinct. When importing college CSVs into a spreadsheet, set **Game play ID** to text to preserve long IDs.
- **Frame-accurate controls.** Step 1 frame or N frames at a time (N defaults to 10 and is configurable). You can also move to the next or previous play, restart the play, and change to slow-motion speeds. At the end of a play the app can stop, auto-advance, or loop.
- **Clip export.** Click a play and then **Export → Export clip…** to export its sideline angle, end zone angle, or both. Shift-click another play to select the visible plays in between, or turn on **Multi-select** to choose individual plays. Checkboxes are hidden during normal single-play browsing. Selected plays are joined into one MP4 in game order, even when selected out of order. Both angles are stacked in a 1080×1920 (9:16) portrait video; the original layout places the play's clock, down/distance, box-score result, badges, and description below, without camera-angle labels over the footage. Single-angle exports are 1920×1080 with a compact result card. Choose a corner preset or drag the card on the export preview, save named locations, and make any location your default. Custom and corner positions use a compact card over centered footage in portrait output. **All sideline, then all end zone** and **All end zone, then all sideline** produce one 1920×1080 MP4, with all selected plays in game order within each angle block. In **Customize**, trim starts and ends independently per play using decimal seconds or the current frame. The shared original-length timeline marks removed footage in red; preview playback and exports use only the retained range. Overlay duration is configurable for every layout, measured from each trimmed clip start. Settings remembers the user's start-trim and overlay defaults locally; end trim starts at zero. Optional rewinds replay a moment in reverse before continuing. Exports otherwise use normal speed and saved sync offsets, with audio from the selected angle (sideline for stacked portrait). Film Room playback and original film are never modified.
- **On-demand player highlights (assisted).** Add one translucent circle per play and camera angle, with an optional name/headshot, using the existing selected-team or saved export theme. Click a player's torso to start background tracking with a progress bar; preview, edit, switch clips, or close the export dialog while it runs. Choose through-play or pre-snap-only visibility. Nothing is tracked at import or initial film analysis: computation runs only after clicking a player in the selected clip and angle, or explicitly rerunning **Track from this frame**. Several manually marked offensive targets can supply a conservative, editable snap suggestion. This is local feature-flow/color-assisted motion analysis on macOS and Windows, not automatic player recognition, an all-player detector, or an Analysis Lab AI/cloud request. Clean exports omit every highlight.
- **Ordered play breakdowns.** The clip-export dialog can save a **CSV spreadsheet**, **plain text**, or **PDF** alongside the video, with one entry per video clip in exactly the same order—including exports spanning split files. Grouped-angle exports repeat the selected plays for the second angle block. Reports identify the matchup and include each play's clip number, game play ID, quarter/clock, offense/defense, play type, down/distance, field position, yards, result, and description. PDFs use the selected team's colors, team-colored play cards, a run/pass/special-teams summary, and page numbers. **Include advanced statistics** adds the fields selected in Settings: air yards, personnel/packages, formation, QB alignment, backfield/box counts, motion, play action, RPO, screen, no-huddle, pass rushers/blitzers, coverage, and man/zone. Missing data stays blank in CSV and is marked **Not available** in text/PDF; zero and **No** remain distinct from missing values. The default is **CSV without advanced statistics**. Settings lets you customize the format, advanced-statistics default, and individual fields; clip export lets you override the format and toggle advanced statistics for the current export or choose **No breakdown**.
- **Update notifications.** Installed macOS and Windows builds check GitHub for a newer stable release at startup. The prompt shows your version, the latest version, and its published changelog. **Open download page** opens that release in your browser; choose the macOS DMG or Windows installer and install it manually. **Later** suppresses startup prompts for that version, but the **Update available** button stays accessible and newer versions can notify again. If playback, export, or another dialog is active, the button appears without interrupting your work. **Settings → About → Check for updates…** always lets you check again, including in development builds. Network failures are shown in Settings and can be retried.

## Getting started

For packaged releases, choose the **arm64 DMG** for Apple Silicon Macs (M-series), the **x64 DMG** for Intel Macs, or the **Windows installer**. Each installer includes the video-processing tools it needs. Apple Silicon builds include native arm64 versions of the app, FFmpeg, and FFprobe and do not require Rosetta 2. Intel builds run both helpers natively.

### macOS installation

1. Download the correct DMG from the [official AMP22 GitHub release](https://github.com/apulianas/AMP22/releases/latest): **arm64** for Apple Silicon or **x64** for Intel.
2. Open it, drag **AMP22** into **Applications**, and eject the disk image. Quit AMP22 first if you are replacing an older copy.
3. Open AMP22 from Applications.

macOS builds are signed with an Apple **Developer ID** certificate, use the hardened runtime, and are **notarized by Apple** with the ticket stapled to the app, so Gatekeeper opens them normally without extra steps. Releases published before Developer ID signing was added were ad-hoc signed only; upgrade to a newer release if an old copy is blocked.

### Windows installation and SmartScreen

Download **AMP22.Setup.<version>.exe** for Windows x64 from the [official AMP22 GitHub release](https://github.com/apulianas/AMP22/releases/latest). Quit AMP22 before updating, run the installer, and follow its prompts.

AMP22 **does not have a trusted Windows code-signing certificate**. Microsoft Defender SmartScreen may show **Windows protected your PC**, an unrecognized-app warning, or an **Unknown publisher**. **Only if you trust this official AMP22 GitHub download**, choose **More info → Run anyway** if offered. This allows this installer to run; it does not establish Microsoft trust. If that option is unavailable or your organization's policy blocks installation, stop and contact your administrator. Do not disable SmartScreen, antivirus, or organizational security controls.

### Running from source

Requirements: Node.js 22 or later.

```sh
npm install
npm start
```

npm 11 blocks install scripts unless they are approved. The `allowScripts` entries in `package.json` approve the download scripts for `ffmpeg-static` and `@derhuerst/ffprobe-static`. If the Electron binary is missing, run `node node_modules/electron/install.js`.

### Using it

For statistics and graphics without video, select **Analysis Lab** and follow [Using Analysis Lab](#using-analysis-lab). The following workflow describes **Film Room**.

1. Choose **NFL** or **College (FBS + FCS)**, then the season, team, and game. In the team picker, type a team name, nickname, or abbreviation (or a college division or conference); use **↑/↓** and **Enter** to select a result, or **Esc** to close. The schedule and play-by-play are downloaded and cached, so games you've opened before also work offline. College data sources are automatic; the NCAA fallback downloads a shared season file once rather than separately for every game.
2. In the empty video area, leave **Single file** selected and click **Choose film…** for full-game A22. For separate units, select **Split offense / defense / ST**, then use **Choose [team] offense…**, **Choose [team] defense…**, and **Choose special teams…** in the same panel. Each file must contain both angles, not one camera per file. Select the team whose offense/defense the files describe before assigning them. The app streams files from where they are and never copies or changes them. After loading analyzed film, use **Film setup** in the viewer's lower-right corner to change files or formats; close the panel to return to the footage. Selecting a play whose split-film source is missing reopens setup so you can assign it.
   For NFL single-file games, you can also set a **film folder** in Settings, for example `~/Movies/2026 Ravens Games`. The app then finds the A22 file automatically by matching week folders such as `w7vBengals` or `w1@Colts` and preferring files with `a22` in the name. Assign college film and split files explicitly; the app does not guess them from filenames.
   The app remembers the format and file choices. Switching formats preserves both sets of choices and their corrections.
3. The first time you open film, the app analyzes each selected file. Time depends on the recording and machine; a complete single-file game must finish before automatic play links are available. You can see progress for each unit in split mode. Results are cached by file path, size, and modified time.
4. Click a play, or use ↓/↑, to watch it.
5. To save a clip, choose **Export → Export clip…**, choose an angle, and click **Export…** to pick an MP4 destination. Single-play filenames use `TEAM-POSSESSION-PLAY NUMBER-DOWN-DISTANCE.mp4` (for example `BAL-O-12-2-7.mp4`). Team is the selected analysis team; possession is `O` (offense), `D` (defense), or `ST` (special teams) relative to that team. The play number is its one-based position in the game's play list, unaffected by filtering or film links, not the data provider's play ID. Unavailable possession, down, or distance uses `NA`. Multiple plays still use only the game-clock range (`Q2-08m34s-to-Q3-04m12s.mp4`). Single-angle results use a compact card sized to its text rather than a full-width banner, positioned in the lower left by default. Shift-click to select a range, or use **Multi-select** and checkboxes for individual plays. Selected plays remain selected when filtering; the selection count includes hidden plays. A normal row click outside explicit multi-select mode, or navigating to another play, returns to a single selection and hides the checkboxes. Turn **Multi-select** off to return to a single selection. Plays without linked film must be deselected or linked before export. Export progress and cancellation are available in the clip-export dialog. After export, **Show in Finder** (macOS) or **Show in File Explorer** (Windows) opens the containing folder with the exported file selected.

**Multi-select** sits beside the color legend below the filters. The selection count and **Clear selection** appear only while multi-select is active or more than one play is selected, leaving more room for the play list during normal browsing.

In **Export → Export clip… → Customize**, choose **Play to edit** and use the shared video's timeline, **Play preview**, and frame-step controls. Editing options sit in a contrasting, rounded channel beside the viewer, keeping the controls visually separate without an extra heading or frame. The channel extends to the action divider when no export notice is shown. Scroll that channel independently, or focus it to scroll with the keyboard, without moving the video controls. Expanding **Play breakdown and output** scrolls its content into view at the bottom. On narrow windows, the sections stack and the whole dialog scrolls. The preview shows the actual output layout with play information and player highlights together; portrait shows both synced cameras. **Preview camera** chooses which camera to edit in portrait or inspect in grouped exports without changing export block order. Single-camera exports lock it to that camera. Camera changes preserve the relative preview time.

Under **Trim · this play**, **Remove from start (seconds)** and **Remove from end (seconds)** accept decimals such as `1.25` and apply the same trims to both synced angles. Or scrub to the desired boundary and click **Start clip at current frame** or **End clip at current frame**. The timeline always spans the original clip: red portions show removed footage and the middle shows the retained range. Time labels and frame stepping use the original start, and changing either trim keeps the current source frame rather than resetting the timeline. Scrub into a red portion to revise a cut; play information and player highlights are hidden there, and player placement/tracking and snap-at-frame editing require a retained frame. **Play preview** starts at the retained start when the cursor is outside the retained range or parked at the end (for example, after scrubbing to find where to end the clip), and stops at its end. Space and K behave the same way. Exports contain only retained footage, plus any rewinds you add.

Every selected play starts with **Settings → Export → Clip export defaults → Trim from each clip start**, initially `0`; end trimming starts at `0`. Per-play overrides apply only to the current clip-export dialog; reopening it starts from the remembered start default and no end trim. Negative, nonnumeric, or combined trims that would remove an entire clip block preview/export and identify the play to adjust. Trimming is manual, not automatic snap detection.

**Overlay duration** also accepts decimals and applies from the trimmed start of every clip, including each angle block in grouped exports. Set its remembered default in **Settings → Export → Clip export defaults** (initially `3` seconds), or override it in Share for the current export. A value of `0` hides the play-information card; a duration longer than the clip shows it throughout. Player highlights have their own tracked/pre-snap visibility, independent of this duration. With **Original layout**, portrait exports keep the reserved lower panel after its play details disappear; use a corner/custom location or **Clean export** to center the footage instead.

For **Player highlight**, choose a play in **Play to edit**, choose **Sideline** or **End zone** in **Preview camera** when available, and select **Edit on video → Place / correct highlighted player**. This opens the player controls without replacing or resetting the video. Highlights start disabled. **Click the player's torso to start tracking immediately in the background**; no separate start click is required. In portrait, click inside the selected camera's footage, not the other camera or output padding. The progress bar above the video shows the analyzed percentage and camera angle. Playback, seeking, display settings, clip/angle selection, trimming, and closing Share remain available. Results save to the original clip and angle even if you leave the editor. Clicking again cancels/replaces pending tracking; rapid clicks use only the latest placement rather than starting concurrent workers. **Track from this frame** remains available to rerun from an existing position, including after marking offensive targets.

Analysis covers only that angle from the clicked frame, locally in a background worker using 960 × 540 color frames at 30 frames/second, saving positions at 10 samples/second. It is capped at 60 seconds per request and approximately 600 saved positions per angle. It does not process other selected plays or scan a game at import. **Cancel tracking** discards unfinished analysis, retaining earlier positions and the placed marker; removing/disabling a highlight also prevents late results from restoring it. Highlighted exports wait until tracking finishes or is cancelled, so they cannot silently export a pending track; **Clean export** remains available without waiting. Reopening Share reuses saved annotations without rerunning tracking.

Use **Play preview**, the timeline, and frame-step controls to review the track. The clicked position appears immediately, and the computed motion track appears when background analysis finishes without interrupting playback or moving the timeline. A marker alone is not a motion track; playback and choosing a name do not run analysis. Coverage reports the first and last saved times, and the preview identifies untracked frames. Overlaps, deformation, camera zooms, and players leaving view can lose motion/appearance evidence or cause identity drift; this is **assisted tracking, not a verified player trajectory**. Lost tracks stop, and gaps/untracked footage are not highlighted. Use **Go to last tracked frame**, step to a clear view, and click the same player's torso again to track from there: earlier positions are retained and later positions are replaced. Correct immediately if the circle drifts onto another player. Each angle is independent; AMP22 does not transfer a player's location or recognize identity across cameras. Assign an actual on-field player or enter a custom name; choosing a roster identity only supplies the name and available headshot, not visual recognition.

Choose **Through the play** to show the circle wherever a saved track exists, or **Before the snap only** to hide it at the configured snap. Expand **Snap timing and suggestions** to edit the snap, in seconds from the **trimmed start of the selected angle**, or use **Set snap to current frame**. For an optional suggestion, choose **Edit on video → Mark offensive targets for snap suggestion**, mark at least **three distinct, stationary offensive players on the same pre-snap frame**, then run tracking. These temporary markers analyze motion only; they do not add exported circles. The heuristic requires a settled baseline, camera registration, and sustained movement from a majority of marked targets—not every offensive player. Moving to a different frame clears the markers. Pre-snap motion, occlusion, insufficient field detail, and camera movement can prevent a suggestion; manually set the snap instead. Suggestions report relative confidence, are not calibrated probabilities or verified ball snaps, and take effect only after **Accept suggested snap**. Pre-snap highlights without a confirmed/manual snap block export; this feature never trims clips automatically.

The circle uses the selected player theme's accent with a light translucent fill and contrasting rim; its optional label uses that theme's background, automatically contrasting/outlined text, opacity, and cached headshots. **Player theme → Match play information** follows live play-card color changes; choose any team/saved theme or edit **Background**/**Accent** to make player colors independent. **Match play-information opacity** is separate: uncheck it or adjust **Background opacity** for a player-only value, including `0%`. Re-enable matching to follow the play card again. **Save / replace theme** and **Delete saved theme** use the same local named-color library as play information; names do not store opacity or change defaults. Per-camera color/opacity choices save with the annotation and leave other cameras and the play card unchanged.

Defaults are **Through the play**, **3.5%** radius relative to film width, enabled name/available photo, and matching play-information colors/opacity. **Make display options default** remembers mode, radius, name/photo visibility, and player theme/opacity choices for future highlights, not identity, coordinates, snap, or whether highlights are enabled. Existing saved highlights without independent styling continue matching play information. Preview and exports use the same graphic in landscape, stacked portrait, and grouped-angle layouts. Tracks use source-film timestamps, so trims and saved sync offsets crop the correct positions rather than shifting a circle onto a different moment.

Annotations save locally per game, selected team, linked play, film identity, and camera pair. Replaced/modified film or a different linked pair does not reuse an old track. Errors saving annotations remain visible and block highlighted export; original film is never modified. **Remove this angle's highlight** removes only that angle's annotation. No player tracking model, cloud account, or new runtime dependency is needed. Optional headshots still use the existing nflverse directory/NFL image cache and can require a network request; unavailable photos produce a notice without preventing the circle/name.

Under **Play information → Overlay position**, choose **Top left**, **Top right**, **Bottom left**, or **Bottom right**. Or select **Edit on video → Move play information** and drag the card on the shared live video while it is visible. Dragging pauses playback and never starts player tracking. The **Horizontal position (%)** and **Vertical position (%)** sliders also allow precise, keyboard-accessible positioning. The whole card stays within the output frame. Corner and custom positions use a compact result card in every layout; portrait footage is centered rather than reserving the original description panel. The chosen location applies to both grouped-angle blocks and every selected play. The preview includes available headshots and shows the card only during its configured duration; seek back to the start to reposition a card that has expired. Clean exports keep playback and trimming available while disabling all overlay editing.

Under **Overlay theme**, **Automatic** defaults to the team selected for analysis, not the team possessing the ball on each play. Presets cover every NFL team, including the historical Oakland, San Diego, and St. Louis names. Choose any team or saved theme, then tweak **Background** and **Accent** to create a custom version. Text automatically switches between black and white for contrast and has an opposite-color outline; panels also have a contrasting border to separate them from green turf. **Background opacity** ranges from `0%` (transparent panel) to `100%` (opaque), initially `90%`. Text, accent stripes, borders, and headshots stay opaque; very low opacity reduces panel contrast. Preview and exported video use the same colors and opacity in every layout, including the original portrait information panel. The portrait layout's reserved backdrop remains after the overlay disappears.

Enter a theme name and click **Save / replace theme** to keep its colors locally; the same name replaces an existing saved theme without changing the built-in preset. **Make theme / opacity default** remembers the current colors and opacity for future Share dialogs and app restarts. To restore team-following behavior, select **Automatic** and make it the default. Saving a named theme alone does not change defaults or save opacity with that name. **Delete saved theme** leaves current colors and defaults unchanged. Theme and opacity controls are disabled for clean exports, and video themes do not change PDF report colors.

Enter a name and click **Save / replace location** to keep a location in the Location menu; saving the same name replaces that location. Choose **Make default** to use the current preset or custom position whenever Share opens, including after restarting AMP22. Saving a location alone does not change the default. **Delete saved location** removes the selected named preference without changing the current position or default. Positions are stored locally as relative coordinates, so they adapt to different card sizes and landscape/portrait output. **Original layout** restores the original lower-left landscape card or full portrait information panel and remains the default until you explicitly change it.

For grouped-angle output, choose **All sideline, then all end zone** or **All end zone, then all sideline** under **Camera angle**. For plays A, B, and C, the first option exports sideline A/B/C followed by end zone A/B/C, not alternating angles per play. Each segment uses its own angle's audio and the play's trim override, including selections spanning split files.

Under **Play breakdown**, choose **CSV spreadsheet**, **Plain text**, **PDF · team colors**, or **No breakdown**, and optionally enable **Include advanced statistics**. A video named `clips.mp4` gets a companion `clips-plays.csv`, `clips-plays.txt`, or `clips-plays.pdf` in the same folder. AMP22 asks before replacing an existing breakdown. If the video saves but the breakdown cannot be written, Share reports that partial failure explicitly and still lets you reveal the saved video. **Settings → Export → Play breakdown defaults** controls the defaults and advanced-field selection; these settings do not change clean/overlay video behavior.

PDF play cards include available headshots using the same primary-player rules as video overlays. Photos are embedded in the PDF, so viewing the saved writeup requires no network connection. Headshots remain in the PDF even with **Clean export** or an overlay duration of `0`; CSV and plain-text breakdowns remain text-only.

Enable **Clean export (no overlays)** in the Share dialog to omit all added text, graphics, and play details for either single- or multi-play exports. Both-angle exports remain 9:16, with the stacked footage centered on a black background instead of reserving a bottom panel for play information. Overlays remain enabled by default.

Overlays and PDF writeups include a headshot matched by the play-by-play's GSIS player ID: the runner, the receiver on a completed pass, or the defender credited with an interception, lost-fumble recovery, or sack. Transparent padding is trimmed so the player fills the headshot area, with the original alpha channel preserved and no photo background or outline. Turnovers take priority over sacks and offensive players; shared sacks use the first credited defender. Nullified plays and incomplete passes do not show an offensive headshot. Headshots and the nflverse player directory are cached for offline use. If a photo cannot be found or downloaded, the export keeps its text overlay and PDF writeup and reports a headshot notice instead of guessing a player. Clean exports do not request headshots unless a PDF breakdown is selected.

Export overlays describe rushing and receiving yardage as `12 yard rush` or `48 yard reception`, without a plus sign; losses retain a minus sign (for example `-3 yard rush`). Touchdown rushes and receptions still include `TD`. The compact box-score wording in the play list is unchanged.

Player participation lists, source metadata, inferred personnel, depth-chart position estimates and their provenance, and reported eligible player IDs are also selectable under **Settings → Export → Play breakdown defaults** for Share's CSV/text/PDF reports. These additions do not change the default of CSV without advanced statistics. **Export data** always includes supported advanced fields, including EPA, independently of those preferences.

### Using Analysis Lab

1. Select the league, season, team, and game, then click **Analysis Lab**. At the top of the left sidebar, choose **Analysis side → [team name] offense** or **[team name] defense**. NFL analysis can group snaps by defensive package or personnel. College analysis compares all snaps or halves, with run/pass or half breakdowns and efficiency charts. Switching workspaces unloads the current viewer; saved film assignments and corrections are retained.
2. Leave **Games → Selected game**, or choose an inclusive week range of completed games. NFL **Team week range** includes regular-season and postseason games in weeks 1–22. College **Regular-season week range** includes Week 0; choose a bowl or playoff matchup as a selected game instead. Data loads sequentially without opening or analyzing video. **Reload data** refreshes the scoped play data. A failed or empty source game blocks the aggregate rather than displaying an unmarked partial result.
3. Use the existing sidebar filters and saved filter presets, including player combinations and available NFL Pro/NGS charting. All choice counts use the selected analysis scope, perspective, and play-selection mode. **Clear all filters** resets the active filters and restores **All filtered plays**, while keeping the chosen analysis side. Entering from Film Room clears simple search/type/offense/quarter/result filters unless an advanced filter or preset is active; advanced filters and applied presets carry over. A Film Room multi-selection instead carries over as **Only selected plays**. Switching back to Film Room retains the current filters; loading a different game starts a fresh preset application. Existing advanced selections remain removable even when a new scope has no matches. The sidebar play list shows only the toolbar game's scored snaps for the chosen side and scope, in game order; the NFL Pro import indicator still describes that whole game. Use **Play evidence** or **Select plays for analysis** for the complete multi-game subset. Filters apply to every scoped game, so an offense filter for one opponent intentionally excludes other opponents.
4. Optionally click a sidebar play and Shift-click another to enable **Multi-select** and select their visible range, or check plays in **Select plays for analysis**. The always-visible top-bar **Plays to analyze** control highlights when a selection is not applied; choose **Only selected plays** or **Exclude selected plays**, or keep **All filtered plays**. **Select all filtered plays** checks the entire matching set, including entries beyond the first 200 displayed. **Show more plays** reveals additional entries, and **Show → Selected plays** lets you remove checks hidden by filters. Choose **Compare by**, **Break down by**, **Graphic**, and **Metric**. Summary statistics, the chart, and comparison table update together. Groups are ordered by combined snaps (most-used first, alphabetical ties), with their split rows kept together: run before pass, or first half before second half and overtime. Charts, tables, and Summary CSV use that same order. **Matchup heatmap** fixes the dimensions to defensive package by offensive personnel; **Half comparison** fixes the split to half while retaining your grouping. Graphic controls disable the dimension selectors they override. Tables and Summary CSV retain all groups; graphics are limited to 30 rows, or 12 packages by 8 offensive groupings, with an explicit truncation notice when needed.
5. Expand **Data quality & sources** for source and known-field coverage. Expand **Definitions & package rules** for metric definitions and to add a named package using DL/OLB/ILB/LB/CB/S/DB counts totaling 11, remove a rule, or restore defaults. Names and compositions must be unique. DL includes DE/DT/NT; ILB includes MLB; S includes FS/SS. Generic LB/DB values are not guessed into more specific positions. A complete, uniquely identified eleven-player defense must match a rule exactly. The chart's shared note identifies position-based estimates, never confirmed alignment; these rules do not change Film Room's package labels.
6. Click a chart bar, heatmap cell, or table row to open **Play evidence**. The first 200 plays are displayed; **Export these plays** includes the entire subset with available statistics and participation (up to 20,000 plays). Clicking an evidence play locates it in the selected-game sidebar without opening film. Use **Share** for **Copy analysis…**, **Save SVG**, **Save PNG**, or **Summary CSV**. Exports retain scope, active filters, sources, sample sizes, and definitions.

**Metric conventions:** scored snaps are runs and passes including sacks and scrambles, excluding no-play penalties, kneels, spikes, special teams, and two-point attempts. Run/pass follows official play type, so scrambles are runs and sacks are passes; passing yardage includes sack losses. YPP uses known yardage; EPA and offensive success rate use known EPA, with success defined as EPA greater than zero. Explosives are runs of 10+ or passes of 20+ yards. Third/fourth-down conversions use first-down/TD credit or yards reaching the sticks, among snaps with known distance and yardage. Usage is share of the entire filtered cohort, not within a split. Rates in Summary CSV are fractions (0–1).

Missing fields remain **Unknown** or **N/A**, not zero or No. Chart and table counts use **plays**, not `n`: **7 plays** when all seven contribute to the metric, or **7 plays; 5 with EPA** when two are missing EPA. Conversion rates can instead show **7 plays; 3 eligible**, since only qualifying third/fourth-down plays contribute. Bar charts place any missing-data or eligibility detail below the count so the count and metric stay aligned with the bar. All comparisons are descriptive, not causal player grades or statistical significance tests. NFL Pro supplies imported participation and available NGS charting; FTN values remain authoritative where present. Analysis coverage and exports count source-labelled charting and plays with source disagreements. NGS pressure/blitz flags and box/personnel categories are not converted into exact counts or individual responsibility. Missed tackles and Ken-specific ATS/BOQ labels are not inferred.

### Asking Analysis Lab questions

Click **Ask a question…** in the Analysis Lab toolbar. **Apple Intelligence · On device** is the default on compatible Macs without a configured cloud provider. Enter a question and click **Ask**. If local intelligence is unavailable, the panel explains why and offers **Check again**; cloud setup is optional, never an automatic redirect. Examples:

- "Compare offensive EPA by defensive package on third-down passes."
- "Compare run and pass yards per play."
- "What was overall offensive success rate?"
- "Compare EPA in the first and second half."
- "Compare the defense's overall performance with and without Kyle Hamilton on the field."
- "Compare defensive YPP with and without Hamilton, split by run and pass."
- "Compare EPA with and without Hamilton on third and long."
- "How many snaps did Kyle Hamilton play?"

Questions use the **current loaded cohort**: selected game or week range, selected team's offense/defense, sidebar filters, and **Only selected plays / Exclude selected plays**. They never change those controls or bring excluded plays back. Review **Interpreted query** before using an answer. Click a computed result row to see its contributing plays; evidence shows the first 200 and uses the same selected-game navigation as the rest of the lab. Answers show up to 50 rows, ranked by the requested metric, with an explicit total-row count.

The model interprets the question; **AMP22 computes all numbers and the numerical answer**, including metric-specific denominators. Supported requests group by all snaps, defensive package, offensive personnel, personnel matchup, half or pass-rusher count, with the lab's splits and metrics. Questions can additionally restrict official run/pass, down, early/late downs, yards to go, half, exact personnel labels, motion or play action, and minimum snaps per row. **All computed metrics** shows YPP, offensive EPA, success, explosives and conversions with their own sample sizes; requests naming multiple metrics rank by the first named metric. Overall performance defaults to offensive EPA, lower being better for defense. Snap-count questions count only the lab's **scored runs/passes**, not special teams or nullified plays.

For exact personnel restrictions, use the visible label (the trailing `*` is optional). Explicit comparison direction, recognized grouping/splits and situational terms are constrained before generation and validated afterward so a legal query cannot silently discard them. Early downs mean first/second; late downs mean third/fourth. Short yardage defaults to at most 3 yards to go, medium to 4–6, and long to at least 7; explicit distances override these conventions. Bounds are inclusive, and missing distance does not pass an active distance filter. The interpreted query discloses the actual bounds.

**Player presence:** ask about one player by full name, an unambiguous initial/surname or a stable player ID. AMP22 resolves names only from recorded on-field players in the current cohort; ambiguous names or multiple players require clarification. `With` requires that player's recorded identity. `Without` requires a complete relevant-side lineup of **11 unique identified players** with the player absent. Missing, partial, duplicate or unidentified participation is **unknown**, never absence; unknown groups remain separate and do not rank as the better with/without result. Existing filters and selections still apply: a sidebar filter that already requires Hamilton cannot be silently removed to manufacture a without-Hamilton group. Coverage reports when both confirmed groups are not available.

These are comparisons of team performance while a player was present/absent, not individual grades or proof of the player's impact. Individual box-score/film assignments, causality and statistical significance remain unsupported. Ambiguous or unsupported requests return guidance rather than invented statistics; models can still misunderstand unfamiliar wording, so inspect the query and evidence.

**macOS local model:** requires an Apple silicon Mac, macOS 26 or later, and an available Apple Intelligence on-device model. Apple manages the model's installation and availability; compatible hardware alone is insufficient. AMP22 uses only `SystemLanguageModel`, never Private Cloud Compute. The toolbar identifies Apple Intelligence even when it is unavailable; **Ask a question…** then explains the requirements or recovery steps without switching to cloud. Development launches should use `npm start`, which builds the Apple helper; a missing helper can also be restored with `npm run build:ai`.

**Windows:** install [Ollama](https://ollama.com/download/windows) separately, download a local instruction/tool-capable model such as `qwen2.5:7b` using `ollama pull qwen2.5:7b`, and leave Ollama running on its default `127.0.0.1:11434` endpoint. Model downloads are several GB and are managed by Ollama, not AMP22; CPU execution works but can be slow. AMP22 requires local GGUF weight metadata and completion/tool capabilities, excludes cloud aliases and remote-model metadata, and rechecks the model digest before each question. It uses Ollama's OpenAI-compatible structured-output API. Other ports, authenticated servers, generic OpenAI-compatible endpoints and LM Studio are not supported in this version: LM Studio's LM Link can transparently route localhost requests to another device.

Local discovery sends only metadata requests, never questions or game data; cloud discovery reads saved configuration without making network requests. Models are checked when the lab opens or its game changes, and on returning focus (at most once per minute for unchanged scope). If a runtime was just started, use **Check again** in the availability panel. When multiple providers are available, choose **Question provider** in the question panel; an available choice is retained during the session, and disconnecting the last cloud provider returns compatible Macs to Apple Intelligence. AMP22 does not start a runtime, install/pull a model, or silently retry a failed question with another provider. Like any local integration, this trusts the installed Ollama service to report its metadata honestly; localhost alone is not proof of local inference.

Questions and answers are not saved to AMP22's profile. The model receives the question, scope/filter description, personnel-label catalog and only the named player's matching name/ID/side, not raw play rows, participation lineups or film. Changing the cohort or model clears the answer and cancels an in-flight question; **Cancel** also stops the current request. A failed request is shown explicitly inside the question panel.

#### Cloud API providers (optional)

Open **Settings → Analysis → Configure cloud questions…**. Choose **OpenAI** or **Anthropic**, enter a model ID and your own provider API key, then click **Save provider**. Defaults are `gpt-4.1-mini` and `claude-haiku-4-5-20251001`; model availability, account access and structured-output support can change. A blank key preserves an existing key when updating a model. Save changes before checking the connection. Provider changes save immediately, separately from the main Settings Save/Cancel buttons.

**Check connection…** asks permission to send a synthetic query with no game data, then verifies structured output and displays provider-reported input/output token usage. It can incur a charge. Saving credentials alone sends nothing. **Disconnect** removes that provider and its encrypted key from AMP22; revoke the key in the provider's account if it is no longer needed.

Cloud choices are explicitly labeled **(cloud)**. Before **every** cloud question, a native confirmation dialog names the provider/model, explains billing and retention, and shows the exact question/context payload. Cancel is the default. Only the question, scope, team/side, filter description, personnel-label catalog and the named player's name/ID/side leave the device; computed results, raw play rows, participation lineups and film remain local. AMP22 calculates and validates the answer exactly as with local providers. Provider data-retention policies apply; OpenAI requests use `store: false`, which does not guarantee zero retention.

Requests have a 1,500-token output cap and a two-minute timeout, with no automatic retries or provider fallback. AMP22 displays provider-reported token usage when available, including for an interpreted but unsupported query. API charges can still apply after cancellation, refusal, timeout or malformed output. There is **no reliable cost estimate or guaranteed app-side spending cap**; configure spending controls with your provider.

[ChatGPT subscriptions and OpenAI API billing are separate](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform). [Claude subscription/API access is also separate](https://support.claude.com/en/articles/9876003-i-have-a-paid-claude-subscription-pro-max-team-or-enterprise-plans-why-is-claude-api-usage-billed-separately-from-my-paid-claude-plan); plan-specific API credits may be available, but still require Console setup. AMP22 does not reuse chat cookies, subscription login tokens or coding-agent credentials.

Credentials are protected using Electron `safeStorage` (macOS Keychain-backed encryption or Windows DPAPI) and stored only as ciphertext in `cloud-providers.json`. Keys are never returned to the renderer, written into ordinary settings, printed in logs or included in exports. Opening the app, discovering providers and viewing configuration do not access Keychain. Saving a key or sending a confirmed cloud request can prompt for Keychain access on macOS; you can deny it. Keys cannot be saved or used if OS-protected encryption is unavailable; plaintext fallback is prohibited. A copied profile may not unlock credentials on another device: reconnect there. Fixed HTTPS provider endpoints are used; custom servers and redirects are not supported.

#### Copy analysis into an existing chat subscription

Choose **Share → Copy analysis…** in Analysis Lab. Enter an optional question and review the exact text in the preview. **Copy text** writes it to the clipboard; **Save TXT…** saves it locally. Then paste/upload it yourself into ChatGPT, Claude or another chat app. No API key or local model is required, and AMP22 does not open a chat session or transmit this export.

The preview includes **every current results-table row**, not just the bounded graphic, with scope, filters, selection provenance, source warnings and metric denominators. It contains computed aggregates, not raw play rows, and cannot answer arbitrary new play-level queries. Changing the lab cohort/grouping clears the preview so an old snapshot cannot be mistaken for current analysis. TXT/clipboard content is limited to one million characters; narrow the scope or groupings if necessary. Clipboard contents may be readable by other applications or sync through OS clipboard settings. Responses from the external chat are separate from AMP22 and cannot control the lab or provide its interactive play links.

### Optional NFL Pro browser extension

<img src="extensions/nflpro/icon-128.png" width="48" alt="Flat AMP22 browser extension icon: orange signature and purple 22 on a dark rounded square" />

The extension uses a simplified AMP22 logo without field lines or glossy effects, with dedicated small-size PNGs for the Chrome, Edge, and Safari toolbar.

To regenerate these assets from the app's signature and extension's flat-icon template, run `npm run build:extension-icons`, then `npm run build:extension`. The checked-in PNGs are included in extension builds without requiring icon generation on the user's machine.

Collection requires NFL Pro access and permission to collect the data. The extension does not sign in for you, bypass access controls, fetch film, or upload data. It uses the signed-in page's own API client to request the unfiltered game playlist, explicitly filtered charting playlists, and each play's home/away participation summary, without changing the current video or filters. A subscriber's Chrome schema v2 capture of 2026 Jaguars at Ravens has been validated: all 148 plays match uniquely, all have complete 22-player lists, and the CSV contains charting for 110 plays. AMP22 applies charting to 109 eligible plays, excluding one quarterback kneel. The actual app's pressure filter matches 14 plays, and both analysis CSV layouts retain source metadata and explicit Yes/No/unknown values. This game's cached FTN table has no matching rows, so it verifies NFL Pro fallback rather than a live FTN disagreement; automated tests cover source priority and conflicts. Authenticated Edge and Safari capture/download have not yet been verified.

The NGS-filter screenshot above uses the genuine Jaguars v2 capture; the earlier player/preset screenshots use the original participation-only capture. A second genuine Chrome v2 capture, Week 4 Titans at Ravens, verifies coexistence with FTN: all 159 plays match uniquely, every pre-existing FTN value remains unchanged, and 29 plays have surfaced disagreements (23 motion, five play action, four alignment; some overlap). Its source-disagreement screenshot shows a real Shotgun/Pistol difference. Motion filtering follows retained FTN values, NGS pressure filtering matches 22 plays, and both export layouts retain the effective FTN values and NFL Pro alternatives. Matching and precedence are verified; these checks do not adjudicate which provider's differing charting is correct.

Extension **0.3.1** writes **schema v2**, adding verified game/play-level NGS filters: alignment, motion, play action, blitz and pressure flags, box categories, and defensive personnel groups. It uses the same Film Room filter parameters exposed by [NFL Pro](https://pro.nfl.com/film/plays), with explicit positive and negative queries; a play missing from both remains blank. It does not infer a **No** from absence in a positive playlist, interpret receiver motion as general motion, or treat a receiver's screen route as a play-level screen tag. RPO, screen, no-huddle, backfield counts, exact box/rusher/blitzer counts, and coverage are not captured by this adapter.

Update the desktop app along with the extension: the updated app accepts both original **schema v1** participation CSVs and **v2** captures; older app versions reject v2 rather than silently dropping charting. Existing v1 CSVs cannot supply the new fields—recapture the game after reloading the extension and NFL Pro tab.

#### Download the extension

Open the [latest AMP22 release](https://github.com/apulianas/AMP22/releases/latest) and download **AMP22-NFL-Pro-Extension.zip** from **Assets**, separately from the desktop app installer. Extract the ZIP for Chrome or Edge; the folder you load must directly contain `manifest.json` and `participation.js`. Safari's temporary loader also accepts the ZIP.

If you are building from source instead, run the following in the repository and use the generated `out/nflpro-extension` folder—not the source `extensions/nflpro` folder:

```sh
npm run build:extension
```

#### Install in Chrome (macOS or Windows)

1. Open `chrome://extensions` in the address bar.
2. Enable **Developer mode**, click **Load unpacked**, and select the extracted folder containing `manifest.json`.
3. Open Chrome's **Extensions** toolbar menu and pin **AMP22 NFL Pro Participation** for easy access.
4. Open your signed-in NFL Pro game and reload its page before capturing.

#### Install in Edge (macOS or Windows)

1. Open `edge://extensions` in the address bar.
2. Enable **Developer mode**, click **Load unpacked**, and select the extracted folder containing `manifest.json`.
3. Open Edge's **Extensions** menu and show **AMP22 NFL Pro Participation** in the toolbar.
4. Open your signed-in NFL Pro game and reload its page before capturing.

Chrome and Edge developer installs do not require a store account or signing. Keep the extracted folder in a stable location; removing it breaks the unpacked installation. After replacing the files with an updated release, click the extension's **Reload** control on the extensions page and reload the NFL Pro tab.

The popup now initializes its connection even when the NFL Pro tab was already open before installation or you navigated to Film Room without a full page reload. Opening it again preserves an active capture. If an older extension reports **Could not establish connection. Receiving end does not exist**, reload the extension and the NFL Pro tab, then reopen the popup. If loading is blocked, allow the extension access to NFL Pro in your browser's extension settings.

#### Install temporarily in Safari (current macOS)

1. Enable **Safari → Settings → Advanced → Show features for web developers**.
2. Open **Settings → Developer → Add Temporary Extension…** and select the downloaded ZIP or extracted extension folder.
3. Accept the unsigned-extension prompt, enable **AMP22 NFL Pro Participation**, and allow it on NFL Pro when prompted.
4. Open your signed-in NFL Pro game, reload its page, and use the extension's toolbar button.

**No paid Apple developer account or Xcode project is required for this temporary loading route.** Safari removes temporary extensions after 24 hours or when Safari quits; add the extension again when needed. This is not a persistent App Store installation or iOS support. If your Safari version lacks **Add Temporary Extension**, update Safari or use Chrome/Edge; older Safari requires an Xcode wrapper for local development. See [Apple's unsigned/temporary extension instructions](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension). Safari's download fallback is implemented, but its complete authenticated capture/download flow has not yet been live-verified.

#### Capture a game and automatically import it

1. In AMP22, open **Settings → Film & data → Participation CSV folder → Choose…**, select your browser's download folder (or another folder where you will save the capture), and save Settings. Open the game you want to study.
2. In your browser, open that single game's page at `pro.nfl.com/film/plays` while signed in with NFL Pro access.
3. Click the extension's toolbar button, then **Capture game & save CSV** once. You do not need to visit each play or advance through the film.
4. Keep the NFL Pro tab open until capture finishes. Approve any download prompt and save `nflpro-<season>-<game-id>.csv` into the folder configured in AMP22, keeping the generated filename.
5. AMP22 imports the completed CSV automatically, even if the app was already open. For a matching game, the sidebar shows the imported play counts and an **Updated automatically** confirmation; no manual reload is needed.
6. Use **More filters → Players → On-field players** to combine players, the available charting/NGS filters to narrow plays, or **Export data** to save play-row or player-row CSVs with source and disagreement metadata.

The extension requests the game's full, unfiltered playlist, verifies its returned count, queries 17 explicit charting partitions, then sequentially retrieves participation for every play—including plays you have never visited. It spaces requests, retries temporary server errors and rate limits, and stops on access errors. Filter responses must be complete, contain only plays from the base playlist, and never overlap mutually exclusive values; ignored filters, truncation, and ambiguous classifications stop capture explicitly instead of exporting unreliable tags. Empty partitions and uncovered plays are valid unknowns. The popup reports the charting stage, participation progress, and number of plays with any captured charting, and offers **Cancel**. Closing the popup does not stop capture, and reopening it restores progress. Changing the game or reloading the page interrupts the job.

Each request has a 15-second timeout and up to three attempts for HTTP 429, 500, 502, 503, and 504 or recognized network/timeout errors. Retries wait two then four seconds unless the server supplies `Retry-After`; a requested pause longer than one minute stops capture. Authentication failures and malformed participation are not retried: repeatedly fetching the same invalid field does not repair its format.

If capture fails, the message identifies an invalid field, its safe diagnostic value, the source play ID, and player-row number. **Save diagnostics** downloads a JSON report with the extension version, game ID, failure stage, validation details, and the last 200 request/retry events. Attach that report when reporting a problem rather than sharing a HAR or raw API response. Diagnostics exclude credentials, cookies, request headers, raw responses, player names, descriptions, and filesystem paths. Reports are also available after a completed capture. Reload both the extension and NFL Pro tab after updating so the current diagnostics code is active.

Player identity prefers NFL Pro's NFL player ID when present; a blank optional NFL ID falls back to the available GSIS ID. Missing both identities remains an explicit validation failure rather than an invented player ID.

NFL Pro's zero-down marker (`0`, displayed as `--` on its site) is exported as a blank down, not a fictional “zeroth down.” Valid downs 1–4 and legitimate zero distance remain unchanged. Other invalid values still stop capture with diagnostics.

After every listed play has valid participation, the extension automatically requests `nflpro-<season>-<game-id>.csv`. It does not save a success-looking partial CSV if the playlist is truncated or duplicated, or a play's participation is missing or invalid. A complete sweep covers NFL Pro's returned game playlist, not necessarily every timeout, penalty, or other event in nflverse; individual player lists may still have fewer than eleven players per side. Capture data stays in memory until export; extension storage keeps progress metadata, not player records.

AMP22 verifies game and play situations rather than assuming the providers' play IDs are interchangeable. Kickoff descriptions distinguish them from extra points at the same clock time: NFL Pro labels the kicking team as offense, whereas nflverse assigns possession to the receiving team. Imports align player sides with nflverse's teams, so app analysis exports retain the correct player/team association. This does not change play classification: CSV **Play type** remains `kickoff` or `extra_point`, and both remain special teams in filters and the `ST` video-filename label. Description matching also normalizes jersey-number prefixes and NFL Pro's `BLT` abbreviation for Baltimore. Unresolved or colliding matches still produce a data warning rather than guessing.

When several matching captures exist, participation still prefers complete sides, while charting independently chooses the latest nonempty value per field. A newer partial capture can add charting without replacing a complete roster; a newer v1 capture or blank v2 value cannot erase known charting. Conflicting values with identical charting timestamps reject the conflicting file. Existing nonempty FTN/historical charting—including **No** and numeric zero—always wins over imported alternatives. Data exports include effective charting sources, raw NFL Pro values with per-field capture provenance, and comparable-field disagreements for audit. Review source disagreements rather than summing or treating the sources as interchangeable.

Chrome and Edge use the browser Downloads API. Safari, which does not support that API, requests a Blob download from the page; its actual download behavior still requires live verification. Approve any browser download prompt and check Downloads. Browser download settings determine the actual location; the extension cannot silently select an arbitrary filesystem path. Keep the generated filename and choose the same folder in AMP22 Settings. AMP22 imports the completed CSV automatically when that folder matches. With the matching game open, the sidebar shows the imported count and **Updated automatically** confirmation; an unrelated game's download triggers only a check, not a claimed data update. Before any matching import, it shows that it is watching for CSVs. Save before quitting Safari; temporary-extension storage is not a backup of the CSV.

For Excel analysis, click **Export data**, choose the scope and row layout, then **Save CSV…**. Player-row exports repeat play-level values such as yards, box count, and pass rushers: deduplicate by **nflverse game ID + Game play ID** before summing those values. Use **GSIS player ID** for cross-source joins; unresolved imported players retain their separate **Source player ID**. The versioned import schema is defined in `src/shared/participation.js`; this provides a stable game/play/player foundation for future analysis tools.

### Keyboard shortcuts

Press **?** in the app to see the shortcuts. Hovering over a button also shows its shortcut. You can remap shortcuts in Settings.

| Action | Keys |
| --- | --- |
| Play / pause | Space, K |
| Forward / back 1 frame | → / ←, `.` / `,` |
| Forward / back N frames (default 10) | Shift+→ / Shift+← |
| Next / previous play | ↓ / ↑, N / P |
| Restart play | R, Home |
| Cycle slow-motion speed | S |
| End of play: stop / auto-advance / loop | E |
| Sync: end zone 1 frame earlier / later | `[` / `]` |
| Sync: reset offset | `\` |
| Browse film clips: next / previous | Shift+↓ / Shift+↑ |
| Fix: link shown clip to selected play | Shift+L |
| Fix: mark selected play as having no film | Shift+X |
| Fix: clear correction on selected play | Shift+C |
| Search plays | / |
| Shortcut help | ? |

### Fixing play ↔ film alignment

Plays are matched to film clips automatically. After analysis, AMP22 compares the linked plays with the plays it expected to find on film: scrimmage and special-teams snaps. Penalty-only plays, administrative entries and plays you marked **No film** are excluded. If more than **5%** are unmatched, a **Plays have no film** dialog shows the count once for that analysis:

- **Re-analyze automatically** appears when the film was analyzed with a fixed sensitivity. It re-runs analysis with automatic play-cut detection, which usually recovers the missing clips.
- **Review unmatched plays** selects the first unmatched play and opens **Fix alignment** so you can link clips by hand.
- **Not now** closes the dialog. It does not reappear for that analysis.

The dialog is not shown while **Analyze saved film not yet analyzed** runs; open the game afterwards to review it.

Most pre-snap penalties appear in the film, but the occasional one does not. When that happens, the app can't always tell *which* penalty is missing, so later plays may be off by one clip. To fix this:

1. Select the first play that shows the wrong film.
2. Press Shift+↓ / Shift+↑ (or use **Previous clip / Next clip**) until the correct clip is shown.
3. Press **Shift+L** (**Link clip to play**). The rest of the game re-aligns around this fix.

Other fixes:
- **Shift+X** marks a play as having no film.
- **Shift+C** clears a fix.
- **Reset all fixes** clears every fix for the game.

Fixed plays show a ✎ badge. If the two angles are slightly out of sync on a play, use `[` / `]` to shift the end zone angle one frame at a time. Fixes and sync offsets are saved per game. In split mode, clip browsing stays in the selected play's unit, so corrections never move a play into a different unit's file or shift the other units. Split corrections are scoped to the selected team and do not replace single-file corrections; **Reset all fixes** resets the active format/team perspective only.

## Settings

Settings include:
- Jump size N
- What happens at the end of a play
- Slow-motion speeds
- Default NFL team
- Film folder
- Whether to analyze film automatically when it's opened
- Whether next/previous play skips plays without film
- Play-cut detection: **Automatic** matches each film to the play-by-play (recommended); Standard, More sensitive and Custom use a fixed sensitivity
- Film decoding: **Automatic** uses what the [hardware test](#hardware-test) found fastest (recommended); **Processor only** never uses graphics hardware
- Default clip-start trim and overlay duration in decimal seconds
- Play-breakdown format, advanced-statistics default, and individual advanced fields
- Key-play definitions
- Keyboard shortcuts

Data is stored in Electron's `userData` folder. AMP22 retains the original `A22 Film Tool` profile directory so existing settings, film links, fixes, and cached analysis remain available after upgrading. The application identifier is also unchanged for installer continuity.

The Film Room/Analysis Lab workspace preference and Analysis Lab package rules are stored in the renderer's local storage in that profile. They are separate from film-analysis caches and do not modify imported CSVs.

| File or folder | Contents |
| --- | --- |
| `settings.json` | Settings |
| `games.json` | Film format, single/split file paths, and separate fixes/offsets for each game and split-team perspective |
| `updates.json` | Latest release version dismissed with Later or opened for download |
| `hardware-test.json` | Hardware test results for each computer, and on Windows each set of graphics cards, this profile has been used with |
| `cloud-providers.json` | Explicitly configured cloud model IDs and OS-protected encrypted API keys; no questions or answers |
| `analysis/` | Cached film analysis |
| `cache/` | Downloaded schedule and play-by-play |

Participation imports remain in the configured external folder (Downloads by default); AMP22 reads them without modifying them. Keeping those CSVs preserves imported participation across restarts. Moving or deleting them removes that local source on the next game load or folder refresh.

### Updating AMP22

Open **Settings → About → Check for updates…** to see whether a newer stable version is available. Packaged apps also check once at startup (an internet connection is required). Release notes come from the public GitHub release and are displayed as plain text, not executable HTML. Automatic checks do not download installers or send your film, game data, or settings.

The download button opens the release page, not an unattended installer. After downloading, quit AMP22 before replacing the app on macOS or running the installer on Windows. Existing installations without this update checker need one manual upgrade to gain notifications. In-place automatic download/install is not enabled on either platform. macOS builds are Developer ID signed and notarized, so updated copies open normally; see [macOS installation](#macos-installation). Windows installers lack a trusted code-signing certificate; see the [SmartScreen installation instructions](#windows-installation-and-smartscreen).

## How film analysis works

1. `ffprobe` reads the frame rate (59.94 fps for A22) and duration.
2. `ffmpeg` decodes only the film's keyframes, typically one every couple of seconds, as small grayscale samples. Panning and zooming keep the same mix of line directions and change the picture gradually; a cut to another camera changes one or both sharply. Comparing neighboring samples therefore rules out a camera cut in most of the film within seconds.
3. The stretches that could hide a cut are decoded in full, several at a time, and scored by `ffmpeg` scene detection on a 64×36 downscale. Each frame gets the same time and score as in a scan of the whole film. Graphics hardware decodes some stretches alongside the processor if the [hardware test](#hardware-test) found that faster on your computer, with identical results. Films with unusually dense or sparse keyframes are scanned in full instead. With **Settings → Play-cut detection → Automatic** (the default), the scan keeps every candidate down to scene score `0.03`. AMP22 then tries nine sensitivities from `0.03` to `0.15` and keeps the one whose sideline/end zone pairs link the most expected plays in the game's play-by-play while leaving the fewest pairs unused. Ties favor the standard `0.1`. Some broadcasts need subtle cuts and others produce extra flashes, so this adapts per film without guessing a number. In split mode, each file is tuned against only its unit's plays. **Standard** (`0.1`), **More sensitive** (`0.06`) and **Custom** (down to `0.03`) use one fixed threshold instead. Existing cached analyses keep the method they were created with until re-analyzed.
4. Two small grayscale frames near 35% and 65% of each clip are classified as **sideline** or **end zone** by comparing vertical and horizontal edge energy. In end zone views the yard lines run horizontally.
5. Clips are paired (sideline followed by end zone) with dynamic programming. This handles extra cuts and stray short clips. A missed cut would leave a clip unpaired, or a pair whose halves differ in length or camera angle, so AMP22 decodes everything it skipped in such clips and matches again before accepting the result.
6. Plays are aligned to the pairs with a second dynamic program. This step accounts for plays that are unlikely to be on film (such as non-play penalties) and for the user's fixes. Automatic links still need review: a known Q1/Q2 mismatch in the Bengals game is unchanged by the processing improvement. Use **Link clip to play** and **No film** to correct it.

On a Windows laptop with a 4-core Intel Core i7-1185G7, analyzing the actual 2026 Browns at Ravens All-22 (99 minutes of 1080p at 59.94 fps) takes **less than 2 minutes, down from 4 with AMP22 2.1.0 and 23 before that**, with identical clips, camera pairs, and play links. Most of the gain comes from skipping film that cannot contain a cut, which every platform does. Decoding with Intel Quick Sync, which the [hardware test](#hardware-test) picks on this laptop, halves the rest. AMP22 also avoids an FFmpeg scaler that runs slowly on 6th- to 11th-generation Intel processors since a 2023 security update; Intel Macs use the same setting but were not measured. On a 10-core Apple M1 Pro, where the test picks the media engine, the same game takes **about 52 seconds instead of 85** with AMP22 2.1.0, again with identical clips, pairs, and play links. Times vary with the recording and computer. [Measurements, quality checks, and limitations](docs/film-performance.md) cover the hardware test, the eleven-game check on Apple silicon, other encodings, how to repeat the comparison on your own film, and earlier Apple M1 Pro experiments. Playback is unchanged: half-speed still occasionally drops frames, and short playback samples do not certify every configuration.

In split mode, the same analysis runs on each file and alignment runs independently on the appropriate offensive, defensive, or special-teams plays. Turnovers stay with the unit that began the play; unclassified plays remain unlinked rather than consuming another unit's clip.

The core logic is in `src/shared/` and has unit tests. You can also run the analysis from the command line:

```sh
npm run analyze -- "/path/to/TeamA22.mp4" --out analysis-out/team --frames 6
```

## Data sources

- NFL schedule: [nflverse `games.csv`](https://github.com/nflverse/nfldata/raw/master/data/games.csv)
- NFL play-by-play: `https://github.com/nflverse/nflverse-data/releases/download/pbp/play_by_play_{YEAR}.csv.gz`
- Player headshots: [nflverse player directory](https://github.com/nflverse/nflverse-data/releases/download/players/players.csv), using its NFL-hosted headshot URLs.
- Optional local participation: user-captured NFL Pro CSVs, imported alongside historical nflverse participation and FTN charting.
- Optional offensive-line position inference: published [nflverse depth charts](https://github.com/nflverse/nflverse-data/releases/tag/depth_charts), including modern timestamped ESPN charts and historical weekly charts. These describe depth-chart roles, not per-snap alignment.
- College (FBS and FCS): [cfbfastR / SportsDataverse](https://cfbfastr.sportsdataverse.org/reference/load_espn_cfb_pbp.html) publishes ESPN-derived [team metadata](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/espn_cfb_teams), [schedules](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/espn_cfb_schedules), and [enriched per-game play-by-play](https://github.com/sportsdataverse/cfbfastR-cfb-raw). AMP22 automatically augments those schedules with [NCAA schedules](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/ncaa_mfb_schedule) and [team metadata](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/ncaa_mfb_teams), and falls back to [NCAA play-by-play shaped for cfbfastR](https://cfbfastr.sportsdataverse.org/reference/load_ncaa_mfb_pbp_cfbfastr.html) when enriched ESPN-derived plays are unavailable. Shared games are deduplicated; plays from different feeds are not spliced together or matched by row number. ESPN game IDs remain unchanged, while NCAA-only games and fallback plays have separate namespaced IDs to avoid false film links or annotations. The NCAA feed starts in 2013; the ESPN-derived season picker goes back to 2004 where data is published. FBS/FCS team schedules may include lower-division opponents; complete Division II/III schedules are not supported. NCAA fallback has no EPA/WPA, and clocks or player details can be missing. Synthetic overtime drive summaries are excluded with a coverage notice. AMP22 caches these public downloads without an API key, account, subscription, or R installation. Play and metric coverage varies by game. The SportsDataverse data repository is licensed under [CC BY 4.0](https://github.com/sportsdataverse/sportsdataverse-data/blob/main/LICENSE).

## Development

Follow [the repository contribution instructions](AGENTS.md). User-visible PRs should update the relevant README features and usage, and refresh affected screenshots in `docs/screenshots/`; the PR template includes a checklist for this.

```sh
npm test           # unit tests (node:test)
npm run build:extension # shared unpacked Chrome/Edge/temporary macOS Safari extension
A22_TEST_EXPORT=1 npm test # also encode and inspect synthetic clips (macOS / Linux)
A22_TEST_WINDOWS=1 node --test test/angle-window.test.js # exercise native pop-outs (requires a desktop)
A22_TEST_WORKFLOWS=1 node --test test/film-workflows.test.js # native split playback and CSV/text/PDF exports (requires a desktop)
A22_TEST_ANALYSIS=1 node --test test/analysis-workflows.test.js # native Analysis Lab filters, ranges, evidence and PNG/SVG/CSV exports; no film access
A22_TEST_AI=1 node --test test/analytics-ai-workflows.test.js # native questions, cloud settings, usage, copy/TXT previews and cancellation
node --test test/cloud-ai.test.js # encrypted storage, consent, provider adapters and manual handoff (no paid requests)
npm run build:ai   # Apple silicon native helper; requires Xcode/command-line SDK 26+ on macOS
A22_TEST_APPLE_AI=1 node --test test/analytics-ai.test.js # 19-question actual-model intent benchmark, including players, situations and unsupported requests
npm run dist:mac   # macOS .dmg   (run on macOS)
npm run dist:win   # Windows NSIS installer (run on Windows)
```

 Install dependencies and build natively on each target platform: Apple Silicon macOS, Intel macOS, or Windows x64. Merely cross-targeting Electron does not replace the installed media binaries. FFprobe comes from `@derhuerst/ffprobe-static`, which downloads a binary matching the host OS and CPU. Both media tools are unpacked from Electron's ASAR archive so they can execute. The included GitHub Actions workflow (`.github/workflows/build.yml`) uses a matching native runner for each target, requires the packaged app, FFmpeg, and FFprobe to contain the target Mac architecture, and executes the packaged media tools. An Intel-only FFprobe cannot pass the Apple Silicon packaging check, even on a runner with Rosetta installed.

FFmpeg and FFprobe share upstream source but are distributed here by separate npm packages: `ffmpeg-static` and `@derhuerst/ffprobe-static`. Updating one does not update the other, and npm package versions are not the upstream media-tool versions. Release builds use the committed lockfile: `npm ci --ignore-scripts` installs packages, `node scripts/download-ci-media.js` downloads each package's pinned binary release and accompanying README/license through GitHub's official asset API, and `npm rebuild --foreground-scripts` runs the dependency install scripts, including Electron's installer. The API download avoids failures on GitHub's public release-download URLs and retries each media download up to three times with 20- and 40-second waits; exhausted retries, invalid archives, or tools that cannot execute fail the build. No media tools or install scripts are omitted. Newer upstream releases are not adopted automatically. To ship newer tools, update the relevant dependencies and lockfile, review the installed binaries' `-version` output, update `allowScripts` approvals if those package versions change, and run the media and export tests before publishing a new AMP22 release.

macOS packaging signs with a **Developer ID Application** certificate (`mac.type: "distribution"`), enables the hardened runtime with electron-builder's default Electron entitlements, and notarizes and staples the app using an Apple ID app-specific password. Electron-builder signs the app and all nested Mach-O code, including Electron helpers, unpacked FFmpeg/FFprobe, and the Apple Silicon analytics helper, with the same Team ID. CI reads these repository secrets on the macOS jobs only: `MAC_CERT_P12_BASE64` (base64-encoded `.p12` export of the Developer ID Application certificate and private key), `MAC_CERT_PASSWORD` (the `.p12` export password), `APPLE_ID` (the Account Holder's Apple ID email), `APPLE_APP_SPECIFIC_PASSWORD` (created at account.apple.com → Sign-In and Security → App-Specific Passwords; changing the Apple ID password revokes it), and `APPLE_TEAM_ID` (`7E6B9WD6B6`). A macOS build fails immediately if any are missing, so an unsigned DMG is never produced or published. CI sets `CSC_FOR_PULL_REQUEST=true` so same-repository PR builds are signed and notarized exactly like releases; PRs from forks do not receive secrets and their macOS builds fail. Windows builds receive none of these secrets. To verify the actual app inside a built DMG on macOS, run `node scripts/verify-mac-release.js arm64` (or `x64` for Intel). The verifier mounts the DMG read-only, requires a Developer ID signature with hardened runtime and one Team ID across the app, media tools, native helper, Electron helper bundles and frameworks, validates the stapled notarization ticket, requires `spctl` to report `source=Notarized Developer ID`, and ejects it. Local `npm run dist:mac` builds sign only if a Developer ID Application identity is in your keychain and notarize only if the `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, and `APPLE_TEAM_ID` environment variables are set.

### Automatic PR builds and manual releases

Merging or pushing to `master` does **not** build or publish a release. Pull requests automatically build and test separate Apple Silicon (`arm64`) and Intel (`x64`) macOS DMGs and the Windows x64 installer, but only upload workflow artifacts. Merge multiple PRs before releasing to ship their changes together without notifying users after every merge.

When ready to publish, open **Actions → build → Run workflow**, select **master**, and run it explicitly. With the GitHub CLI, use `gh workflow run build.yml --repo apulianas/AMP22 --ref master`. This builds the latest `master` and publishes the installers together on the repository's [Releases page](https://github.com/apulianas/AMP22/releases) only after all three builds and the browser extension pass, including verification that the apps inside both macOS DMGs are Developer ID signed, notarized, and stapled. Manual runs on other branches build artifacts but never publish releases.

The release version normally increments the highest stable Git tag (or the `package.json` baseline if there are no stable tags) by one patch; no version-bump commit is needed. To request a specific newer release, bump `package.json` and `package-lock.json` above all existing stable tags: that exact version is published without an extra patch increment. All installers use the same version. Rerunning a released commit reuses its version and replaces its assets. Manual builds on `master` are serialized to prevent competing release numbers.

Intel builds use `macos-15-intel` with Xcode 26 for the Icon Composer assets; native encoding tests run on both macOS architectures. GitHub has [scheduled its hosted Intel runner's retirement for August 2027](https://github.com/actions/runner-images/issues/13045), so continuing Intel builds after that will require another build host or a validated cross-build setup.

The published release notes are also the in-app changelog. Every newly created release includes the short macOS installation notice and the Windows unsigned-installer/SmartScreen disclosure before its generated changelog. The existing-release upload path adds either missing notice without duplicating existing notices or replacing curated notes. Edit a published release's description to refine those notes; subsequent update checks show the updated text. Keep production tags in stable `vMAJOR.MINOR.PATCH` form. Draft and prerelease versions are not offered by the update checker.

GitHub-generated notes collect the PRs since the previous release. After publication, the in-app update check offers the new version as usual. No release workflow is started automatically by a merge.

For agent-assisted releases, use the repo-local [amp22-release skill](.github/skills/amp22-release/SKILL.md): ask Copilot to **use amp22-release to make a new release**. It reviews every commit and included PR since the last published stable release, prepares feature/improvement bullets rather than just PR titles, updates relevant README sections and real-app screenshots, and includes both installation disclosures. If no version is supplied, it recommends a version based on the changes and asks before bumping or publishing. Preparation changes must reach `master` with your merge authorization before the skill dispatches the manual build; it verifies the published installers and curated notes afterwards.

CI runs `node scripts/download-ci-builder.js` to fetch Electron and the required installer tool archives through the same official GitHub asset API with bounded retries. It verifies Electron's archive against the locked npm package's SHA-256 checksum manifest and seeds electron-builder's documented archive cache; electron-builder still verifies its pinned toolset checksums before extraction. CI then packages with `--config scripts/ci-builder-config.js`, retaining the app's build settings and using the verified local Electron archive without redundant public-URL downloads. The preparer pins the toolset assets used by the locked electron-builder version and fails explicitly if that version changes; review these pins when upgrading electron-builder. No archive checksum verification is disabled.

README installation and release instructions cover this packaging change. Screenshots are not applicable: no AMP22 controls or in-app appearance changed.

### Download counts

GitHub tracks downloads separately for each release asset, so the `arm64` DMG, `x64` DMG, and Windows installer have independent counts. No app telemetry is required. With the GitHub CLI, show the latest release's filenames and download totals:

```sh
gh api repos/apulianas/AMP22/releases/latest \
  --jq '.assets[] | [.name, .download_count] | @tsv'
```

For every published release, including older versions:

```sh
gh api --paginate repos/apulianas/AMP22/releases \
  --jq '.[] | select(.draft == false) | .tag_name as $version | .assets[] | [$version, .name, .download_count] | @tsv'
```

These are download totals, not unique people, installations, or active users. Counts belong to individual assets; deleting and reuploading an installer (including a release-build rerun that replaces it) resets that asset's count. Keep old assets or record snapshots if you need historical comparisons.

Development hooks for automation:
- `A22_USER_DATA=/dir` uses a different userData folder.
- `A22_DEV_SCRIPT=/file.js` loads a module and calls it with `{ app, win, analysisDir }` after the window opens.
- `A22_HEADLESS=1` with `A22_DEV_SCRIPT` renders hidden, offscreen windows (including detached cameras), without activating the app on macOS. Use `win.webContents.capturePage(rect, { stayHidden: true, stayAwake: true })` for genuine screenshots without taking over the desktop. Native Electron workflow tests use this mode by default; set `A22_HEADLESS=0` to watch them and exercise OS fullscreen/minimize transitions, which cannot run offscreen. Normal app launches are unchanged.

### Branding and app icons

The AMP signature is the supplied vector artwork in `src/renderer/assets/amp.svg`, recolored orange (`#ff8a24`). The in-app toolbar wordmark has a transparent background so its orange AMP and purple 22 blend into the toolbar, without a black badge. Gradient highlights and subtle depth give the toolbar lettering a glossy, glass-inspired finish; the signature still uses the original vector shape. The app icon uses Icon Composer's glass rendering: two large purple (`#a970ff`) **2** numerals flank the signature's descending M-to-P stroke on a lifted charcoal-to-black gradient background. Translucent football field markings angle upward by 12 degrees across the entire icon, continuing behind AMP: stronger full-width lines every five yards, with one-yard hashes extending toward the edges and bleeding beyond the icon mask. Markings are subtler above and stronger below, without disappearing behind the signature. macOS and Windows use this same full-field composition. All-22 film terminology and the existing `A22_*` development hooks keep their original names.

Open `build/AMP22.icon` in Apple's **Icon Composer** to edit the separate orange AMP and purple 22 layers, their Liquid Glass materials, lighting, and the non-glass field texture behind the lettering. macOS packages compile this native document with Xcode 26+; the DMG volume uses `build/icon.icns`, and Windows uses the multi-resolution `build/icon.ico`. The development app uses `src/renderer/assets/icon.png`. Generated assets are committed so Windows builds do not need Apple tools.

After changing the signature, numeral artwork, or Composer materials, regenerate the exports on macOS with Xcode 26+ installed:

```sh
npm run build:icons
```

Set `ICON_COMPOSER_TOOL` to the full path of `ictool` inside Icon Composer if Xcode is installed somewhere other than `/Applications/Xcode.app`. The script rebuilds the AMP layer from the supplied signature, then renders the macOS 26 default appearance and generates PNG, ICNS, and ICO exports. Keep layout changes to the AMP layer in `scripts/build-icons.js`; edit the 22 layer and materials in the Composer document. Release builds require the full Xcode developer directory selected and its license accepted.
