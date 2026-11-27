import { chromium } from 'playwright';
/* Tick boxes are revealed by hovering the question head, and the heading slides
   aside to make room. Hover first, as a reader does, so a click never races the
   reveal animation (it lost that race on a loaded machine). */
import { readFileSync, writeFileSync } from 'node:fs';
const url = 'file://' + process.argv[2] + '/test.html';
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.goto(url);
// topbar injected
const okTopbar = (await page.locator('.topbar h1').textContent()).startsWith('Brief runtime test');
const okProgress = (await page.locator('#progress').textContent()) === '0/1 questions resolved';
// answer persist
await page.fill('#ans-Q1', 'my test answer');
// tick
await page.hover('section[data-q="Q1"] .q-head'); await page.check('section[data-q="Q1"] .tick input');
/* Collapsing animates over .22s, so asserting straight after check() catches
   the body mid-fold and reports it visible. Wait for the settled height rather
   than for a duration: it is the thing the assertion actually means. */
await page.locator('section[data-q="Q1"] .q-body')
  .evaluate((e) => new Promise((done) => {
    const t = setTimeout(done, 1000);
    const tick = () => (e.getBoundingClientRect().height === 0
      ? (clearTimeout(t), done())
      : requestAnimationFrame(tick));
    tick();
  }));
const collapsed = await page.locator('section[data-q="Q1"] .q-body').isHidden();
const okProgress2 = (await page.locator('#progress').textContent()) === '1/1 questions resolved';
// all resolved: the counter still links, to the first question
const okProgressLink = (await page.locator('#progress').getAttribute('href')) === '#' + (await page.locator('section[data-q="Q1"]').getAttribute('id'));
// selection comment
await page.locator('section[data-sec="overview"] .sec-body p').first().selectText();
await page.mouse.up();
await page.waitForSelector('#cpop', { timeout: 3000 });
// the popover must NOT steal the selection — plain copy has to keep working
const selectionSurvives = await page.evaluate(() => {
  const s = window.getSelection();
  return !!s && !s.isCollapsed && s.toString().trim().length > 0;
});
await page.fill('#cpop textarea', 'a test comment');
await page.click('#cpop [data-act="save"]');
const markCount = await page.locator('mark.cmt').count();
// copy JSON via button
await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
await page.click('#copyBtn');
const json = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
// download JSON via button — same payload, named file
const [download] = await Promise.all([page.waitForEvent('download'), page.click('#downloadBtn')]);
const dlName = download.suggestedFilename();
const okDownload = /^[a-z0-9-]+-responses-\d{4}-\d{2}-\d{2}\.json$/.test(dlName);
// reload persistence
await page.reload();
const persistTick = await page.locator('section[data-q="Q1"]').evaluate(el => el.classList.contains('done'));
await page.hover('section[data-q="Q1"] .q-head'); await page.uncheck('section[data-q="Q1"] .tick input');
/* Un-ticking now animates the body back open over .22s. Selecting text before
   it settles scrolls to a position the layout is about to move, which leaves
   the pointer over the topbar and the comment popover never opens. */
await page.waitForTimeout(400);
const persistAns = await page.inputValue('#ans-Q1');
const reanchored = await page.locator('mark.cmt').count();
// cross-element selection: the .assume paragraph wraps <strong> children, so the
// old surroundContents() path threw and the comment was saved but never marked.
await page.locator('section[data-q="Q1"] p.assume').selectText();
await page.mouse.up();
await page.waitForSelector('#cpop', { timeout: 3000 });
await page.fill('#cpop textarea', 'crosses an element boundary');
await page.click('#cpop [data-act="save"]');
const crossMarks = await page.locator('mark.cmt').count() - reanchored;
// draft recovery: type, then dismiss without saving
await page.locator('section[data-sec="overview"] .sec-body p').last().selectText();
await page.mouse.up();
await page.waitForSelector('#cpop', { timeout: 3000 });
await page.fill('#cpop textarea', 'an abandoned draft');
await page.keyboard.press('Escape');
const popGone = await page.locator('#cpop').count() === 0;
await page.reload();
const crossReanchored = await page.locator('mark.cmt[data-cid]').count() >= 2;
// drawer lists saved comments and the recovered draft
await page.click('#cmtBtn');
await page.waitForSelector('#cdrawer .drow', { timeout: 3000 });
const drawerRows = await page.locator('#cdrawer .drow').count();
const draftRows = await page.locator('#cdrawer .drow.draft').count();
const draftText = await page.locator('#cdrawer .drow.draft .db').first().textContent();
// tooltips carry the shortcut, and no title attributes are used
const tipText = await page.locator('#copyBtn').getAttribute('data-tip');
const noTitleAttrs = await page.locator('.topbar [title]').count() === 0;
await page.click('#cdrawer [data-d="close"]');
await page.click('#copyBtn');
const json2 = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
const draftInJSON = (json2.drafts || []).some(d => d.comment === 'an abandoned draft');
console.log(JSON.stringify({ crossMarks, popGone, crossReanchored, drawerRows, draftRows,
  draftText, tipText, noTitleAttrs, draftInJSON }, null, 1));
console.log(JSON.stringify({ okTopbar, okProgress, collapsed, okProgress2, okProgressLink, markCount, selectionSurvives,
  jsonAnswer: json.answers[0], jsonComment: json.comments[0], okDownload, dlName,
  persistTick, persistAns, reanchored, errors }, null, 1));

// ── editable document: click-to-edit, toolbar, rail, tables ──────────────
// Only runs when the page carries a [data-doc]; a brief without one skips it.
if (await page.locator('[data-doc]').count()) {
  const doc = page.locator('[data-doc]').first();
  const railBars = await doc.locator('.doc-bar-i').count();          // rail built while reading
  const toolsHiddenAtRest = await doc.locator('.doc-tools').isHidden();

  // click the rendered text: it enters edit mode AND lands the caret there
  const para = doc.locator('.doc-view p').first();
  await para.scrollIntoViewIfNeeded();
  const box = await para.boundingBox();
  await page.mouse.click(box.x + box.width - 60, box.y + box.height / 2);
  const editable = await doc.locator('.doc-view').getAttribute('contenteditable');
  const toolsVisible = await doc.locator('.doc-tools').isVisible();
  const caretInPara = await page.evaluate(() => {
    const s = getSelection(); if (!s.rangeCount) return false;
    let n = s.getRangeAt(0).startContainer;
    while (n && n.nodeName !== 'P') n = n.parentNode;
    return !!n;
  });
  // the caret is where the click was, not at the start of the block
  const caretOffset = await page.evaluate(() => getSelection().getRangeAt(0).startOffset);
  await page.keyboard.type('EDITED-IN-PLACE');
  await page.waitForTimeout(120);
  const flag = await doc.locator('.doc-flag').textContent();

  // toolbar reflects the caret's context: put it in the H1, H1 lights up
  await page.evaluate(() => {
    const h = document.querySelector('[data-doc] .doc-view h1');
    const r = document.createRange(); r.setStart(h.firstChild, 1); r.collapse(true);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    document.querySelector('[data-doc] .doc-view').dispatchEvent(new Event('keyup', { bubbles: true }));
  });
  await page.waitForTimeout(80);
  const h1Active = await doc.locator('.doc-tool', { hasText: 'H1' }).first().evaluate(el => el.classList.contains('on'));

  // bold via the toolbar, on a selection, survives the round-trip to markdown
  await page.evaluate(() => {
    const el = document.querySelector('[data-doc] .doc-view p');
    const r = document.createRange(); r.setStart(el.firstChild, 0); r.setEnd(el.firstChild, 5);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  });
  await doc.locator('.doc-tool.t-b').click();
  await page.waitForTimeout(120);

  // Raw MD carries the same document, as markdown — including the table
  await doc.locator('.doc-srcbtn').click();
  const md = await doc.locator('.doc-src').inputValue();
  const mdHasEdit = md.includes('EDITED-IN-PLACE');
  const mdHasHeading = /^# Heading one/m.test(md);
  const mdHasList = /^- one$/m.test(md);
  const mdHasQuote = /^> a quote/m.test(md);
  const mdHasBold = /\*\*/.test(md);
  const mdHasTable = /^\| Col A \| Col B \|/m.test(md) && /^\|\s*---/m.test(md);
  const srcBtnLabel = await doc.locator('.doc-srcbtn').textContent();

  // back to rich, Done, reload: the edit persists, stored as markdown
  await doc.locator('.doc-srcbtn').click();
  const tableRendered = await doc.locator('.doc-view table td').count();
  await doc.locator('.doc-done').click();
  await page.reload();
  const persisted = (await doc.locator('.doc-view').textContent()).includes('EDITED-IN-PLACE');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.includes('test-brief')))));
  const editStored = Object.values(stored.edits || {}).some(v => typeof v === 'string' && v.includes('EDITED-IN-PLACE'));

  // heading rail: hovering opens the flyout of titles, active bar is marked
  await doc.locator('.doc-bar-i').first().hover();
  await page.waitForTimeout(100);
  const flyoutOpen = await doc.locator('.doc-fly').isVisible();
  const flyoutItems = await doc.locator('.doc-fly-i').count();
  const hasActiveBar = await doc.locator('.doc-bar-i.on').count();

  await doc.locator('.doc-revert').click();
  const afterRevert = await doc.locator('.doc-view').textContent();
  console.log(JSON.stringify({ railBars, toolsHiddenAtRest, editable, toolsVisible, caretInPara,
    caretMidBlock: caretOffset > 0, flag, h1Active, mdHasEdit, mdHasHeading, mdHasList, mdHasQuote,
    mdHasBold, mdHasTable, tableRendered, srcBtnLabel, persisted, editStored, flyoutOpen,
    flyoutItems, hasActiveBar, revertClean: !afterRevert.includes('EDITED-IN-PLACE') }, null, 1));
}

// comments drawer: one click opens it, one closes it. Re-rendering the button's
// icon used to detach the click target and close the drawer on the same click.
const cbtn = page.locator('#cmtBtn');
await cbtn.click(); await page.waitForTimeout(80);
const drawerOpensInOneClick = await page.locator('#cdrawer').isVisible();
await cbtn.click(); await page.waitForTimeout(80);
const drawerClosesInOneClick = await page.locator('#cdrawer').isHidden();
console.log(JSON.stringify({ drawerOpensInOneClick, drawerClosesInOneClick, jsErrors: errors }, null, 1));

// ── a comment the author replied to: marker, thread, follow-up ───────────
/* The fixture's data-replies names "a test comment", the comment saved further
   up. The reply only attaches on a load AFTER the comment exists, which is what
   a regenerated brief is. */
await page.reload();
await page.waitForSelector('mark.cmt.replied', { timeout: 3000 });
const repliedMarks = await page.locator('mark.cmt.replied').count();
const noLineThrough = await page.locator('mark.cmt.replied').first()
  .evaluate(el => getComputedStyle(el).textDecorationLine === 'none');
const repliedTip = await page.locator('mark.cmt.replied').first().getAttribute('data-tip');
// the drawer badges it and does not dim or strike the row
await page.click('#cmtBtn');
await page.waitForSelector('#cdrawer .drow', { timeout: 3000 });
const repliedBadge = await page.locator('#cdrawer .dbadge.done').first().textContent();
const dimmedRows = await page.locator('#cdrawer .drow.resolved').count();
const rowNotStruck = await page.locator('#cdrawer .drow .db').first()
  .evaluate(el => getComputedStyle(el).textDecorationLine === 'none');
await page.click('#cdrawer [data-d="close"]');
// clicking the mark opens the thread, not the edit box
await page.locator('mark.cmt.replied').first().click();
await page.waitForSelector('#cpop.thread', { timeout: 3000 });
const threadWho = await page.locator('#cpop .ctwho').first().textContent();
const threadOriginal = await page.locator('#cpop .ctmsg .cttext').first().textContent();
const threadReply = await page.locator('#cpop .ctreply .cttext').textContent();
/* The fixture names this comment in data-addressed AND in data-replies, so the
   wordless legacy entry is matched first. The written answer must still be the
   one on screen. */
const threadShowsReply = threadReply.includes('fixed in this revision')
  && threadReply.includes('A second line');
const writtenReplyBeatsAddressed = threadShowsReply
  && !(await page.locator('#cpop .ctreply .ctnone').count());
// a follow-up saves, stacks in the thread, and the box empties for the next one
await page.fill('#cpop textarea', 'a follow up from the reader');
await page.click('#cpop [data-act="save"]');
await page.waitForTimeout(200);
const threadMsgs = await page.locator('#cpop .ctmsg').count();
const threadBoxCleared = (await page.inputValue('#cpop textarea')) === '';
// an unanswered follow-up edits in place, and the export carries the new words
await page.click('#cpop .ctedit');
// while it is edited, the edit owns the only Save: the reply box and its Save hide
const editHidesReply = !(await page.isVisible('#ctreply')) && !(await page.isVisible('#cpop [data-act="save"]'))
  && (await page.locator('#cpop .ctedit.primary').textContent()) === 'Save';
await page.fill('#cpop .cteditbox', 'an edited follow up from the reader');
await page.click('#cpop .ctedit');
await page.waitForTimeout(100);
const replyBackAfterEdit = await page.isVisible('#ctreply') && await page.isVisible('#cpop [data-act="save"]');
const followUpEdited = (await page.locator('#cpop .ctmsg').count()) === threadMsgs
  && (await page.locator('#cpop .ctmsg .cttext').last().textContent()) === 'an edited follow up from the reader';
await page.keyboard.press('Escape');
await page.click('#copyBtn');
const json3 = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
const repliedOut = (json3.comments || []).filter(c => c.comment === 'a test comment')[0];
const followUpInJSON = !!repliedOut && repliedOut.follow_up[0] === 'an edited follow up from the reader'
  && typeof repliedOut.reply === 'string' && repliedOut.reply.length > 0;
const unrepliedUntouched = (json3.comments || [])
  .some(c => c.comment === 'crosses an element boundary' && !('reply' in c));
console.log(JSON.stringify({ repliedMarks, noLineThrough, repliedTip, repliedBadge, dimmedRows,
  rowNotStruck, threadWho, threadOriginal, threadShowsReply, writtenReplyBeatsAddressed,
  threadMsgs, threadBoxCleared, followUpEdited, editHidesReply, replyBackAfterEdit,
  followUpInJSON, unrepliedUntouched, jsErrors: errors }, null, 1));

// ── summary page: placement, and "Copy summary as markdown" ─────────────
/* The copy path only exists on a page carrying a .summary-page, so the fixture
   losing one would skip this whole block — and a skipped check reads exactly
   like a passing one. Refuse to finish instead. */
const summaryCount = await page.locator('.summary-page').count();
const tocCount = await page.locator('section[data-sec="toc"]').count();
if (!summaryCount || !tocCount) {
  console.error('FIXTURE BROKEN: test.html must carry a .summary-page and a ' +
    'section[data-sec="toc"]. The summary copy assertions cannot run without them.');
  await browser.close();
  process.exit(1);
}

// the contents sit ABOVE the summary page, and the definitions INSIDE it
const contentsAboveSummary = await page.evaluate(() =>
  document.querySelector('section[data-sec="toc"]')
    .compareDocumentPosition(document.querySelector('.summary-page'))
    === Node.DOCUMENT_POSITION_FOLLOWING);
const definitionsInsideSummary =
  await page.locator('.summary-page section[data-sec="definitions"]').count() === 1;
// the part lede that cites sources carries its own collapsed evidence block
const ledeHasEvidence =
  await page.locator('.summary-page > details.l5').count() === 1;

await page.click('.summary-page .pagecopy');
const smd = await page.evaluate(() => navigator.clipboard.readText());
const refsBlock = (smd.split('## References')[1] || '').trim();
const summaryHasRefs = /\n## References\n/.test(smd);
// only the sources this part cites — 1 and 3, never the uncited 2
const refNumbers = refsBlock.split('\n').filter(l => /^\d+\. /.test(l.trim()))
  .map(l => parseInt(l.trim(), 10));
const refsOnlyCited = JSON.stringify(refNumbers) === JSON.stringify([1, 3]);
const uncitedAbsent = !/Uncited Author/.test(smd);
// the collapsed evidence block is DROPPED, not flattened into the paste
const evidenceDropped = !/dropped from the paste/.test(smd)
  && !/likewise dropped/.test(smd) && !/2 quotes/.test(smd);
const summaryHasVerdict = /The runtime ships the summary copy button/.test(smd);
const summaryHasDefinitions = /Summary page/.test(smd.split('## References')[0]);
console.log(JSON.stringify({ contentsAboveSummary, definitionsInsideSummary, ledeHasEvidence,
  summaryHasRefs, refNumbers, refsOnlyCited, uncitedAbsent, evidenceDropped,
  summaryHasVerdict, summaryHasDefinitions }, null, 1));

/* image lightbox: fresh load, then drive it the way a reader does */
await page.goto(url);
await page.setViewportSize({ width: 1200, height: 800 });
await page.click('#lbA');
const lbOpens = await page.locator('.lb.open').isVisible();
const lbSrcA = (await page.locator('.lb-img').getAttribute('src')) === (await page.locator('#lbA').getAttribute('src'));
const lbCaption = (await page.locator('.lb-cap').textContent()) === 'Fixture image A';
const lbCount = (await page.locator('.lb-count').textContent()) === '1 / 5';
const fitT = await page.locator('.lb-img').evaluate(e => e.style.transform);
await page.mouse.move(600, 400); await page.mouse.wheel(0, -400);
await page.waitForTimeout(50);
const lbWheelZooms = (await page.locator('.lb-img').evaluate(e => e.style.transform)) !== fitT &&
  (await page.locator('.lb.zoomed').count()) === 1;
await page.keyboard.press('0');
const lbFitKey = (await page.locator('.lb.zoomed').count()) === 0;
await page.keyboard.press('ArrowRight');
const lbSteps = (await page.locator('.lb-count').textContent()) === '2 / 5' &&
  (await page.locator('.lb-cap').textContent()) === 'Fixture image B';
await page.keyboard.press('Escape');
const lbCloses = (await page.locator('.lb.open').count()) === 0;
const lbFocusBack = await page.evaluate(() => document.activeElement && document.activeElement.id === 'lbA');
const lbScrollUnlocked = await page.evaluate(() => !document.documentElement.classList.contains('lb-lock'));
await page.focus('#lbB'); await page.keyboard.press('Enter');
const lbKeyboardOpens = (await page.locator('.lb.open').count()) === 1;
await page.locator('.lb-stage').click({ position: { x: 5, y: 5 } });
const lbBackdropCloses = (await page.locator('.lb.open').count()) === 0;
const lbLinkedSkipped = await page.evaluate(() => !document.querySelector('#lbLinked').classList.contains('lb-zoomable'));
const lbNoTitleAttr = await page.evaluate(() => !document.querySelector('.lb [title]'));
console.log(JSON.stringify({ lbOpens, lbSrcA, lbCaption, lbCount, lbWheelZooms, lbFitKey, lbSteps,
  lbCloses, lbFocusBack, lbScrollUnlocked, lbKeyboardOpens, lbBackdropCloses, lbLinkedSkipped,
  lbNoTitleAttr, jsErrors: errors }, null, 1));

/* ── image comments: corner icon, lightbox panel, export, persistence ─────
   The fixture carries two full-width figures and three 31% thumbnails, the
   first and third sharing a src, so they must hold separate comments. */
await page.goto(url);
await page.setViewportSize({ width: 1200, height: 800 });
await page.waitForTimeout(150);
const imgIds = ['lbA', 'lbB', 'lbT1', 'lbT2', 'lbT3'];
const boxes = () => page.evaluate((ids) => ids.map((id) => {
  const r = document.getElementById(id).getBoundingClientRect();
  return [r.x + scrollX, r.y + scrollY, r.width, r.height].map(Math.round).join(',');
}).join('|'), imgIds);
const withIcons = await boxes();
const withoutIcons = await page.evaluate(async () => {
  const st = document.createElement('style'); st.id = 'noicons';
  st.textContent = '.lb-cmt{display:none!important}';
  document.head.appendChild(st);
  const out = ['lbA', 'lbB', 'lbT1', 'lbT2', 'lbT3'].map((id) => {
    const r = document.getElementById(id).getBoundingClientRect();
    return [r.x + scrollX, r.y + scrollY, r.width, r.height].map(Math.round).join(',');
  }).join('|');
  st.remove();
  return out;
});
const icNoLayoutShift = withIcons === withoutIcons;
const icOnEveryImage = (await page.locator('.lb-cmt').count()) === 5 &&
  await page.evaluate(() => !(document.querySelector('#lbLinked').nextElementSibling || {}).classList?.contains('lb-cmt'));
const icCornerPlaced = await page.evaluate(() => {
  const ir = document.querySelector('#lbT1').getBoundingClientRect();
  const br = document.querySelector('#lbT1 + .lb-cmt').getBoundingClientRect();
  return br.right <= ir.right && br.right > ir.right - 20 && br.top >= ir.top && br.top < ir.top + 20;
});
const opacityOf = (sel) => page.locator(sel).evaluate((e) => +getComputedStyle(e).opacity);
await page.mouse.move(2, 790); await page.waitForTimeout(250);
const icDimAtRest = (await opacityOf('#lbT1 + .lb-cmt')) < 1;
await page.hover('#lbT1'); await page.waitForTimeout(250);
const icFullOnHover = (await opacityOf('#lbT1 + .lb-cmt')) === 1;
await page.click('#lbT1 + .lb-cmt');
const icOpensPanel = (await page.locator('.lb.open').count()) === 1 &&
  await page.locator('.lb-panel').isVisible() &&
  (await page.locator('.lb-count').textContent()) === '3 / 5' &&
  await page.evaluate(() => document.activeElement && document.activeElement.id === 'lbCmtText');
const panelBelowImage = await page.evaluate(() =>
  document.querySelector('.lb-panel').getBoundingClientRect().top >=
  document.querySelector('.lb-stage').getBoundingClientRect().bottom - 1);
await page.keyboard.type('a nice colour on this image');
await page.keyboard.press('ArrowRight');
await page.keyboard.press('+');
const panelKeysContained = (await page.locator('.lb-count').textContent()) === '3 / 5' &&
  (await page.locator('.lb.zoomed').count()) === 0 && await page.locator('.lb-panel').isVisible();
await page.click('.lb-panel [data-p="save"]');
const saveClosesAndRefocuses = await page.locator('.lb-panel').isHidden() &&
  await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('lb-cmtb'));
const barFilled = (await page.locator('.lb-cmtb.has').count()) === 1;
const barTip = await page.locator('.lb-cmtb').getAttribute('data-tip');
await page.keyboard.press('ArrowRight');
const stepShowsOwnState = (await page.locator('.lb-count').textContent()) === '4 / 5' &&
  (await page.locator('.lb-cmtb.has').count()) === 0;
await page.keyboard.press('c');
const cKeyOpens = await page.locator('.lb-panel').isVisible() &&
  (await page.inputValue('#lbCmtText')) === '' && await page.locator('.lb-panel [data-p="del"]').isHidden();
await page.keyboard.type('thumb two reply target, and more');
await page.keyboard.press('Control+Enter');
await page.keyboard.press('c');
await page.keyboard.press('Escape');
const escClosesPanelFirst = await page.locator('.lb-panel').isHidden() && (await page.locator('.lb.open').count()) === 1;
await page.keyboard.press('Escape');
const secondEscCloses = (await page.locator('.lb.open').count()) === 0;
await page.mouse.move(2, 790); await page.waitForTimeout(250);
const icFilledOutside = (await page.locator('#lbT1 + .lb-cmt.has').count()) === 1 &&
  (await page.locator('#lbT2 + .lb-cmt.has').count()) === 1 &&
  (await page.locator('#lbT3 + .lb-cmt.has').count()) === 0;
const icFilledAlwaysVisible = (await opacityOf('#lbT1 + .lb-cmt')) === 1;
const noShiftAfterComment = (await boxes()) === withIcons;
// reopen from the icon and edit
await page.click('#lbT1 + .lb-cmt');
const reopenShowsText = /* the + typed earlier went into the box, not to the zoom */
  (await page.inputValue('#lbCmtText')) === 'a nice colour on this image+' &&
  await page.locator('.lb-panel [data-p="del"]').isVisible();
await page.fill('#lbCmtText', 'edited image note');
await page.click('.lb-panel [data-p="save"]');
await page.keyboard.press('Escape');
// export: the image comment carries kind and image; a text comment is unchanged
await page.click('#copyBtn');
const json5 = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
const imgOut = (json5.comments || []).filter((c) => c.comment === 'edited image note')[0];
const exportImage = !!imgOut && imgOut.kind === 'image' && imgOut.selected_text === 'Thumb one' &&
  imgOut.image.alt === 'Thumb one' && /^data:/.test(imgOut.image.src) && 'near_question' in imgOut &&
  imgOut.highlight === null && imgOut.anchored === true;
const textOut = (json5.comments || []).filter((c) => c.comment === 'crosses an element boundary')[0];
const textExportUnchanged = !!textOut &&
  Object.keys(textOut).join() === 'selected_text,near_question,comment,highlight,anchored';
// the drawer lists image comments with a thumbnail and opens the lightbox
await page.click('#cmtBtn');
await page.waitForSelector('#cdrawer .drow', { timeout: 3000 });
const drawerListsImages = (await page.locator('#cdrawer .drow.dimg').count()) === 2 &&
  (await page.locator('#cdrawer .drow.dimg img.dthumb').count()) === 2;
await page.locator('#cdrawer .drow.dimg', { hasText: 'edited image note' }).locator('[data-d="edit"]').click();
const drawerOpensLightbox = (await page.locator('.lb-count').textContent()) === '3 / 5' &&
  await page.locator('.lb-panel').isVisible();
await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
// persistence across reload, and the author's reply shows in the panel
await page.reload();
await page.waitForTimeout(150);
const imagePersists = (await page.locator('#lbT1 + .lb-cmt.has').count()) === 1 &&
  (await page.locator('#lbT3 + .lb-cmt.has').count()) === 0;
await page.mouse.move(2, 790); await page.waitForTimeout(250);
await page.locator('p.thumbs').screenshot({ path: process.argv[2] + '/shot-thumbs.png' });
await page.click('#lbT2 + .lb-cmt');
const imageReplyThread = ((await page.locator('.lb-panel .ctreply .cttext').textContent()) || '')
  .includes('Image reply from the author.') &&
  (await page.locator('.lb-plabel').textContent()) === 'Continue the conversation';
await page.screenshot({ path: process.argv[2] + '/shot-lightbox.png' });
await page.fill('#lbCmtText', 'image follow up');
await page.click('.lb-panel [data-p="save"]');
const imageFollowUp = (await page.locator('.lb-panel .ctmsg').count()) === 3 &&
  await page.locator('.lb-panel').isVisible();
await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
// delete
await page.click('#lbT1 + .lb-cmt');
await page.click('.lb-panel [data-p="del"]');
const deleteClears = await page.locator('.lb-panel').isHidden() && (await page.locator('.lb-cmtb.has').count()) === 0;
await page.keyboard.press('Escape');
const deleteClearsIcon = (await page.locator('#lbT1 + .lb-cmt.has').count()) === 0;
await page.click('#copyBtn');
const json6 = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
const deleteLeavesExport = !(json6.comments || []).some((c) => c.comment === 'edited image note') &&
  (json6.comments || []).some((c) => c.kind === 'image' && (c.follow_up || [])[0] === 'image follow up');
const icNoTitleAttr = await page.evaluate(() => !document.querySelector('.lb [title], .lb-cmt[title], #cdrawer [title]'));
const icNamed = await page.evaluate(() => [...document.querySelectorAll('.lb-cmt, .lb button')]
  .every((b) => (b.getAttribute('aria-label') || b.textContent).trim().length > 0));
console.log(JSON.stringify({ icNoLayoutShift, icOnEveryImage, icCornerPlaced, icDimAtRest, icFullOnHover,
  icOpensPanel, panelBelowImage, panelKeysContained, saveClosesAndRefocuses, barFilled,
  barTipOk: barTip === 'Comment on this image  ·  C', stepShowsOwnState, cKeyOpens,
  escClosesPanelFirst, secondEscCloses, icFilledOutside, icFilledAlwaysVisible, noShiftAfterComment,
  reopenShowsText, exportImage, textExportUnchanged, drawerListsImages, drawerOpensLightbox,
  imagePersists, imageReplyThread, imageFollowUp, deleteClears, deleteClearsIcon, deleteLeavesExport,
  icNoTitleAttr, icNamed, jsErrors: errors }, null, 1));

/* ── fact notes (`notes: per-fact`) ───────────────────────────────────────
   The fixture's own page stays untouched; a second page swaps its <main> for a
   per-fact body in the shape build-brief.mjs writes. Hover, keyboard and touch
   each have to reach the note and its source links. */
const FACTS_MAIN = '<main>\n<section class="brief-section" id="s-a" data-sec="a"><div class="sec-body">' +
  '<p>Agents run all day<sup class="fn fact"><a href="#note-fa">1</a></sup> and cost money' +
  '<sup class="fn fact"><a href="#note-fb">2</a></sup>.</p></div></section>\n' +
  '<section class="brief-section" id="s-notes" data-sec="notes"><div class="sec-body"><ol class="factnotes">' +
  '<li id="note-fa"><span class="rnum">1</span><ol class="factsrc">' +
  '<li><span class="fsub">1.1</span><a class="fsrc" href="#ref1">Barker (2018)</a><blockquote class="pull">"First."<span class="qref">p. 4</span></blockquote></li>' +
  '<li><span class="fsub">1.2</span><a class="fsrc" href="#ref2">Adams (2020)</a><blockquote class="pull">"Second."<span class="qref">p. 9</span></blockquote></li>' +
  '</ol></li><li id="note-fb"><span class="rnum">2</span><ol class="factsrc">' +
  '<li><span class="fsub">2.1</span><a class="fsrc" href="#ref2">Adams (2020)</a><blockquote class="pull">"Second."<span class="qref">p. 9</span></blockquote></li>' +
  '</ol></li></ol></div></section>\n' +
  '<section class="brief-section" id="s-references" data-sec="references"><div class="sec-body"><ol class="reflist">' +
  '<li id="ref2"><span class="rnum">1</span>Adams, J. (2020). Another.</li><li id="ref1"><span class="rnum">2</span>Barker, S. (2018). A book.</li>' +
  '</ol></div></section>\n</main>';
writeFileSync(process.argv[2] + '/facts.html',
  readFileSync(process.argv[2] + '/test.html', 'utf8').replace(/<main>[\s\S]*<\/main>/, () => FACTS_MAIN));
const fp = await browser.newPage({ hasTouch: true });
const ferr = [];
fp.on('pageerror', e => ferr.push(e.message));
await fp.goto('file://' + process.argv[2] + '/facts.html');
const card = '.tt.tt-in .fnote-card';
await fp.hover('sup.fn.fact a[href="#note-fa"]');
await fp.waitForSelector(card, { timeout: 3000 });
const fnCardText = await fp.locator(card).textContent();
const fnHoverOpens = /^Note 1/.test(fnCardText) && fnCardText.includes('1.1') && fnCardText.includes('Barker (2018)');
const fnTwoSources = (await fp.locator(card + ' ol.factsrc > li').count()) === 2;
await fp.mouse.move(5, 5);
await fp.waitForSelector(card, { state: 'detached', timeout: 3000 }).catch(() => {});
await fp.focus('sup.fn.fact a[href="#note-fb"]');
await fp.keyboard.press('Enter');
await fp.waitForSelector(card, { timeout: 3000 });
const fnEnterFocusesSource = await fp.evaluate(() => document.activeElement.matches('.tt .fnote-card a.fsrc[href="#ref2"]'));
const fnEnterNoJump = await fp.evaluate(() => location.hash === '');
await fp.keyboard.press('Escape');
const fnEscReturns = await fp.evaluate(() => document.activeElement.matches('sup.fn.fact a[href="#note-fb"]'));
await fp.tap('sup.fn.fact a[href="#note-fa"]');
await fp.waitForSelector(card, { timeout: 3000 });
const fnTapOpensNoJump = await fp.evaluate(() => location.hash === '');
const fnNoTitleAttr = await fp.evaluate(() => !document.querySelector('sup.fn [title], sup.fn[title], .fnote-card [title]'));
const fnLabelled = await fp.evaluate(() => document.querySelector('sup.fn.fact a').getAttribute('aria-label') === 'Note 1');
console.log(JSON.stringify({ fnHoverOpens, fnTwoSources, fnEnterFocusesSource, fnEnterNoJump, fnEscReturns,
  fnTapOpensNoJump, fnNoTitleAttr, fnLabelled, jsErrors: ferr }, null, 1));

/* Round diff: the Diff toggle. On by default, it shows the struck-through old
   blocks, the retired section and the contents pills; off hides them and the
   tints. The choice is kept per brief. Removed blocks and retired sections are
   never counted as questions or given answer boxes. */
const rp = await browser.newPage();
const rerr = [];
rp.on('pageerror', (e) => rerr.push(e.message));
await rp.goto(url);
const dBtn = rp.locator('#diffBtn');
const diffOffer = await dBtn.count() === 1 && !!(await dBtn.getAttribute('data-tip')) && !(await dBtn.getAttribute('title'));
const diffDefaultOn = await dBtn.getAttribute('aria-pressed') === 'true' && await rp.locator('.diff-del').first().isVisible() &&
  await rp.locator('section.diff-retired').isVisible() && await rp.locator('.toc-pill').first().isVisible();
const diffNoExtraQs = await rp.evaluate(() => {
  const live = document.querySelectorAll('section.q[data-q]').length;
  return document.querySelectorAll('textarea.answer').length === live &&
    !document.querySelector('.diff-del textarea, section.diff-retired textarea, section.diff-retired label.tick') &&
    new RegExp('/' + live + ' question').test(document.getElementById('progress').textContent);
});
const diffPillRight = await rp.evaluate(() => [...document.querySelectorAll('nav.toc li.toc-diff')].every((li) => {
  const p = li.querySelector('.toc-pill').getBoundingClientRect(), r = li.getBoundingClientRect();
  return Math.abs(p.right - r.right) < 2 && li.querySelector('.tnote, a');
}));
const diffNoHeadingPill = await rp.evaluate(() => !document.querySelector('.round-pill, nav.round-changes, #changedBtn'));
await dBtn.click();
const diffOffHides = await dBtn.getAttribute('aria-pressed') === 'false' && await rp.locator('.diff-del').first().isHidden() &&
  await rp.locator('section.diff-retired').isHidden() && await rp.locator('.toc-pill').first().isHidden() &&
  await rp.evaluate(() => getComputedStyle(document.querySelector('.diff-add')).backgroundColor === 'rgba(0, 0, 0, 0)');
await rp.reload();
const diffPersisted = await rp.locator('#diffBtn').getAttribute('aria-pressed') === 'false' && await rp.locator('.diff-del').first().isHidden();
await rp.focus('#diffBtn');
await rp.keyboard.press('Enter');
const diffKeyboard = await rp.locator('#diffBtn').getAttribute('aria-pressed') === 'true' && await rp.locator('.diff-del').first().isVisible();
/* A definition card under a .diff-del wrapper is the last round's: its term is
   not linked, though the class sits on an ancestor and not on the h4. */
await rp.waitForSelector('.bterm', { state: 'attached', timeout: 5000 }).catch(() => {});
const diffDefsSkipped = await rp.evaluate(() => !!document.querySelector('.diff-del .term h4') &&
  [...document.querySelectorAll('.bterm')].some((b) => /summary page/i.test(b.textContent)) &&
  ![...document.querySelectorAll('.bterm')].some((b) => /ghost word/i.test(b.textContent)));
const rcExportBuild = 'build' in json && /^Q1 Confirm/.test(json.answers[0].question) &&
  !json.answers.some((a) => a.id === 'Q9');
console.log(JSON.stringify({ diffOffer, diffDefaultOn, diffNoExtraQs, diffPillRight, diffNoHeadingPill, diffOffHides,
  diffPersisted, diffKeyboard, diffDefsSkipped, rcExportBuild, jsErrors: rerr }, null, 1));

/* A big brief with saved comments loads at once. Re-anchoring used to rebuild
   the whole document's text once per comment, so a 1,500-row brief with a few
   dozen comments froze the page for over a minute. About 300,000 characters in
   1,500 rows (the size of the brief that froze), 40 comments that
   anchor, 10 that cannot, a repeated phrase picked by occurrence, two comments
   that overlap, and two that share one text node. Each mark must cover exactly
   its quote. */
const ROWS = Array.from({ length: 1500 }, (_, i) =>
  '<tr><td>Row ' + i + '</td><td>Invoice INV-' + i + ' for <strong>widget ' + i + '</strong> supply</td>' +
  '<td>$' + i + '.00</td><td>checked ok</td><td>Bought at the Saturday auction as lot ' + i +
  ', with the paperwork filed against the supplier and the GST worked out on the margin.</td></tr>').join('');
writeFileSync(process.argv[2] + '/big.html', readFileSync(process.argv[2] + '/test.html', 'utf8')
  .replace('data-brief-id="test-brief"', 'data-brief-id="big-brief"')
  .replace(/<main>[\s\S]*<\/main>/, () => '<main><section class="brief-section" id="s-big" data-sec="big">' +
    '<h2>Big</h2><div class="sec-body"><table><tbody>' + ROWS + '</tbody></table></div></section></main>'));
const at = '2026-11-24T00:00:00.000Z';
const bigC = [];
for (let i = 0; i < 40; i++) {
  const r = 20 + i * 37;
  bigC.push({ cid: 'b' + i, text: 'INV-' + r + ' for widget ' + r + ' supply', comment: 'x', hl: 'yellow', nth: 0, at });
}
for (let i = 0; i < 10; i++) bigC.push({ cid: 'm' + i, text: 'no such words ' + i, comment: 'x', nth: 0, at });
bigC.push({ cid: 'nth', text: 'checked ok', comment: 'x', nth: 700, at },
  { cid: 'ov1', text: 'INV-900 for widget', comment: 'x', nth: 0, at },
  { cid: 'ov2', text: 'widget 900 supply', comment: 'x', nth: 0, at },
  { cid: 'sh1', text: 'Invoice INV-1301', comment: 'x', nth: 0, at },
  { cid: 'sh2', text: 'for widget 1301', comment: 'x', nth: 0, at });
const bp = await browser.newPage();
const berr = [];
bp.on('pageerror', (e) => berr.push(e.message));
await bp.goto('file://' + process.argv[2] + '/big.html');
await bp.evaluate((c) => localStorage.setItem('brief:big-brief', JSON.stringify({ comments: c })), bigC);
await bp.goto('file://' + process.argv[2] + '/big.html', { timeout: 120000 });
const bigMs = await bp.evaluate(() => new Promise((r) => setTimeout(() => requestAnimationFrame(() => r(performance.now())), 0)));
const bigMarks = await bp.evaluate(() => {
  const out = {};
  document.querySelectorAll('mark.cmt').forEach((m) => { out[m.dataset.cid] = (out[m.dataset.cid] || '') + m.textContent; });
  return out;
});
const bigNth = await bp.evaluate(() => {
  const m = document.querySelector('mark.cmt[data-cid="nth"]');
  return m ? m.closest('tr').firstChild.textContent : null;
});
console.log(JSON.stringify({
  bigLoadMs: Math.round(bigMs),
  bigLoadFast: bigMs < 2000,
  bigAllAnchored: bigC.filter((c) => c.cid[0] === 'b').every((c) => bigMarks[c.cid] === c.text),
  bigMissingUnmarked: !Object.keys(bigMarks).some((k) => k[0] === 'm'),
  bigNthOccurrence: bigNth === 'Row 700',
  bigOverlapBoth: bigMarks.ov1 === 'INV-900 for widget' && bigMarks.ov2 === 'widget 900 supply',
  bigSharedNode: bigMarks.sh1 === 'Invoice INV-1301' && bigMarks.sh2 === 'for widget 1301',
  jsErrors: berr }, null, 1));

// ── tick-box groups: unticking is not leaving alone ──────────────────────
/* A fresh context, so nothing above has touched these groups. Row A is emptied,
   Row B left alone, Row C switched to another box; the free note is typed then
   cleared. An emptied group must export "none", or a consumer reads it as
   "left alone, take the recommendation". */
const gctx = await browser.newContext();
await gctx.grantPermissions(['clipboard-read', 'clipboard-write']);
const gp = await gctx.newPage();
const gerr = [];
gp.on('pageerror', e => gerr.push(e.message));
await gp.goto(url);
const gNote = (j, id) => (j.notes.find((n) => n.id === id) || {}).note;
await gp.uncheck('#grpA input[value="Delete"]');
await gp.uncheck('#grpC input[value="Delete"]');
await gp.check('#grpC input[value="Park"]');
await gp.fill('#freeNote', 'typed then cleared');
await gp.fill('#freeNote', '');
await gp.click('#copyBtn');
const gj = JSON.parse(await gp.evaluate(() => navigator.clipboard.readText()));
await gp.reload();
const gTicked = await gp.locator('#grpA input:checked').count();
await gp.click('#copyBtn');
const gj2 = JSON.parse(await gp.evaluate(() => navigator.clipboard.readText()));
console.log(JSON.stringify({
  groupEmptiedIsNone: gNote(gj, 'row-a') === 'none',
  groupUntouchedAbsent: gNote(gj, 'row-b') === undefined,
  groupOtherTickExports: gNote(gj, 'row-c') === 'Park',
  groupReloadTicksNothing: gTicked === 0,
  groupReloadStillNone: gNote(gj2, 'row-a') === 'none',
  freeNoteClearedAbsent: gNote(gj, 'free-note') === undefined,
  jsErrors: gerr }, null, 1));
await gctx.close();

await browser.close();

/* ── two devices carry the same comment on: the merge keeps both ──────────
   The sync path needs a host frame answering postMessage, which is a lot of rig
   for three pure functions. So lift them out of the shipped file and run them
   directly: the source under test is the same bytes the browser loaded. */
const src = readFileSync(process.argv[2] + '/brief.js', 'utf8');
function lift(name) {
  const at = src.indexOf('function ' + name + '(');
  if (at < 0) throw new Error('smoke test cannot find ' + name + ' in brief.js');
  let i = src.indexOf('{', at), depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}' && --depth === 0) return src.slice(at, j + 1);
  }
  throw new Error('unbalanced ' + name);
}
const merge = new Function(lift('mergeList') + lift('mergeThreads') + lift('mergeComments') +
  'return mergeComments;')();
const A = { cid: 'c1', comment: 'a test comment', thread: [
  { by: 'reader', text: 'from device A', at: '2026-09-15T01:00:00.000Z' },
  { by: 'reader', text: 'shared', at: '2026-09-15T00:00:00.000Z' }] };
const B = { cid: 'c1', comment: 'a test comment', thread: [
  { by: 'reader', text: 'from device B', at: '2026-09-15T02:00:00.000Z' },
  { by: 'reader', text: 'shared', at: '2026-09-15T00:00:00.000Z' }] };
const mergedThread = merge([JSON.parse(JSON.stringify(A))],
  [JSON.parse(JSON.stringify(B))])[0].thread;
const texts = mergedThread.map(m => m.text);
console.log(JSON.stringify({
  mergeKeepsBothDevices: texts.includes('from device A') && texts.includes('from device B'),
  mergeDeDuplicates: texts.filter(t => t === 'shared').length === 1,
  mergeOrderedByTime: JSON.stringify(texts) ===
    JSON.stringify(['shared', 'from device A', 'from device B'])
}, null, 1));
