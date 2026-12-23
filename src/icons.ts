const P: Record<string, string> = {
  menu: 'M4 7h16M4 12h16M4 17h16', plus: 'M12 5v14M5 12h14', gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  back: 'M9 5H20V19H9L3 12ZM12 9.5l5 5M17 9.5l-5 5', left: 'M20 12H5M11 6l-6 6 6 6', enter: 'M20 5v8H5M10 8l-5 5 5 5',
  clear: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10 11l4 5M14 11l-4 5', delline: 'M3 7h10M6 7V4h4v3M4.5 7l1 13h5l1-13M16 9h5M16 13h5M16 17h5',
  undo: 'M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3', redo: 'M16 5l4 4-4 4M20 9H10a5 5 0 0 0 0 10h3',
  scales: 'M12 4v16M8 20h8M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z',
  lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3M12 14.500v2',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1', paste: 'M8 5H5v15h14V5h-3M9 3h6v4H9z', date: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', space: 'M5 11v4h14v-4',
  right: 'M4 12h15M13 6l6 6-6 6', home: 'M5 5v14M20 12H9M14 7l-5 5 5 5', end: 'M19 5v14M4 12h11M10 7l5 5-5 5', selleft: 'M4 4h4M12 4h3M20 4v3M20 11v3M20 17v3h-3M12 20H8M4 20v-3M4 7V4M17 12H7M11 8l-4 4 4 4', selright: 'M4 4h4M12 4h3M20 4v3M20 17v3h-3M12 20H8M4 20v-3M4 14v-3M4 7V4M7 12h10M13 8l4 4-4 4', check: 'M4 4h16v16H4zM8 12l3 3 5-6', up: 'M12 19V6M6 12l6-6 6 6',
  ruler: 'M2 8h20v8H2zM6 8v4M10 8v3M14 8v4M18 8v3', area: 'M4 4h16v16H4zM4 12h16M12 4v16', cube: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  weight: 'M7 9h10l3 11H4zM9.5 6.5a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0', thermo: 'M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0M12 10v7', clock: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18M12 7v5l3.5 2',
  gauge: 'M5 19a9 9 0 1 1 14 0M12 14l4-5', fuel: 'M5 21V4h9v17M3 21h13M8 8h3M14 11h2a2 2 0 0 1 2 2v3a1.5 1.5 0 0 0 3 0V9l-3-3', press: 'M4 10h16M4 14h16M12 2v5M9.5 5L12 7.500l2.500-2.500M12 22v-5M9.500 19l2.500-2.500 2.500 2.500', bolt: 'M13 3L5 14h6l-1 7 8-11h-6z',
  money: 'M3 6h18v12H3zM12 9.500a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5M6 9v.01M18 15v.01',
  folder: 'M3 6h6l2 2h10v11H3z',
  template: 'M6 3h9l4 4v14H6zM14 3v5h5M9.5 13h6M9.5 17h6',
  star: 'M12 4l2.5 5.2 5.5.7-4 3.9 1 5.7-5-2.8-5 2.8 1-5.7-4-3.9 5.5-.7z', down: 'M3 5h18v10H3zM7 9h.01M12 9h.01M17 9h.01M8 12h8M9 18l3 3 3-3', more: 'M12 6v.01M12 12v.01M12 18v.01', close: 'M6 6l12 12M18 6L6 18',
}
export const icon = (n: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[n]}"/></svg>`
