// What an item's name says about it: an exam, a lab, or the same thing Val already typed.
const HW = /\b(?:home\s*work|problem\s+set|p\s?sets?|ps(?=\s*#?\s*\d))\b/g;

/** Exams, midterms and finals; not final projects, reviews or practice ones. */
export const isExam = (name) => !/\b(review|practice)\b/i.test(name) && (/\b(midterm|exam)\b/i.test(name) || (/\bfinal\b/i.test(name) && !/\bfinal project\b/i.test(name)));
export const deadlineKind = (name) => (isExam(name) ? 'exam' : /\blab\b/i.test(name) ? 'lab' : 'hw');

/** Lower case words without the class code, "homework" and "problem set" as "hw", no leading zeros. */
function words(name, course) {
  let t = String(name || '').toLowerCase();
  for (const code of course ? [course.code, ...(course.aliases || [])] : []) {
    const [, letters, rest] = code.toLowerCase().match(/^([a-z]+)\s*(.*)$/) || [];
    if (letters) t = t.replace(new RegExp(`\\b${letters}[\\s_-]*${rest.replace(/[^a-z0-9]/g, '')}\\b`, 'g'), ' ');
  }
  return t.replace(HW, 'hw').replace(/([a-z])(\d)/g, '$1 $2').replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\b0+(?=\d)/g, '').trim();
}
/** Nothing but "hw 4" ("week 3" says too little to count). */
const NUMBER = /^(hw|assignment|lab|quiz|exam|midterm|project) \d+$/;
/** One part of an assignment, which can be due separately: a prelab isn't the report. */
const PART = /\b(pre ?lab|report|written|writeup|write up|code|coding|programming|part|demo|check ?off|proposal|draft|milestone|checkpoint)\b/;

/** Is what Val typed (`mine`) the same thing as the calendar's (`theirs`)? A bare "hw 4" is also "Homework 4: Caches", but not
 *  the other way round: if unsure they're different, since a double shows and a missing due date doesn't. */
export function sameName(mine, theirs, course = null) {
  const x = words(mine, course), y = words(theirs, course);
  if (!x || !y) return false;
  return x === y || (NUMBER.test(x) && y.startsWith(`${x} `) && !PART.test(y));
}
