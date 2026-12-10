import type { Category } from './types';

export interface CategoryDef {
  id: Category;
  label: string;
  color: string;
  /** Inner SVG markup for a 24×24 viewBox, stroked with currentColor. */
  icon: string;
}

export const CATEGORIES: CategoryDef[] = [
  {
    id: 'sports',
    label: 'Sports',
    color: '#ff4b4b',
    icon: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c-3 3-3 13 0 16M12 4c3 3 3 13 0 16"/>',
  },
  {
    id: 'clubs',
    label: 'Clubs',
    color: '#39e0c2',
    icon: '<circle cx="9" cy="9" r="3"/><circle cx="16.5" cy="10" r="2.4"/><path d="M3.5 19c.6-3.4 2.8-5 5.5-5s4.9 1.6 5.5 5M14.5 14.4c2.6-.4 4.9.9 5.6 4.1"/>',
  },
  {
    id: 'academic',
    label: 'Academic',
    color: '#6aa8ff',
    icon: '<path d="M2.5 9.5 12 5l9.5 4.5L12 14z"/><path d="M6.5 11.5V16c1.6 1.6 3.4 2.3 5.5 2.3s3.9-.7 5.5-2.3v-4.5M21.5 9.5v5"/>',
  },
  {
    id: 'career',
    label: 'Career',
    color: '#ffc24d',
    icon: '<rect x="3.5" y="7.5" width="17" height="12" rx="1.5"/><path d="M9 7.5V5.5h6v2M3.5 12.5h17"/>',
  },
  {
    id: 'arts',
    label: 'Arts',
    color: '#c38bff',
    icon: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 1.9-1 1.4-2.1-.6-1.2.2-2.4 1.5-2.4h1.8c2.1 0 3.8-1.6 3.8-3.8 0-4.8-3.9-8.7-8.5-8.7z"/><circle cx="7.6" cy="11" r="1.1"/><circle cx="10.5" cy="7.4" r="1.1"/><circle cx="15" cy="7.8" r="1.1"/>',
  },
  {
    id: 'social',
    label: 'Social',
    color: '#ff7ac8',
    icon: '<path d="M4 5.5h12a1.5 1.5 0 0 1 1.5 1.5v6.5a1.5 1.5 0 0 1-1.5 1.5H9l-4 3.5V15H4a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 4 5.5z"/><path d="M20.5 9.5V17H19v2.5L16.5 17h-4"/>',
  },
  {
    id: 'other',
    label: 'Other',
    color: '#e9e1cc',
    icon: '<path d="m12 3.5 2.5 5.3 5.8.7-4.3 4 1.1 5.7L12 16.4l-5.1 2.8L8 13.5l-4.3-4 5.8-.7z"/>',
  },
];

export const CATEGORY: Record<Category, CategoryDef> = Object.fromEntries(
  CATEGORIES.map((c) => [c.id, c]),
) as Record<Category, CategoryDef>;

/** Category colour as CSS: the pack's --cat-<id> variable, falling back to the holo colour. */
export function catColor(cat: Category): string {
  return `var(--cat-${cat}, ${CATEGORY[cat].color})`;
}

export function iconSvg(cat: Category, size = 16, stroke = 1.8): string {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CATEGORY[cat].icon}</svg>`;
}
