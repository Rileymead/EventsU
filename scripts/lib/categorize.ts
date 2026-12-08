import type { Category } from '../../src/types.ts';

const CAREER = /\b(career|internship|intern fair|job fair|resume|résumé|recruit(er|ers|ing)? (panel|info)|networking|employer|handshake|interview prep|linkedin)\b/i;

/** events.unl.edu EventTypes -> category. */
const UNL_TYPES: [RegExp, Category][] = [
  [/career fair/i, 'career'],
  [/^(athletic|sport)/i, 'sports'],
  [/^(performing arts|art exhibition|exhibit|film|reading - fiction|concert|music)/i, 'arts'],
  [/^(social event|reception|festival|fair|party|celebration|field day)/i, 'social'],
  [/^(class|course|lecture|seminar|colloquium|workshop|conference|symposium|information session|presentation|discussion|training|webinar|clinic|conversation|panel|thesis|defense|reading)/i, 'academic'],
  [/^(meeting)/i, 'clubs'],
];

export function categorizeUnl(types: string[], calendar: string, title: string): Category {
  if (CAREER.test(title)) return 'career';
  if (/campus recreation|outdoor adventures/i.test(calendar)) return 'sports';
  for (const t of types) for (const [re, cat] of UNL_TYPES) if (re.test(t)) return cat;
  return 'other';
}

/**
 * NvolveU (Engage) events are all student-organisation events, so the default is
 * "clubs"; Engage's theme/category names move them to a more specific group.
 */
export function categorizeEngage(cats: string[], title: string): Category {
  const has = (re: RegExp) => cats.some((c) => re.test(c));
  if (CAREER.test(title) || has(/^career|professional development/i)) return 'career';
  if (has(/^athletics$|game\/competition|intramural|sport/i)) return 'sports';
  if (has(/^arts$|performance|concert|exhibit/i)) return 'arts';
  if (has(/^(meeting|recruitment event|rehearsal or practice|groupbusiness)$/i)) return 'clubs';
  if (has(/^thoughtfullearning$|^(workshop|speaker|lecture|study)/i)) return 'academic';
  if (has(/^social$/i)) return 'social';
  return 'clubs';
}
