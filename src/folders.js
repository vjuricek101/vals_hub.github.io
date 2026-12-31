// Folders in the scratchpad (round 43). They live in the same synced list as the notes: a folder is
// { id, folder: true, name, html: '', in }, and a note or folder says which folder holds it (`in`, null = none).
// A folder that is gone, or ones put inside each other on two devices, count as the top level, so nothing can disappear.
// Pure, no page code.
const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const folderMap = (all) => new Map(all.filter((n) => n.folder && !n.deleted).map((n) => [n.id, n]));
function parent(folders, n) {
  if (!n || !folders.has(n.in)) return null;
  const seen = new Set();
  for (let x = folders.get(n.in); x && !seen.has(x.id); x = folders.get(x.in)) { if (x.id === n.id) return null; seen.add(x.id); }
  return n.in;
}
/** Live folders `theirs` no longer has. Deleting a folder leaves it there with a `deleted` stamp, so one that is simply missing was
 *  dropped by a copy of the site from before folders, which takes it for an empty note. Whoever takes `theirs` in puts these back. */
export const lostFolders = (mine = [], theirs = []) => { const has = new Set(theirs.map((n) => n.id)); return mine.filter((n) => n.folder && !n.deleted && !has.has(n.id)); };
/** The folder holding this note or folder, or null. */
export const parentOf = (all, id) => parent(folderMap(all), all.find((n) => n.id === id));
function children(all) {
  const folders = folderMap(all), kids = new Map();
  for (const n of all) { const p = parent(folders, n); if (!kids.has(p)) kids.set(p, []); kids.get(p).push(n); }
  return kids;
}
/** The ids of everything under a folder, however deep. */
export function inside(all, id, kids = children(all), out = new Set()) {
  for (const n of kids.get(id) || []) if (!out.has(n.id)) { out.add(n.id); if (n.folder) inside(all, n.id, kids, out); }
  return out;
}
const sorted = (list) => [...list.filter((n) => n.folder).sort((a, b) => byName.compare(a.name, b.name)), ...list.filter((n) => !n.folder).sort((a, b) => b.updated - a.updated)];
/** The list as shown: folders by name then notes newest first, going into the ones in `open`. skip(note) leaves a note out. */
export function folderTree(all, open, skip = () => false) {
  const live = all.filter((n) => !n.deleted), kids = children(live), folders = folderMap(live), out = [];
  (function add(id, depth) {
    for (const n of sorted(kids.get(id) || [])) {
      if (!n.folder && skip(n)) continue;
      out.push({ n, depth, count: n.folder ? [...inside(live, n.id, kids)].filter((x) => !folders.has(x)).length : 0 });
      if (n.folder && open.has(n.id)) add(n.id, depth + 1);
    }
  })(null, 0);
  return out;
}
/** The ids of the folders around it, outermost first. */
export function around(all, id) {
  const folders = folderMap(all), out = [];
  for (let p = parent(folders, all.find((n) => n.id === id)); p && !out.includes(p); p = parent(folders, folders.get(p))) out.unshift(p);
  return out;
}
export const pathOf = (all, id) => around(all, id).map((p) => all.find((n) => n.id === p).name);
export const canMove = (all, id, to) => id !== to && parentOf(all, id) !== to && !(to && inside(all, id).has(to));
/** Deleting a folder: where each thing directly in it goes (up a level). */
export const dissolve = (all, id) => { const up = parentOf(all, id); return (children(all).get(id) || []).map((n) => ({ id: n.id, in: up })); };
/** The folders something could go in, in list order. */
export function targets(all, id) {
  const under = inside(all, id), open = new Set(all.filter((n) => n.folder).map((n) => n.id));
  return folderTree(all, open).filter(({ n }) => n.folder && n.id !== id && !under.has(n.id)).map(({ n, depth }) => ({ id: n.id, name: n.name, depth }));
}
