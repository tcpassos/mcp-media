/** The icons, as the inside of a 24 by 24 SVG. `fill` ones are solid, the rest drawn with a line. */
const PATHS = {
  play: '<path class="fill" d="M8 5.5v13a1 1 0 0 0 1.5.9l10.200-6.500a1 1 0 0 0 0-1.800L9.500 4.600A1 1 0 0 0 8 5.500Z"/>',
  pause: '<rect class="fill" x="6" y="5" width="4" height="14" rx="1"/><rect class="fill" x="14" y="5" width="4" height="14" rx="1"/>',
  previous: '<path d="m15 18-6-6 6-6"/>',
  next: '<path d="m9 18 6-6-6-6"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  loop: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  soundOn: '<path d="M11 5 6 9H2v6h4l5 4Z"/><path d="M15.500 8.500a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
  soundLow: '<path d="M11 5 6 9H2v6h4l5 4Z"/><path d="M15.500 8.500a5 5 0 0 1 0 7"/>',
  soundOff: '<path d="M11 5 6 9H2v6h4l5 4Z"/><path d="m22 9-6 6M16 9l6 6"/>',
  expand: '<rect x="2.500" y="4.500" width="19" height="15" rx="2.500"/><rect class="fill" x="12" y="11" width="7" height="6" rx="1"/>',
  shrink: '<path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  open: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  slider: '<path d="M12 3v18M8 9l-3 3 3 3M16 9l3 3-3 3"/>',
  side: '<rect x="3" y="5" width="8" height="14" rx="1.500"/><rect x="13" y="5" width="8" height="14" rx="1.500"/>',
  swap: '<rect x="3" y="3" width="13" height="13" rx="1.500"/><path d="M8 21h11a2 2 0 0 0 2-2V8"/>',
  minus: '<path d="M5 12h14"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  divider: '<path d="m9 7-5 5 5 5M15 7l5 5-5 5"/>',
  caret: '<path d="m6 15 6-6 6 6"/>',
  text: '<path d="M4 6h16M4 11h16M4 16h10"/>',
  clipboard: '<rect x="6" y="4.500" width="12" height="16" rx="2"/><path d="M9.500 4.500v-.700c0-.700.500-1.300 1.200-1.300h2.600c.700 0 1.200.600 1.200 1.300v.700M9 10h6M9 13.500h6M9 17h3.500"/>',
  check: '<path class="draw" d="M5 12.500l4.500 4.500L19 7.500"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
} as const;

export type IconName = keyof typeof PATHS;

/** The SVG of an icon, to put in a button. */
export function icon(name: IconName): string {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${PATHS[name]}</svg>`;
}
