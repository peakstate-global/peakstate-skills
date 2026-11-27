## What the template runtime already provides (do not reimplement)

- Tick-off per question AND per non-question section → **animates** it closed over
  .22s (header stays, toggle back anytime); progress counter in the sticky top bar.
  **Clicking the heading toggles it too** — the whole head is a target, with
  `cursor: pointer` to say so, and a drag-selection inside a heading leaves the tick
  alone and opens the comment popover instead.
- **The tick box is hidden until the head is hovered or focused, and stays visible
  once checked** — at which point the heading holds its offset, so the box never
  lands on the first word. The hover region extends past the box on the left, or the
  pointer crosses in and out of it and the box flickers.
- **A dirty marker on the copy+download combo** whenever the document holds something
  not yet copied back: a typed answer, a comment, a highlight, an unsaved draft or an
  edited document. Clean is stored as a **signature of the state**, not a flag, so a
  reload cannot show clean over changed content.
  - **It marks the pair, not one half of it.** Both buttons send the work back, so a
    dot on only one says the other does not. One element carries it: the buttons' own
    borders turn red, a red dot sits off the combo's top right corner, and a red glow
    surrounds the pair. **No ring is drawn around the group** — a hard ring outside the
    border is a second edge, and two edges on one control read as two controls.
  - **Copy, download or ⌘C turns the dot green with a white tick and the borders
    green. The glow stays red.** Two signals answer two different questions: green says
    "I copied it", red says "Claude has not read it yet". The tooltip changes with the
    state. The green tick is recorded against the signature it copied, so one more
    keystroke returns the control to red.
  - **Only a regenerated brief clears it. The reader never can.** Copying is not
    evidence the work arrived: a clipboard can be lost, a paste forgotten, a tab
    closed. So the FILE declares what has been taken — `consumed:` in the front matter
    changes when the brief is regenerated after the responses were read — and seeing a
    new token is what marks the state clean. Copying and downloading leave the marker
    exactly where it was.
    **Set `consumed:` to a fresh value every time you regenerate a brief in response to
    a reader's answers.** Forgetting it leaves the marker up on work you have already
    acted on, which trains the reader to ignore it.
  - **Its tooltip is a sentence saying what to do and why the marker is there**, not a
    label. It is measured against the pair's box, so it opens below them with its right
    edge on theirs and grows down and to the left: it can never clip the top of the
    viewport or cross the right edge. Hovering either button shows it, and both
    buttons' own tooltips stand down while it is up, so only one is ever on screen.
- Answer `<textarea class="answer">` under each question — **auto-injected by the
  runtime** into every `section.q` that doesn't already have one, so you never have
  to add it (add one manually only to control its exact placement). Persisted to
  localStorage as the user types.
- **Copy icon on every code block** → the runtime injects a top-right copy
  button into every `<pre>` (copies its `<code>`/text content, ✓ + toast on
  success). Just write plain `<pre><code>…</code></pre>` — never hand-roll a
  copy button.
- **Copy button on every `:::draft` block** → copies the message with its
  formatting: one `ClipboardItem` holding `text/html` and `text/plain`. Where the
  browser refuses the rich write (as `file://` often does), it falls back to the
  plain text through the same textarea copy the other buttons use.
- **Copy summary as markdown** → the copy icon on the summary page puts the verdict
  on the clipboard as markdown, and **appends a short References list of only the
  sources that part cites**, numbered as they are numbered on the page. The collapsed
  evidence block is dropped from the paste rather than flattened into it.
- **Copy + download combo button** → JSON of `{id, question, resolved, answer}`
  pairs plus all selection comments, all drafts and all note fields. The download
  half writes `<brief-id>-responses-<YYYY-MM-DD>.json`, for a brief read offline or
  answers worth keeping as a file. Both are icon-only with hover tooltips. The
  payload carries `build`, the brief's `data-build` token, which names the round
  the answers were given against (`check-coverage.py` reads it).
- **Diff** → a top-bar toggle (`#diffBtn`, `aria-pressed`, `data-tip`) offered only
  on a brief built from round two (`body[data-diff]`). On shows the round diff the
  build drew; off adds `body.diff-off`, which hides `.diff-del` blocks, retired
  sections and the contents pills and drops the tints, leaving the current text
  clean. Remembered per brief (`briefDiff:<brief-id>` in the store), on by
  default, and print follows it. Removed blocks and retired sections are skipped by
  the question count, answer boxes, footnote back-links, definition links, comment
  anchoring and the summary and draft copy. The marks are build output (see
  "Rounds" in `markdown-format.md`).
- **Comments drawer** (speech-bubble icon, or press `C`) → every comment and every
  unsaved draft in one scrollable list, with Show / Edit / Delete per row and
  Resume / Discard per draft. A comment whose highlight could not be restored is
  listed with a **not highlighted** badge rather than disappearing — the drawer is
  what makes a lost highlight cosmetic instead of a lost thought.
- **Draft rescue** — text typed into a comment popup is persisted on every
  keystroke. Clicking away, pressing Escape, or reloading keeps it as a draft in the
  drawer and in the exported JSON under `drafts`. Only the explicit **Discard**
  button throws it away.
- **Keyboard in the comment popup** — `Cmd/Ctrl+Enter` saves, `Escape` closes and
  keeps the draft.
- **Tooltips carry their shortcut.** Every top-bar control renders a CSS tooltip
  from `data-tip` naming what it does and its key (`Copy responses JSON · ⌘C`).
  **Never use the `title` attribute** — it is slow, unstyleable and hides the
  shortcut. The smoke suite asserts a rendered brief contains zero of them, which is
  how three survivors were found: the progress link, a resolved comment mark, and
  fifty footnote markers. A footnote took `aria-label` rather than a tooltip, because
  a superscript link into the references needs no hover hint.
- **Comment anchoring survives element boundaries.** Selections flatten to a
  whitespace-normalised string with an index map back into the text nodes, so a quote
  crossing a `<strong>` or spanning two paragraphs anchors as one comment and
  re-anchors on reload. The occurrence index is stored, so a repeated phrase
  re-anchors onto the copy that was actually selected.
- **Per-item note fields** — put `<textarea data-note="unique-key"
  data-note-label="human label">` anywhere (under an audio sample, a mockup, a
  table row) and the runtime persists it to localStorage and exports it under
  `notes: [{id, label, note}]`. Use these when the reader needs to jot against
  many items without one question per item. **Cmd/Ctrl-C with nothing selected (and focus
  outside a field) copies the same JSON.**
- **Tick-box groups** — wrap checkboxes and one hidden note field in
  `<fieldset data-note-group>`: `<label><input type="checkbox" value="Quality"> Quality</label>`
  per choice, plus `<textarea data-note="unique-key" data-note-label="label" hidden></textarea>`.
  The ticked values are saved in that note, comma-separated, so they persist and export
  under `notes` like any other note field. Add `class="suggested"` to a label to mark
  the author's proposal without ticking it. A pre-ticked default is only exported once
  the reader changes it, so an accepted suggestion would look the same as an unreviewed one.
  A group the reader empties (every box unticked) stores and exports the note `none`, so
  "unticked everything" stays distinct from "left alone" (absent from `notes`). On reload
  `none` ticks no box. A cleared free-standing note field still drops out of the export.
- Select any text → popover with **five highlighter colour chips, then a sixth
  chip that clears** — and a comment
  textarea; saved comments render as `<mark>` highlights, click to edit/delete;
  re-anchored on reload by whitespace-insensitive text match; unanchorable ones
  still survive in the JSON (`{selected_text, near_question, comment, highlight}`).
- **Highlights can be baked into the file, so they stop belonging to one browser.**
  A reader's marks live in localStorage, which does not follow them to another machine
  and does not survive the file being sent to somebody else. Once you have read them
  back, write them into the front matter as `highlights:` — a JSON array of
  `{text, hl, nth, comment, near}` — and the regenerated brief arrives already
  painted. **The file is the record**: deleting a baked highlight in the browser holds
  until the next regeneration, exactly as a replied comment behaves. A baked
  highlight the reader already has is not duplicated; matching is on the text plus its
  occurrence index.
- **The author can reply to a comment, and the reader can carry it on.** Front
  matter `replies:` is a JSON array of `{match, reply}`, matched on the first
  forty characters of the reader's comment and written to `data-replies` on
  `<body>`. A replied comment keeps its colour and its words: nothing is struck
  out. The mark gains a ↩ glyph tipped "Replied — click to read", the drawer
  badges the row "replied" and leaves it undimmed, and clicking either opens the
  popover as a thread — the quoted passage, the comment under a **You** label,
  the reply under a **Response** label, then a box headed "Continue the
  conversation" with Save and Cancel. Each follow-up is appended to the comment's
  `thread` array as `{by: "reader", text, at}` and appears above the box, in
  order. **Edit original** switches back to the ordinary edit box.
- **A replied comment exports only once the reader has followed it up**, and then
  carries `{selected_text, near_question, comment, reply, follow_up: [texts],
  highlight, anchored}`. With no follow-up it is settled and stays out of the
  payload. `addressed:` is the older form of the same thing, a reply with no
  words, and a legacy stored `resolved: true` reads the same way.
- **A sixth control ends the row: a circle with an X, which removes the highlight.**
  On a mark with no words it deletes the record; on a commented mark it keeps the
  comment and drops the colour. On a fresh selection it just closes.
- **A colour with no comment is a complete action.** Clicking a chip on a fresh
  selection with an empty box highlights and closes in one gesture, because
  flagging a passage is a different job from replying to it — that is why the
  chips are named by colour and carry no meaning. Type words first and a chip
  only sets the colour, leaving the box open. Clicking a chip on an existing
  highlight recolours it immediately.
- **The sixth chip takes the highlight off.** It is a circle with an × at the end
  of the row, same size and hit area as a colour, keyboard reachable, and it does
  the obvious thing at each of the three points it can be pressed: on a fresh
  selection it just closes; on an existing mark with no words it unpaints and
  deletes the record; on an existing mark that HAS a comment it unpaints and keeps
  the comment, which then travels in the JSON with `highlight: null` and is not
  re-painted on reload. Picking a colour again puts the highlight back.
- **The copy button carries a red dot whenever the document holds unsent work** —
  a typed answer, a note, a saved comment, a highlight, an unsaved draft, or an
  edited document block. Copying or downloading the responses clears it; the next
  change brings it back. Clean is stored as a signature of the state, not a flag,
  so a reload can never claim clean while the reader keeps typing. The dot's
  tooltip is a sentence saying what to do and why, opening below the button and
  growing down and to the left.
- **A section head ticks itself when clicked.** The whole heading row is the
  target and shows `cursor: pointer`; a drag that leaves a selection is a comment,
  not a tick, and is left alone.
- **The chips are not `hl-focus` / `hl-warn` / `hl-info`.** Those are table roles
  with a legend contract; reusing them here would make a legend ambiguous. The
  highlighter has its own `--hp-*` tokens, per theme, with the text colour
  inherited so no hue needs its own foreground.
- **Selecting text still copies normally.** The popover deliberately does not
  focus its textarea on a fresh selection (focusing collapses the selection and
  would break Cmd-C), so the user can copy the selection, use the popover's
  "Copy text" button, or click into the box to comment. Never add an autofocus
  or a `removeAllRanges()` to that path. Escape closes the popover.
- Table cells wrap and never truncate (see the question-writing rules above).
- Top-bar icon toggles: theme switcher (system → light → dark, default system)
  and fixed-width vs full-width; both persisted browser-wide (`briefUI` key).
  In full width the prose keeps its measure while every table, diagram, code block
  and any top-level `div` holding a table (a `:::html` block) spills out to the
  window's width. Add `data-nobleed` to a div to keep it at the measure.
- Progress reads "n/N questions resolved" and **is itself a jump-link to the next
  unresolved question** (advances as each is resolved, and once all are resolved it
  jumps to the first question, in muted colour) so a long brief never has to be
  scrolled to find what is outstanding or to re-read the answers.
  **Resolved = an answer has been typed OR the question has been ticked** — typing
  an answer *is* resolving it, and the counter updates live as you type. The tick
  remains meaningful on its own: it's how a question is resolved by accepting the
  stated assumption without typing anything. Light + dark theme, print-safe,
  `cursor: pointer` affordances, no external network assets.

## Definition links and the gutter contents rail (automatic, no authoring)

Both features build themselves after page load. An author writes nothing for them
beyond a normal Definitions block and normal headings.

- **Definition links.** Every term in the Definitions block
  (`section#s-definitions .defs-in .term h4`) is linked where the body uses it: a
  dotted underline, and the term's definition as a card on hover, on keyboard focus
  and on tap. A heading written `A / B` defines two names for one card. Matching is
  whole-word, case-insensitive, longest term first.
  - **First use per section only**, not every use. A page with every "bootstrap"
    underlined reads as noise, and the reader needs the card once per section.
    A brief with `define: every-use` in its front matter (`data-define` on
    `<body>`) links every eligible use instead, for a reader who arrives mid-page.
  - **Concept links.** A card carrying `data-href` gets a "Read the brief" link
    in its tooltip. Only `https:` and relative URLs are accepted, checked by the
    builder and again by the runtime, which strips an unsafe value from the card.
    In print the card shows the address as text, because paper has no tooltip.
    The link is reachable without a mouse: Enter on a term opens its card and
    focuses the link, Tab from a term with an open card does the same, and
    Shift+Tab or Escape returns to the term. Focus inside the card keeps it open.
    On touch, a tap on a term pins its card until a tap elsewhere.
  - **Skipped:** headings, code, links, buttons, table header cells, footnote
    markers, source lines (`.l5`), the Definitions block, the answers block, the
    contents, `:::draft` blocks, and any element that carries its own `<script>` (an interactive
    `:::html` widget owns its DOM). Add `data-noterms` to opt any other element out.
  - **Non-blocking.** A `TreeWalker` runs in small slices under
    `requestIdleCallback` (a `setTimeout` fallback), so a 500KB brief never freezes.
  - **Accessible.** Each linked word is focusable; the card shows on focus, stays
    while hovered, and closes with Escape (WCAG 1.4.13). The card uses the tooltip
    skill's engine (`tooltip-core.ts`, bundled into `brief.js` with esbuild as an
    IIFE); regenerate that block from the skill, never edit it in place. No `title=`.
- **Gutter contents rail.** A column of short lines in the left gutter, one per
  part (`h2.part`, long line) and section (`section > .sec-head h3`, short line),
  modelled on Navigator's mini contents sidebar.
  - The rail stays a column of lines at every width, never a full list: it is
    unobtrusive, and a standing list competes with the page.
  - Hover or keyboard focus opens a flyout styled like the page's Contents: a
    CONTENTS caption that stays pinned, parts as uppercase accent labels, sections
    in a ruled list. The lines swell around the pointer with no stagger, so they
    move with it; the current section is marked as the reader scrolls.
  - Clicking a line or a heading lands that heading 12px below the sticky top bar.
  - **Both width modes.** In full width, page content can reach the rail's strip
    (a bled table, prose in a narrow window); the rail fades out while anything
    sits under its lines and returns when the strip clears. Hidden below `48rem`
    and in print. The existing Contents section is unchanged.
  - The current section's entry is a band flush to the list's rule, with a small
    solid triangle coming out of the rule, pointing at the text.
  - **Layout.** While the gutter has room the content column stays centred. Only
    when the gutter is narrower than the rail does the column's left margin hold at
    `3.5rem`, so the content hangs right rather than sliding under the rail.
  - Motion respects `prefers-reduced-motion`.

## Image lightbox (automatic, no authoring)

**Every image in the document opens in a zoomable viewer when clicked**, so a brief that shows
renders, mockups, charts or screenshots needs no markup for it. Put the image in the page as an
ordinary `<img>`, ideally inside a `<figure>` with a `<figcaption>`, and the runtime does the rest.

- **Open:** click the image, or tab to it and press Enter. The cursor shows zoom-in over it.
- **Zoom:** click the image to toggle between fitted and actual size, anchored where you clicked.
  Wheel or trackpad pinch zooms about the pointer; on touch, pinch with two fingers. `+` and `-`
  zoom, `0` fits.
- **Pan:** drag while zoomed.
- **Step:** the left and right arrows, or the arrow buttons, move through every eligible image in
  the brief in document order, with a counter. Opened from a `:::gallery` block, they step through
  that gallery only.
- **Fit:** in the page, every image is capped at the width of its column (`main img` in
  `brief.css`), so no image runs off the edge in either width.
- **Close:** Esc, the close button, or a click on the backdrop. Focus returns to the image that
  opened it.
- **Caption:** the figure's `<figcaption>`, falling back to the image's `alt` text.

Skipped, deliberately: an image inside a link (the link wins), inside an editable `[data-doc]`
block (a click there starts the editor), in the topbar, and anything carrying `data-nolightbox`,
on the image or on an ancestor. The viewer is dark in both themes, and its controls sit at the top
because `data-tip` draws below its element. The smoke test covers it.

## Image comments (automatic, no authoring)

**A reader can comment on a whole image, not just on selected text.** Every image the lightbox
opens carries a speech-bubble icon in its top-right corner: an outline at reduced opacity when the
image has no comment (full opacity on hover or focus), a filled bubble in the accent colour when it
has one. The icon is placed from the image's box by the script, so it never changes the image's
size or the layout around it.

- **Comment:** click the corner icon, or open the lightbox and press `C` or the bubble button in
  its top bar. A panel docks below the image with Save, Cancel and, once a comment exists, Delete.
  `Cmd`/`Ctrl`+Enter saves. Saving an empty box on an existing comment deletes it.
- **Keys:** inside the panel the keys are for typing, so no viewer shortcut fires. Esc closes the
  panel and a second Esc closes the viewer. Stepping to another image shows that image's own
  comment.
- **Storage:** an image comment is an ordinary entry in `state.comments` with `kind: 'image'`, so
  persistence, the publish sync, the unsent-work marker, build stamping and the drawer all apply
  unchanged. The image is identified by its `src` attribute plus which occurrence of that `src` it
  is, so one image used twice holds two comments. A `data:` URI is stored as a short hash of
  itself, not the whole URI.
- **Export:** the same object as a text comment, with `selected_text` set to the alt text (or the
  caption), `highlight: null`, `anchored` true while the image is still in the file, plus
  `kind: "image"` and `image: {src, alt, caption}`.
- **Replies:** `data-replies` matches an image comment exactly as it matches a text comment, and
  the reader sees the thread in the lightbox panel, where further words are saved as a follow-up.
- **Drawer:** image comments list with a thumbnail and the alt text; Show opens the lightbox on
  that image with the panel open.

