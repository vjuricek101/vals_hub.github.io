// Bullets in the scratchpad, the way Google Docs does them (round 41).
//   "- " or "* " at the start of a line   a bullet (Backspace or ⌘Z right after gives the typed dash back)
//   ⌘⇧8, or the bullet button             bullets on / off for every selected line
//   Tab / Shift+Tab                       one level in / out: ● ○ ■, then round again
//   Enter                                 the next bullet; on an empty one it steps out a level, then ends the list
//   Backspace at the start                takes the bullet off
// A note is a flat run of <div> lines, so a bullet is a class on its line (sp-li) and its depth a second one. Letters only:
// the sanitizer (and an older tab still open on another device) keeps no other kind of class.
const DEPTHS = ['', 'sp-li-b', 'sp-li-c', 'sp-li-d', 'sp-li-e', 'sp-li-f'];
const TYPED = /^\s*[-*•]\s/;

export const isBullet = (line) => !!line?.classList.contains('sp-li');
export const depthOf = (line) => Math.max(0, DEPTHS.findIndex((c) => c && line.classList.contains(c)));
/** depth 0..5 makes the line a bullet at that depth; null makes it plain */
export function setBullet(line, depth) {
  line.classList.remove('sp-li', ...DEPTHS.slice(1));
  if (depth == null) return;
  line.classList.remove('sp-ck', 'sp-title', 'sp-h', 'sp-body'); delete line.dataset.done;
  line.classList.add('sp-li');
  const c = DEPTHS[Math.min(Math.max(depth, 0), DEPTHS.length - 1)]; if (c) line.classList.add(c);
}

/** The keys and typing for one editor. `line()` = the line with the caret, `lines()` = the selected ones, `saved()` = it changed. */
export function createBullets({ ed, line, lines, saved }) {
  let typed = null, giving = false;   // { line, mark }: the bullet just made by typing, until the next key; giving = putting its dash back
  const atStart = (d) => {
    const s = getSelection(); if (!s.isCollapsed || !d) return false;
    const r = document.createRange(); r.selectNodeContents(d); r.setEnd(s.focusNode, s.focusOffset); return !r.toString();
  };
  function toggle() {
    const ls = lines(); if (!ls.length) return;
    const on = !ls.every(isBullet);
    for (const d of ls) if (!on) setBullet(d, null); else if (!isBullet(d)) setBullet(d, 0);
    saved();
  }
  /** one level in (+1) or out (-1) for every selected bullet */
  function shift(by) {
    for (const d of lines()) if (isBullet(d)) setBullet(d, Math.max(0, depthOf(d) + by));
    saved();
  }
  /** a keydown in the editor; true when it was a list key and is dealt with */
  function key(e) {
    const mod = e.metaKey || e.ctrlKey, d = line(), was = typed;
    if (!/^(Shift|Meta|Control|Alt)$/.test(e.key)) typed = null;
    if (mod && e.shiftKey && e.code === 'Digit8') { toggle(); return true; }
    if (was?.line === d && atStart(d) && (e.key === 'Backspace' && !mod || mod && !e.shiftKey && e.key.toLowerCase() === 'z')) {
      setBullet(d, null); giving = true; document.execCommand('insertText', false, was.mark); giving = false; return true;
    }
    if (mod || e.altKey) return false;
    if (e.key === 'Tab' && lines().some(isBullet)) {
      if (e.shiftKey && lines().every((x) => !isBullet(x) || !depthOf(x))) return false;   // already at the edge: Tab leaves the note, as it always did
      shift(e.shiftKey ? -1 : 1); return true;
    }
    if (!isBullet(d)) return false;
    if (e.key === 'Enter' && !e.shiftKey && !d.textContent.trim()) { const n = depthOf(d); setBullet(d, n ? n - 1 : null); saved(); return true; }
    if (e.key === 'Backspace' && atStart(d)) { setBullet(d, null); saved(); return true; }
    return false;
  }
  /** after typing: "- " at the start of a plain line becomes a bullet */
  function input(e) {
    if (giving || e.inputType !== 'insertText' || !/\s$/.test(e.data || '')) return;
    const d = line(), m = d && !isBullet(d) && !d.classList.contains('sp-ck') && TYPED.exec(d.textContent), s = getSelection();
    if (!m) return;
    const r = document.createRange(); r.selectNodeContents(d); r.setEnd(s.focusNode, s.focusOffset);
    if (r.toString().length !== m[0].length) return;   // the caret is further along: that dash was there already
    s.removeAllRanges(); s.addRange(r); document.execCommand('delete');
    const now = line() || d; setBullet(now, 0);
    typed = { line: now, mark: m[0].replace(/\s$/, '\u00a0') };
  }
  return { toggle, shift, key, input, get on() { return isBullet(line()); } };
}
