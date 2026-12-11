const paths = {
  overview: 'M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3z M9 2v17 M15 5v17',
  follow: 'M3 9V4h5 M16 4h5v5 M21 15v5h-5 M8 20H3v-5 M12 8a4 4 0 1 1 0 8 4 4 0 1 1 0-8',
  day: 'M12 7a5 5 0 1 1 0 10 5 5 0 1 1 0-10 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1 1 M18 18l1 1 M5 19l1-1 M18 6l1-1',
  night: 'M21 13A9 9 0 1 1 11 3a8 8 0 0 0 10 10Z M18 3v5 M15.5 5.5h5',
  cycle: 'M12 5a7 7 0 1 0 0 14V5a7 7 0 1 1 0 14 M12 1v1 M1 12h1 M12 22v1 M4 4l1 1 M4 20l1-1 M15 9v6 M18 11v2',
  grid: 'M3 3h18v18H3z M12 3v18 M3 12h18',
  cube: 'M12 2l9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10',
  lenta: 'M5 5v14 M10 5l10 7-10 7z',
  normale: 'M6 4l13 8-13 8z',
  veloce: 'M3 5l9 7-9 7z M12 5l9 7-9 7z',
  istantanea: 'M14 2L4 14h7l-1 8 10-12h-7z',
  chart: 'M3 20h18 M5 16v-5 M12 16V4 M19 16V8',
  keyboard: 'M2 5h20v14H2z M6 10h.2 M10 10h.2 M14 10h.2 M18 10h.2 M8 15h8',
  sound: 'M3 9h4l5-5v16l-5-5H3z M16 9q3 3 0 6 M19 5q6 7 0 14',
  muted: 'M3 9h4l5-5v16l-5-5H3z M16 9l6 6 M16 15l6-6',
  music: 'M9 17V5l11-2v12 M9 17a3 3 0 1 1-3-3h3 M20 15a3 3 0 1 1-3-3h3 M9 9l11-2',
  settings: 'M3 6h3 M10 6h11 M3 12h11 M18 12h3 M3 18h3 M10 18h11 M6 4h4v4H6z M14 10h4v4h-4z M6 16h4v4H6z',
};

export function toolIcon(name: keyof typeof paths): string {
  return `<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}
