# Changelog

All notable changes to Cadenza are documented here, most recent first. This is the
short, user-facing version — see `DEVLOG.md` for the full narrated development log
(what was reported, why each fix happened, and how it was verified).

## [Unreleased]

### Added
- **Import LLM-coded data.** A JSON file ("llm-codes", see the README) with a codebook and coded
  passages, from the home screen (as a new project) or the Codes panel (into the open one). Codes
  and codings proposed by the model carry an *LLM* badge; its justifications become notes. A passage
  whose words are not found in its document is skipped and listed.

## [0.13.3] - 2026-12-15

### Changed
- **The method is called by its name: the comprehensive interview.** Kaufmann's own name for it,
  *l'entretien compréhensif*, replaces "Kaufmann" alone where it named the method — the method box
  at the top of a project, the example button and its project, the guide's contents, the site and
  the README. His name stays where he is cited.

## [0.13.2] - 2026-12-15

### Changed
- **The Kaufmann example no longer codes systematically.** Its thematic grid (195 codes and items,
  18 clusters, a thematic map) is gone: the sheets and the plan carry the analysis, with a few codes
  and items left as an index (night shifts, families, practices such as double-checking).
- **Kaufmann, closer to the book.** Checked against *L'entretien compréhensif*:
  - A *fiche* is his: a passage, with the commentary below it. The note type is now *Fiche*, and
    *Analysis › Sheets* presents itself as the sheets of one interview, gathered by Cadenza — no
    longer as "one sheet per case", which is not in the book.
  - A second mark beside ★ (now *Striking*): **↻ Recurrent**, for a phrase said again from interview
    to interview with the same words — his main tool. *Analysis › Search* finds those words.
  - The example's hypotheses become an **evolving plan**: parts and sub-parts the sheets are filed in
    (one with two entries), the recurrent phrase « tenir » heard in all three interviews, a sheet on
    a contradiction in Thomas's interview, and a journal telling how the plan was redone.
  - The guide's Kaufmann part, the site, the README and the method's description say so. The guide
    adds that the results draft files the sheets without being the text — Kaufmann warns against
    alternating passage and commentary — and that Cadenza works on transcripts where he listens to
    the tapes.
  - The export buttons read *Export this interview* / *Export every interview*.

### Fixed
- **Compare cases, in Kaufmann, asks for a hypothesis, not a code.** With sheets but no cluster yet,
  it said "Create at least one code"; it now opens on clusters and explains to create one per
  hypothesis and file the sheets in it.
- **Results draft by case: a cluster made of notes now shows their passages.** A hypothesis built from
  commented passages (no codes) came out empty in each case; its passages now appear, each followed
  by its note.
- **In a narrow window, the method no longer overlaps the buttons.** Under the project's name, the
  file name and the *Method* box go onto two lines when space runs out, instead of the box spilling
  over the navigation beside them.

## [0.13.1] - 2026-12-15

### Added
- **Kaufmann: the interpretive sheet of each interview.** *Analysis › Sheets* shows, for one
  interview, what is written on the case as a whole, then every commented passage in the order of
  the text — where it is, its codes, the clusters (hypotheses) its note is filed in. A passage can be
  marked as a *key phrase* in one click. One sheet, or every sheet, exports to Word, HTML or PDF.
- **A fuller Kaufmann example.** Commented passages in each interview, key phrases, three hypotheses
  as clusters (under *Hypotheses in progress*), and case syntheses checked against the transcripts.

### Changed
- **AQA keeps its French name in English.** No established English translation of Paillé &
  Mucchielli's *analyse par questionnement analytique* exists; the English interface and the site
  now name it as such instead of an invented "analysis through analytic questioning".
- **The guide has a part on the comprehensive interview**: the steps, the sheet and *Compare cases*
  side by side, with two new screenshots.

## [0.13.0] - 2026-12-15

### Added
- **A fourth method: the comprehensive interview (Kaufmann).** Codes and inventory items, an
  *interpretive sheet* note type for each case, *Compare cases* first in Analysis, a results draft by
  case or by theme — and its own example project. Items now show only in this method and in *free*.
- **A reflexive journal, in every method.** *Analysis › Journal* gathers the reflexive notes and the
  notes on the whole project, month by month, with a field for a new entry. Every method now has the
  *Reflexive note* type (examples included).
- **AQA: split and merge questions.** *Split…* moves some answers into a new question beside it;
  *Merge…* folds a question into another (answers, sub-questions, synthetic answer). Both stay in the
  question's history and in the exports.
- **IPA: finer moves in the PETs → GETs workshop.** From an unfolded PET, drag a sub-theme onto a GET
  (it becomes a PET of its own there) or a single statement (it joins the participant's PET in that
  GET, or a new one).

### Changed
- **IPA: the Notes tab folds the exploratory notes not yet drawn into a statement** into one group
  under the tree, so the folders, PETs and GETs stay in view (a search still shows them in place).
- **The guide is fully in French**, with new screenshots, and covers the Kaufmann method, the journal,
  splitting and merging questions.
- Labels: *Codes* rather than *Codes & items* where a method has no items; *typed in* rather than
  *MANUAL* for a document written in the app.

### Fixed
- **The Notes tab no longer looks empty when no interview is open.** Its *This doc* filter, on by
  default, showed nothing until a document was opened, so right after opening a project every note
  seemed missing. With no interview open, every note shows (and *This doc* waits for one).
- **IPA's *Statements only* also hides codes on the board**: a project switched to IPA keeps its codes,
  hidden everywhere else.

## [0.12.2] - 2026-12-15

### Added
- **A project without a method is offered one.** A project made before methods existed opens with a
  banner: choose *thematic analysis*, *IPA* or *AQA* to see only its tools, keep every tool (*free*),
  or decide *later*. Once chosen, it is recorded in the project and not asked again.

## [0.12.1] - 2026-12-15

### Changed
- **IPA: one folder per interview, made for you.** In an IPA project, each interview gets its
  participant's folder as soon as it is imported (and every interview already there when a project
  switches to IPA; a folder already named after the participant is kept). A new experiential
  statement — written from the passage menu, the Notes tab, or a note turned into one — lands in its
  interview's folder, ready to be grouped into personal themes. Exploratory notes are left unfiled.
- **An example project per method.** *Explore an example project* opens the example of the method
  chosen above: thematic analysis (codes, themes, a thematic map and a reflexive journal), IPA
  (exploratory notes, statements, personal themes in each participant's folder, two group themes
  started), AQA (a canevas with sub-questions, answers, a reformulated question, a synthetic answer,
  answers left to file), or, for the free mode, the mixed example as before.
- **IPA: statements only on the board.** *Statements only*, in the board's toolbar of an IPA
  project (on by default), shows the experiential statements without the exploratory notes they
  are drawn from — the board then reads as the themes being built.
- A note's *Promote to code* and *Promote to question-cluster* show only where the method has codes
  and questions.

## [0.12.0] - 2026-12-15

### Added
- **Choose your method, see only its tools.** A new project starts by choosing its method:
  *thematic analysis* (inductive / reflexive), *IPA*, *AQA*, or *free* (every tool, as before; the
  mode of existing projects). Only what the method uses shows: thematic analysis has codes,
  clusters and reflexive notes; IPA works with notes only — no Codes panel — its three exploratory
  note types and experiential statements, the PETs → GETs workshop, the IPA tables and draft, and
  line numbers; AQA has the canevas workspace, question-and-answer notes, codes, the board and case
  comparison. Analysis and Export show the method's tabs, the passage menu its actions, *+ Cluster*
  its kinds. The method can be changed at the top of the project: that only changes what shows, and
  adds the note types the new method uses; nothing is ever removed.
- **The interface in French, by default**, or in English: FR | EN on the home screen and in the
  project's header (a per-computer choice). File dialogs follow it, and exports start in it.
- **AQA: answer a question of the canevas right from the passage.** In the note form, the question
  field suggests the canevas's questions, and a note asking one of them is filed under it at once;
  double-clicking a passage offers *Answer a question…*, with a list of the questions. In the AQA
  workspace, an answer to file worded like a question of the canevas can be filed under it in one
  click.
- **IPA: an "experiential statement" note type, drawn from the exploratory notes.** New projects
  have it (older ones can add it from the IPA workshop); double-clicking a passage offers *Write an
  experiential statement…*, with the passage's notes it is drawn from, kept with it and shown in the
  margin and in the note's window. A passage with only notes on it isn't highlighted in the text, so
  a note's name in the coding margin now works as a code's: click selects its passage, double-click
  opens the passage's menu, right-click opens the note.
- **IPA: each cluster says what it is.** In a project doing IPA (an experiential statement written,
  or a group theme made in the workshop), the Codes and Notes trees and the board label each cluster
  *PET · Camille*, *sub-theme*, *GET · 2/3* or *folder* (a participant's), read as the IPA workshop
  reads them, instead of a plain "cluster". With the note-type filter set to experiential statements,
  the Notes tree then reads as the IPA hierarchy: group theme › personal theme › sub-theme ›
  statements. A participant's folder is made with *+ Cluster* › *Interview folder*, choosing the
  interview it stands for (whatever its name), or from the IPA workshop (*Create their folder*,
  which files there their personal themes not yet gathered); a cluster named "Camille", "Dossier
  Camille" or "Entretien de Camille" is also taken for Camille's folder.
- **IPA results draft**: Export › Results draft › *IPA: by group theme* — one section per group
  experiential theme, each participant with the personal theme it gathers, their passages cited with
  where they are, each followed by its experiential statements, and prompts for convergence and
  divergence.
- **Line numbers.** The reader can number paragraphs or lines (*No numbers / ¶ numbers / Line
  numbers*, kept in the project); lines are the transcript wrapped at a fixed width, the same in
  every export. Quotes copied, IPA tables, the AQA workspace and the IPA draft then cite
  "l. 12–14" rather than "§3". Export › *Transcripts, numbered* gives every interview with those
  numbers, for an appendix.

## [0.11.0] - 2026-12-15

### Added
- **An AQA workspace** (Analysis → *AQA: questions*), for Paillé & Mucchielli's analysis through
  analytic questioning. On the left, the canevas: every question-cluster, nested, with how many
  answers it has and how many interviews they cover (an unanswered question stands out); new
  questions and sub-questions are written there. Below, the answers to file: notes asking a
  question that sit under none yet, to drag onto their question or turn into a new one. In the
  middle, the chosen question's answers, interview by interview, with their passage, and the
  interviews not yet questioned. On the right, its synthetic answer, which now opens the question's
  section in the results draft, and how the question was worded before: reformulating a question
  keeps its earlier wordings, with their dates, shown there and in the results draft — the
  canevas's evolution, for the method section.
- **An IPA workshop, from personal to group experiential themes** (Analysis → *IPA: PETs → GETs*),
  after step 7 of Smith, Flowers & Larkin (2022). Each participant's personal themes stand in a
  column of their own, as one lays the tables of PETs side by side; unfold one to read its
  statements and passages again. On the right, the group themes being built: name one, drag PETs
  onto it. Each says which participants it gathers (2/3), flags one carried by fewer than half of
  them (the authors' rule of thumb for larger samples, not a rule), and keeps a memo, as does the
  workshop itself. Nothing to declare: a PET is a cluster whose passages all come from one
  interview, a cluster named after a participant is just their folder, and gathering a PET nests it
  in the group theme's cluster, so the board, the codebook and the exports follow. The IPA tables
  export reads the group themes the same way and names the PETs not gathered yet.
- **IPA tables export** (Export → *IPA tables*), after Smith, Flowers & Larkin (2022): a table of
  personal experiential themes for each participant (each cluster holding their passages, its
  experiential statements, a quote and where it is, §), then the table of group experiential themes:
  each cluster against each participant with how many participants it gathers, and each group theme
  with what every participant contributes. Statements can be codes or notes filed in the themes.
- **Notes in full in the coding margin.** *Notes in full*, beside *Hide coding margin*, shows each
  note's whole text with its type (descriptive, linguistic, conceptual…), in its type's color, so the
  exploratory comments can be read beside the transcript as in IPA. The margin has its own, wider
  width in this mode. Notes on a passage come in the order of their types.
- **"This doc" in the Codes panel**, as in the Notes panel: only the codes used in the open document
  (and those not used yet), with the clusters holding them — to work on one participant's statements
  without the others'.

### Changed
- **Themes × cases reads the clusters.** The cross-case table (Analysis → Compare cases) has rows
  per cluster, nested ones indented, optionally with the codes and notes filed in each, and a last
  column saying in how many cases each appears. It used to read the code hierarchy only, so themes
  built as clusters, as the getting-started guide advises for IPA, never showed in it. *Contrast side
  by side* takes a cluster too, each passage labeled with the statements that put it there.
- **Notes filed in a cluster count as its passages** in comparisons and IPA tables.
- **Word tables**: column widths suited to their content, line breaks within cells, a little room
  inside cells, and the header row repeated on each page.

## [0.10.1] - 2026-12-08

### Changed
- **Renaming opens a small window with the whole name in view.** Renaming a code or item (✎), a
  cluster (double-click its name, in the Workspace, Analysis or on the board) or a note category
  used to happen in a field as narrow as the row, which cut long names off. The field now wraps and
  grows with the text; Enter renames, Esc cancels. Pointing at a code shows its full name.

## [0.10.0] - 2026-12-08

### Added
- **Cadenza fits on half a laptop screen**, beside a Word document. The list of interviews can
  be folded into a thin strip (« / »), and folds itself away when the window becomes narrow; the
  right panel never takes more than 40% of the window, the coding margin about a third of the
  reader, and the header's buttons go onto a second row instead of off the edge. The window can
  now be made as narrow as 600 px (it stopped at 960).
- **A passage menu, on double-click.** Double-clicking a coded passage (or a name in the coding
  margin) opens a small menu: the codes on the passage, each with **Remove from passage** and
  **Open**; a list to add another code, filtered as you type (every word must match, parent cluster
  included), Enter applying the first match or creating a new code; **Add a note**; **Copy the
  quote, with who said it** (« … » (Camille, §2)); and **Adjust the passage**, which lets you
  select the new boundaries, codes and notes following. After a fresh selection, a **Code…** button
  opens the same menu. Removing a code from a passage no longer means hunting for it.
- **Right-click in the reader opens the code**, as on the board: on a coded passage it opens the
  code's window (definition, verbatims), on a name in the coding margin the code or note.
  (Double-click now opens the passage menu, above.)

### Changed
- **Codes and notes exported together share one cluster tree.** With both checked, each
  cluster's notes now come inside it in the codebook, right under the quote they comment on (or under
  the code applied to their passage, without quotes), instead of in a second copy of the cluster tree
  repeating the same quotes. A note whose passage lies within no coded quote (one spanning several, say)
  follows the cluster's codes, with its whole passage; notes filed in no
  cluster close the section. In a question-cluster, an answer doesn't repeat the question. A note's
  passage now always comes before the note, with its source (in the notes-only export too), and in a
  project without codes the section is simply called "Notes".
- **In exports, "Analytic note:" is in bold**, so a note stands out from the quotes around it.

- **The results draft reads like the results section of a qualitative article.** It opens with a
  table of participants (short name, full title, case attributes) and an overview of the clusters
  with their definitions. Under each cluster, quotes now come item by item, the item naming the
  interviews it appears in, instead of interview by interview with no word of what they illustrate.
  Each quote is signed with the interviewee's short name ("Camille" for "Interview — Camille (ICU)")
  and the case attributes picked at export, rather than a paragraph number. The few quotes kept per
  item are taken in turn from each interview, and a cluster can be limited to its few most shared (or
  first filed) items, the others only named on an "Other items" line, without their notes. Notes sit right under the quote they comment on,
  instead of a separate block repeating the passages. Each cluster gets a prompt to introduce it and
  one to interpret it; the excerpt counts are gone. "By theme" is now "By cluster", which suits IPA,
  AQA and other methods too.

### Fixed
- **The context words around an exported quote no longer spill into the next paragraph**, which put
  the interviewer's following question inside the interviewee's quote. The context now stays within
  the passage's own paragraph(s), shows "…" only where it was cut, and leaves no space before a
  comma or period right after the coded part ("[…], and"). The same applies to the context shown
  in the code and note windows.

## [0.9.1] - 2026-12-07

### Added
- **A coding margin beside the transcript.** To the left of the text, each paragraph lists the
  codes and items applied to it and the notes written on its passages, with a thin colored bar
  beside the text for each, as tall as the passage it covers (dotted for a note). Before, when codes
  overlapped, only the first one's color showed. Pointing at a name outlines its passage and
  brightens its bar; pointing at a passage highlights its names. Click a code's name to select the
  passage, double-click to open the code; click a note to open it. A passage spanning several
  paragraphs is named once, where it starts, and its bar runs all the way down. "Hide coding
  margin" turns it off, and the handle between names and bars changes its width (double-click to
  reset); both are remembered.

### Changed
- **The exported codebook follows your clusters.** It now lists the clusters in their hierarchy,
  numbered, each with its definition and the codes and items filed in it (with their sub-codes),
  then the codes outside any cluster. Before, it showed only the code tree, so the cluster structure
  and which codes sat in which cluster were lost. A project without clusters gets the code tree as
  before.

### Fixed
- **In Word, a long run of bold lines could jump to the next page**, leaving most of a page blank
  (a list of codes without definitions, or a label just before a page break).

## [0.9.0] - 2026-12-03

### Changed
- **The results draft is shorter and easier to follow.** Each passage appears once per section,
  even when it carries several of the section's codes; under a theme, quotes are grouped by
  interview, and only the first few per interview are kept ("Camille (7, 3 shown)" — 3 by default,
  adjustable, 0 for all). Each quote gives its paragraph number (§12) to find it again, and comes
  without surrounding context by default. Sections are numbered (1, 1.2, 1.2.1) following the
  clusters; a parent cluster with nothing filed directly in it is a plain part title, with no
  "nothing filed" line or prompt. The "to write" line is highlighted. By case, each interview's
  passages are now grouped by cluster (passages coded only outside clusters come last, by code).
  By question, an answer-note no longer repeats the section's own question. On the 500-code test
  project, the draft by theme goes from 1,794 quotes and 362 headings to 714 and 148.
- **Reports in French or English.** A language menu next to the file format sets the wording of
  the exported document (headings, labels, table headers) for both the standard report and the
  results draft; it starts in the computer's language. Your own data is exported as written.
- **Notes in the results draft say where they come from.** Each note has its own bold label naming
  its interview ("Analytic note — Camille") or code; a note written on a passage first shows that
  passage with its paragraph number. Two notes no longer run together.
- **No double numbering.** If your cluster names already carry their own numbers ([1], 1., 1.2,
  IV., a)…), the draft does not add its own section numbers.
- **Airier Word documents.** Paragraphs and quotes have a little space after them, and a cluster's
  definition is set in grey italics under its heading, apart from your notes.

### Fixed
- **The Export tab could not scroll**, so on a small window the bottom of the page (the spreadsheet
  and REFI-QDA exports, and sometimes the Export button) was out of reach.

### Added
- **A website for people who don't know GitHub** (https://seelebrn.github.io/cadenza/), in French and
  English: one download button for the visitor's system that always offers the latest version,
  install steps per system with the first-launch security warning at the step where it appears, and
  an overview of what Cadenza does.

## [0.8.2] - 2026-11-09

### Fixed
- **Cluster names missing between 15% and 35% zoom.** A nested cluster's name that did not fit whole
  on two lines was left out, and the cluster's own header is hidden at those zooms, so some clusters
  (long question names especially) had no name at all. The name now tries three lines, then a smaller
  size, and is cut with "…" only as a last resort. On the 500-code test project, 146 of 148 clusters
  are named at 21% (was 136), 105 at 16% (was 88).

## [0.8.1] - 2026-10-09

### Changed
- **The board zoomed far out is a readable map.** Below 15%, the cards inside clusters are no longer
  drawn (they were only colored confetti at that scale): each cluster is filled with its color, and
  the innermost ones say how many codes and notes they hold. Card-to-card links are hidden there;
  the labeled links between clusters stay.
- **Cluster names when zoomed out** are now shown for any cluster whose name fits on screen, at any
  depth, not just the top two levels. They wrap onto two lines instead of being cut short, and no
  longer cover each other: a nested cluster's name moves below its parent's, and a small cluster's
  name gives way to a bigger one's.
- **The board's help text** is folded behind a **?** button, giving its lines back to the board.

## [0.8.0] - 2026-10-08

### Added
- **A getting-started guide in French** (docs/Cadenza-guide-de-demarrage.pptx, 32 slides):
  installing on Windows, Mac and Linux, the basics, and how to run a thematic analysis, an IPA and
  an analyse par questionnement analytique in Cadenza, with beginner tips.
- **A step-by-step install guide** at the top of the README, in English and French, for people who
  have never used GitHub, starting with the first-launch security warning.
- **A readable overview when zoomed far out.** The board now zooms out to 5%, so **Fit view**
  shows even a board of a thousand cards whole. Below 50%, cards are drawn as blocks in their
  code's color instead of unreadable text; below 35%, the names of the top two levels of clusters
  are shown in large type in place of the regular headers. Dragging works as usual, and an
  **Export as PDF** taken while zoomed out still shows every card in full.
- **Plan** (board toolbar): the clusters alone, nested, each with its full name and how many codes
  and notes it holds — the structure of the whole project at a glance, with no cards. Click a
  cluster to go back to the board, framed on it. Ctrl+wheel zooms.

### Changed
- **The board's automatic layout fits a screen instead of running off to one side.** Clusters
  inside a superordinate, and the top-level clusters themselves, used to be set out in a
  near-square grid whose every column was as wide as the widest cluster; since clusters full of
  cards are wider than tall, each nesting level roughly doubled the width. A 500-code project
  came out as a strip of 39,000 × 3,200 px. Each level is now arranged in whichever number of
  columns brings it closest to a screen's shape, with each column only as wide as what it holds:
  the same project now lays out as a block of about 9,600 × 8,100 px, with no change to what is
  nested where or in what order. A board whose layout was saved before this keeps its positions;
  **Reset placement** applies the new layout.

### Fixed
- **Compact on the Main board stacked the clusters on top of each other.** Compact sizes frames
  down to their header, but the Main board always shows every cluster with its codes and notes,
  so the clusters were drawn full size at header-sized positions. The Compact/Full switch is now
  offered only on other boards, and a project saved with Compact on its Main board has that
  board's layout recomputed when opened.

## [0.7.1] - 2026-10-06

### Added
- **A way to send feedback**: "Report a bug" and "Suggest something" links on the home screen and
  the Export tab open a prefilled GitHub issue in your browser, with the Cadenza version and
  platform already filled in. The app still never contacts anything on its own.
- Screenshots in the README.

### Fixed
- Running unpackaged (`npm run dev` or `electron out/main/index.js`), the app reported
  Electron's version instead of its own, in REFI-QDA exports' origin and now in feedback links.

## [0.7.0] - 2026-09-22

### Added
- **Find on board** (Ctrl+F on the Board tab): type a code, note or cluster name, press Enter,
  and the board scrolls it to the middle of the view (zooming in no further than 100%) and rings
  it for a moment. The same jump from elsewhere: "Board" on a code in the Workspace codebook,
  "Show" on a cluster row, "Show on board" on a cluster card in Analysis › Clusters.
- **Open a cluster on a board of its own**: "Open" on a cluster row (Workspace codebook or Notes
  tab), "Open on a board" in Analysis › Clusters, or ⧉ on a cluster's frame. A new board named
  after the cluster holds it, its sub-clusters and all their codes and notes, laid out and fitted
  to view — a working board for one branch of a large project, in the spirit of MAXQDA's
  Creative Coding. The clusters on it are the project's own, so grouping there regroups
  everywhere; opening the same cluster again reuses its board, and Undo removes it.
- On such a board, dropping a card outside every cluster frame unfiles it in the whole project
  (the same rule as on the main board, but easy to do by accident there, and invisible from that
  board). A notice now says so, with Undo and "Show on main board".

## [0.6.0] - 2026-09-18

### Added
- **Filtered retrieval** (Analysis → Retrieval): combine several codes, either *any* of them or
  *all* of them meeting on a passage (the passage itself or an overlapping one, as in the
  co-occurrence table), leave out passages where some other code meets, and narrow to some
  documents or to cases with given attribute values: "the nurses' passages coded Workload but not
  Support". Each passage is listed once with all its codes, the ones asked for highlighted. With
  no code chosen, every coded passage is listed.
- **Excel export of passages**: what the Retrieval view lists, or every coded passage (Export
  tab), as an .xlsx table, with one row per passage and columns for the document, each case
  attribute, the passage, its codes (sub-codes as "Parent › Child"), the clusters they're in, and
  the notes on it. The header row is frozen with filter buttons, and a second tab records the
  query behind the table. Opens in Excel, LibreOffice and Numbers.
- **Filter box in the Notes tab**, like the one in Codes & items: finds notes by their question,
  text or tags, and clusters by name, ignoring accents and case ("reunion" finds "réunion").
  A matching note shows inside its clusters; a cluster whose name matches shows with everything
  in it. Escape clears it. It sits in the existing filter row, next to "This doc / All" and the
  note category, so the tab gains no extra line.

### Changed
- **Large projects are much faster** (measured on 5 interviews, 500 codes, 500 notes, 1,300
  passages):
  - Opening the Workspace: 1.5 s → 0.1 s. Every code in the codebook carried a hidden "Merge
    into…" list of all the other codes (320,000 hidden entries for 500 codes); a code's action
    buttons now exist only while the pointer is on it.
  - Co-occurrence: opens in 0.1 s instead of 0.8 s, scrolls at ~22 ms a frame instead of 185 ms,
    and its checkboxes answer in ~70 ms instead of 0.5–0.9 s. Only the rows and columns in view
    are drawn, and the matrix is computed from the overlapping passages instead of comparing
    every pair of codes.
  - Compare cases: opens in 20 ms instead of 250 ms (rows drawn as they scroll into view, counts
    computed in one pass). The code column now has a fixed width; long names are cut with the
    full name on hover.
  - Search: typing no longer freezes on a short query with thousands of hits (1.4 s → 60 ms a
    keystroke). Hits are listed 200 at a time with "Show more", and the search itself is about
    ten times faster. Each document's total and "Code all N sentences" still count every hit.
- **The Notes tab is decluttered.** The note form, the new-cluster row and the note categories
  used to take up to half of the tab; they now sit folded behind one toolbar line (+ Note,
  + Cluster, Categories), and the notes list gets the room (587 px instead of 311 in a window of
  the default size). Highlighting a passage in the reader opens the note form with the quote on
  top, as before; the form folds again once the note is added, or with Cancel. "+ Note" turns
  amber while a passage is highlighted and the form is folded.
- The Retrieval view keeps its filters, its mode (by code or by note) and your place in the list
  when you leave it: "Go to passage", read it in the Workspace, come back, and you're where you
  were. Filters naming something deleted since are dropped; opening another project starts fresh.

### Fixed
- "Go to passage" (Retrieval, Search, Compare cases, Co-occurrence) opened the right document and
  marked the passage, but didn't scroll to it: a passage further down an interview stayed off
  screen. The reader now brings it to the middle of the view. Same for "Promote to code" from a
  note.
- Clicking a cell in Analysis → Co-occurrence seemed to do nothing: the shared passages were
  listed below the whole matrix, thousands of pixels down in a large codebook. They now open in a
  panel beside the matrix. The matrix also draws only the rows in view, so a codebook of a few
  hundred codes opens in under a second instead of several, and clicks respond at once.
- In a window of the default size, the "unsaved changes" note under the project name squeezed the
  buttons at the top (Undo, Redo, Save…) onto two lines as soon as something changed. The
  buttons now keep their place at any window size; the project name and file name are cut with
  "…" when space runs out (full text on hover), and "unsaved changes" stays visible. The line
  under the name shows the file's name, with the full path on hover.

## [0.5.0] - 2026-09-17

### Added
- **Full-text search** (Analysis → Search): find every occurrence of a word or phrase across all
  documents, shown in context and grouped by document, with the codes already on each passage.
  Ignores case and accents by default ("reunion" finds "réunion"); whole-word and match-case
  options; can be limited to one document. From a hit, jump to it in the reader, code the
  sentence it sits in, or code every hit's sentence at once (one undo step).
- **Case attributes**: record facts about each case (interviewee role, site, age band, date…)
  under a document's title in the Workspace. Compare cases can then group by an attribute —
  one column per value instead of per case, with passage and case counts — in both the
  themes × cases table and the side-by-side contrast of one code.
- **Code co-occurrence** (Analysis → Co-occurrence): a codes × codes table of how often two
  codes land on the same passage, shaded by frequency, with each code's own passage count on
  the diagonal. Click a cell to see the shared passages and jump to any of them. Also available
  as a table in the report export.
- **PDF import**: born-digital PDFs and OCR'd scans (their text layer) import as paragraphs,
  with paragraph breaks inferred from the page's own line spacing and hyphenated line ends
  re-joined. A scan with no text layer is refused with a clear message instead of importing
  empty.
- **REFI-QDA exchange (.qdpx)**: export a project in the standard format NVivo, MAXQDA, ATLAS.ti,
  QualCoder and data repositories accept (Export tab), and open a .qdpx from another tool as a
  new project (home screen). Documents, codes with their hierarchy, coded passages and codings,
  notes, case attributes and clusters travel. Clusters are written as categories in the codebook,
  the way QualCoder, NVivo and MAXQDA write theirs, with their nesting, colors and codes inside;
  a code filed in several clusters appears under the first one elsewhere, while re-importing into
  Cadenza restores every membership, analytic questions and filed notes. Notes reach QualCoder
  as journal entries, and a passage's notes as its memo. Categories from other tools come back as
  clusters, and passages land on exactly the words they covered, whatever line endings the
  source used. Imports report what was brought in and what had to be skipped (audio/video
  sources). Tested against QualCoder in both directions. Boards, cluster links, quotes filed
  directly under a cluster, and note tags have no equivalent in the standard and stay in the
  Cadenza project; passages with neither a code nor a note aren't exported, and names shared by
  two documents, codes, clusters or notes get a " (2)" suffix, since QualCoder requires them
  to be unique.

### Fixed
- Shift-dragging a code onto another to link them could rearrange the cluster so that two
  *other* codes ended up side by side and looked like the linked pair. Linking now moves as
  little as possible: if the two codes already touch, nothing moves; otherwise the code you aimed
  at stays put and the dragged code swaps places with one of its neighbors, so the pair always
  ends up side by side or one above the other. While Shift-dragging, the code the drop will link
  to is now highlighted too.
- Shift-dragging a code could link it to the code *below* but never to the one *beside* it. The
  link target is now the code under the pointer (or right next to it), whichever direction it
  is in; where the pointer sits on that code decides which side the dragged code snaps to.

## [0.4.7] - 2026-09-17

### Fixed
- After "Reset placement" (or in a project whose clusters had never been moved), a cluster growing
  or shrinking — a card dropped in or taken out — rearranged the whole top level, sometimes
  sending clusters into other columns. Now only a cluster it actually runs into moves, and just
  far enough to make room.
- A cluster nested inside itself (only possible in a damaged project file) silently vanished from
  the board. It's now shown, with the loop cut.
- In some older project files, dragging a cluster did nothing visible (the project held two stored
  positions for it). Duplicates are cleaned up when the project is opened.

## [0.4.6] - 2026-09-16

### Added
- Cluster names (and the header's buttons) stay readable and clickable when the board is
  zoomed far out — the header counter-scales with the zoom, so a large board can actually be
  worked at 30%. Long names truncate to the frame's width at low zoom (full name on hover).
  PDF export is unaffected.
- Double-click a cluster's empty space to zoom the board to fit it; "Fit view" brings the whole
  board back. Double-clicking the name still renames it.

### Fixed
- A superordinate already full of clusters couldn't take another one: wherever you dropped it,
  it landed on one of the sub-clusters and nested *there* instead. Dropping a cluster with the
  pointer on another cluster's header now always puts it directly in that cluster (which grows
  to hold it), and the preview outline shows the size it will really grow to.
- After "Reset placement", simply clicking a cluster (or double-clicking it, or grabbing its
  resize handle without dragging) could make neighboring clusters jump elsewhere. Clicking now
  changes nothing, and a real move or resize leaves the other clusters where they are.
- Creating a new top-level cluster (from the board or the Workspace) could rearrange the
  auto-placed clusters, and "+ New cluster" on the Main board could land on top of an existing
  one. The new cluster now goes into free space and nothing else moves.

## [0.4.5] - 2026-09-16

### Fixed
- A superordinate that had grown to hold a cluster (or a cluster that had grown to hold a card)
  kept that size after the cluster/card left. Containers now shrink back to the size you last
  drew once their contents leave.
- Shrinking a superordinate that is itself nested inside another, to take a cluster out, made
  that cluster top-level while still sitting inside the outer superordinate. It now moves out by
  one level and becomes the outer superordinate's child.
- A card or cluster dropped past the board's top/left edge landed at coordinates the canvas
  never reaches. Drops now stop at the edge.
- A cluster whose superordinate no longer existed (possible in an older project file) was
  silently never drawn; it's now shown as a top-level cluster.
- Deleting a superordinate cluster sent its sub-clusters to remote places on the board. They now
  stay exactly where they were.
- Nesting or un-nesting a cluster, or adding/removing a code or note in a cluster, from the
  Workspace tree used to rearrange the whole board. Now only the cluster or card concerned
  moves: into the destination's grid, or — when pulled out to the top level — kept right where
  it was (a card taken out of its last cluster goes to the unclustered area).

## [0.4.4] - 2026-09-16

### Fixed
- Snapping a code onto a code in another cluster from *below* it left the dragged code a member
  of the cluster it came from, even though it now sat inside the other one (snapping from above
  worked). It now joins the cluster it was dropped in either way.
- Nudging a nested cluster partway past its superordinate's edge (without moving it out) drew a
  stray connector line instead of growing the superordinate to keep containing it.
- Nesting or un-nesting a cluster could shift the other clusters already in the group it joined
  (a superordinate's existing sub-clusters, or the board's top level). They now stay put.
- Shrinking a superordinate so that a never-touched sub-cluster no longer fit detached it but
  made it jump to the board's top-left grid instead of staying where it was.
- Resizing a cluster to enclose one that has its own sub-clusters flattened the whole hierarchy
  into direct children; it now nests that cluster as one unit, sub-clusters kept inside it. A
  nested cluster resized bigger than its own superordinate could also reset the superordinate's
  position.
- A code dropped against the bottom/right edge of a cluster could hang partly outside it; the
  cluster now grows to fit it.
- A cluster growing into a neighbor — a superordinate grown to fit what it just enclosed, a
  cluster grown to fit a new member, or a frame resized/dropped so it partly covers one — left
  that neighbor silently hidden underneath. The neighbor is now pushed to the nearest free
  space instead (taking its own sub-clusters and cards with it), so nothing ends up behind
  another cluster.
- An auto-placed card in the unclustered area could land exactly on top of a card you had
  dragged there by hand; it now takes the next free slot.
- Dropping a code into a cluster with no free space left stacked it on top of the card it was
  released over (or, when it snapped, on top of the next card along). The card that was already
  there now moves over to free space and the cluster grows to fit — the dropped card stays where
  you put it. Cards never stack anywhere on the board after a drop.
- Dropping a code into a cluster nested in a superordinate grew the superordinate for that one
  cluster only — two of its other, untouched clusters could be pushed out past its bottom edge
  (with connector lines back to it) and it never grew to keep them. A superordinate now always
  grows to keep containing every cluster inside it.

### Changed
- Clusters nested inside a superordinate are now always arranged in a grid automatically too, and
  the superordinate sizes itself to hold them — so nothing can be pushed out of it (no more
  stray connector lines from a cluster to the superordinate it's supposedly in), a click on a
  cluster can't rearrange its neighbors, and "Reset placement" can no longer leave a nested
  cluster orphaned. Free placement, and resizing a cluster around others to nest them, are for
  the board's top level. To take a cluster out of its superordinate, drag it out (or shift+drag
  it), or shrink the superordinate so the cluster no longer fits inside the box you draw — it's
  highlighted amber while you drag ("Will be taken out"), detached in place on release, and
  the superordinate then shrinks to what's left.
- Cards inside a cluster are now always arranged in a grid automatically, and the cluster sizes
  itself to hold them — dropping a card into a cluster files it at its place in the grid rather
  than leaving it wherever it was released, so nothing can end up stranded, stacked, or pushed
  out, and "Reset placement" can no longer change where a clustered card sits. Grid order follows
  the codebook; Shift-linked cards sit side by side. Free placement still applies to cards that
  aren't in any cluster. (Hand-arranging cards *within* a cluster is no longer possible — use
  sub-clusters for that.)
- Linking two cards on the board is now an explicit gesture: hold **Shift** while dragging a card
  near another to snap-link them. A plain drop never creates a link anymore (it used to whenever
  the drop happened to land near another card — which also made it impossible to drop a code
  into a full cluster without linking it to whatever was underneath). Shift can be pressed or
  released partway through a drag; the snap preview follows it.
- Moving a single card out of its linked group is now **Ctrl/Cmd**+drag (was Shift+drag).
  Shift+drag on a *cluster* still pulls it out of its superordinate, as before.

## [0.4.3] - 2026-09-16

### Fixed
- Dropping an item into an already-placed cluster that was too small let existing member
  cards spill outside its box, instead of the cluster growing to fit.
- Resizing a nested cluster left its superordinate cluster frozen at its old size, even once
  the resized cluster no longer fit inside it. Superordinate clusters now grow to keep
  containing what's nested in them.
- Resizing or moving one cluster could shove a completely different, untouched cluster into
  overlapping another one — including when moving a cluster *out* of its superordinate
  (dropping it on empty space, or un-nesting it), which could also make a stray connector
  line appear between an unrelated, uninvolved parent/child pair. Clusters now stay put
  unless you move or resize them directly.
- Moving a code between clusters while snap-linking it to a code already in the destination
  could land a different code from that cluster exactly on top of another one, or leave the
  cluster it left behind auto-resized smaller with its remaining item poking outside it.
- Resizing a cluster to enclose several others at once left them overlapping or pushed
  outside its bounds instead of packed into a clean grid, and could make a stray connector
  line appear between one of them and the cluster it just joined.
- Shrinking a cluster below a child it already contained left that child still marked as
  nested (with a stray connector line to show for it) instead of being detached.
- Resizing a cluster to enclose several others at once could leave one of them looking like it
  vanished — its items sitting in place with no frame around them, and its (correctly
  repositioned) empty frame showing up elsewhere — if that cluster had any individually-dragged
  member cards. Members now relocate together with their cluster when it's newly nested.
- The default board's auto-packed grid could land two clusters exactly on top of each other
  whenever one of them already had a fixed position and a still-unplaced one was packed around
  it — including resizing a cluster to enclose several others, which could drop one of the
  newly-enclosed clusters right onto a neighbor already nested inside it. Clusters now always
  pack into genuinely free space in the grid.

## [0.4.2] - 2026-09-15

### Fixed
- Snapping a code onto an existing cluster member didn't actually add it to that cluster —
  only the *next* time that pair was dragged together did it properly join. Now it joins
  immediately, the first time it snaps.
- A group's cluster reassignment could leave a member still listed under its real previous
  category too, alongside the new one — surfacing as a linked code landing outside its
  cluster, or in the wrong one entirely, after Reset Placement. Reassignment now cleans up
  every category a member actually belongs to, not just the one the group as a whole was
  leaving.

## [0.4.1] - 2026-09-15

### Fixed
- On the Main board's auto-packed grid layout, picking up an item that was already close
  to a neighbor could immediately snap/link it before any dragging happened — and in the
  worst case, a plain click with no movement at all could silently move the item and
  create a link. Snapping now only kicks in once you've actually started dragging.
- Clicking an item inside a cluster on the Main board could make a *different* item jump
  on top of it. A member's position in the cluster's grid no longer shifts depending on
  which of its siblings have already been clicked/dragged.
- Snap-linking two items where one had never been individually touched could leave them
  visually "hanging apart" instead of snapped together, could leave other cluster members
  unable to move along with a dragged group, and could make the unlink "×" vanish later.
  Links now always start with two fully real, stable items.
- Dragging a linked group of items into a cluster could split it — some members joining the
  cluster, others left behind or landing in a different one — if the group was wide/tall
  enough for a trailing member to fall outside the cluster the group otherwise reads as
  entering. The whole group's membership now follows its topmost item.
- A group linked before the fixes above could have a member silently fail to move along
  with the rest of the group on drag.

## [0.4.0] - 2026-09-14

### Changed
- On the Main board, deleting an item or cluster now actually deletes the underlying
  code/note/cluster from the whole project (same as deleting it from the Workspace),
  rather than only ever affecting this board's own layout — a clearly distinct (red)
  confirmation explains what will happen before it does.

### Added
- A theme/question choice when creating a cluster from the Workspace sidebar or from
  Notes' own "+ Add cluster" (previously theme-only there; the board and Analysis >
  Clusters already had it).
- "Promote to question-cluster" on each note, next to "Promote to code" — turns the
  note's own analytic question into a formal question-cluster and files the note
  under it.

### Fixed
- All text fields could become briefly unresponsive (1-2 minutes) after confirming a
  delete or a "Reset placement" — replaced every remaining native confirm/alert dialog
  with an in-page confirmation bar.

## [0.3.1] - 2026-09-14

### Added
- Automatic project backups: a silent snapshot is kept before every save (autosave and
  explicit Save alike), throttled and capped so it never bloats the disk. A new "History"
  button lets you browse and restore one as a copy — it never silently overwrites your file.

## [0.3.0] - 2026-09-14

### Added
- Bundled example project — "Explore an example project" on the home screen opens a
  small fictional study (3 interviews, ~195 codes, ~105 notes, 15 clusters under 3
  superclusters) demonstrating coding, AQA question-clusters, and the thematic map.
- Remove a stale entry from Recent Projects without touching the file it points to.
- Automatic connector lines between a cluster and its superordinate once a layout (Tree)
  separates them, so the relationship stays visible without spatial containment.
- Curved `ClusterLink` routing: a relationship bows around another cluster it would
  otherwise cut through, and spreads apart when more than one link joins the same pair.
- Per-board **Curved / Straight** toggle for how `ClusterLink`s are drawn.
- Per-board **Compact / Full** cluster-frame sizing for a curated board — live: switching
  it resizes whatever's already on the board, not just future additions.
- Cluster "focus": hovering a cluster dims every other cluster and link, leaving it and
  its own relationships at full opacity.
- "Reset placement" now works on any board (previously the default board only).
- "Link clusters" mode and its style controls are available on the default board too,
  not just curated ones.

### Fixed
- Tree layout no longer visually orphans a nested cluster from its superordinate
  (several related causes: the parent kept its old contains-children size, the board
  canvas clipped the connector, the connector itself was invisible or cut off).
- `ClusterLink` arrows and labels no longer hide behind code/note cards, no longer cut
  through a cluster's interior, and no longer bow off the top of the canvas.
- PDF export no longer includes interactive UI chrome (delete buttons, the color
  picker, resize handles) — just the figure itself.
- The example project's codes now genuinely match the transcript excerpts they're
  attached to (previously assigned by position, not content).

### Changed
- `ClusterLink` label legibility improved (larger, bolder, clearer background).

## [0.2.3] - 2026-09-11

### Fixed
- Tree layout row spacing — a tall parent cluster's own row could overlap its
  children's row underneath it.
- "Delete board" now uses an inline confirmation bar instead of `window.confirm()`,
  which could leave the new-board text field unresponsive on Windows/Electron.

## [0.2.2] - 2026-09-11

### Added
- Delete a board.
- "Add all clusters" and "Add all clusters and items" as separate actions.

### Fixed
- Tree and Radial layouts now carry a cluster's codes/notes along with it.
- Radial layout no longer flattens nested clusters into a single ring, discarding
  their nesting.

## [0.2.1] - 2026-09-11

### Fixed
- Deleting a cluster from the default board did nothing; now works, with a
  confirmation prompt.
- "Add all clusters" on a secondary board no longer produces an overlapping layout.

## [0.2.0] - 2026-09-11

### Added
- Results Draft export — reorganizes coded material into a writing aid.
- Labeled cluster-to-cluster links and one-click Tree / Radial layouts, for building a
  thematic-map figure (Braun & Clarke style).
- Alignment and distribution smart guides when dragging clusters on a board.

### Fixed
- Cluster-link labeling — `window.prompt()` is silently non-functional in Electron's
  renderer; replaced with an inline label input.
- Radial layout could push a cluster off the negative edge of the canvas, making it
  permanently unreachable.

## [0.1.1] - 2026-09-10

### Fixed
- GitHub Releases are now auto-published instead of left as drafts.
- macOS build re-signed with a Cadenza-specific ad-hoc identity.

### Documented
- The unsigned-build Gatekeeper (macOS) / SmartScreen (Windows) warning is expected
  for a small unsigned app and not a sign anything is wrong.

## [0.1.0] - 2026-09-08

Initial release — all nine build phases:

- **Persistence** — create/open/save `.qdaproj` projects, autosave.
- **Document import** — `.docx` / `.odt` / `.txt`, paragraph-structured reader pane,
  per-paragraph source editing that re-anchors existing codings.
- **Coding** — select text → apply codes/items, hierarchical codebook, merge codes.
- **Notes / AQA** — question+answer memos attachable anywhere, promote note → code.
- **Retrieval & clusters** — browse every instance of a code/note; nested cluster
  (category) management, including question-kind clusters and note categories
  (Descriptive / Linguistic / Conceptual).
- **Visual board** — freeform drag-and-drop grouping board with automatic layout, a
  code-info window, undo/redo, project rename.
- **Cross-case comparison** — a contrastive view across documents.
- **Exporters** — annotated `.docx`, board PDF, codebook/notes/comparison reports.
- **Packaging** — Windows, macOS, and Linux builds published via CI.
