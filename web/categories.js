// Only the office's vocabulary is displayed. A legacy receipt can have a
// tool but no input classification; that is different from a generic command.
const names = new Map(Object.entries({
  test: 'Tests', check: 'Lint & types', build: 'Builds', install: 'Packages', git: 'Git', github: 'Git hosting',
  search: 'Search', list: 'Directories', source: 'Source code', docs: 'Docs', data: 'Data files', document: 'Documents',
  log: 'Logs', file: 'Other files', web: 'HTTP', browser: 'Browser', database: 'Database', container: 'Containers',
  cloud: 'Cloud', system: 'System', script: 'Scripts', shell: 'Other shell', mcp: 'Other MCP', other: 'Other',
}));
export const categoryName = key => names.get(key);
export const categorySuffix = key => names.has(key) ? ` · ${names.get(key)}` : '';

export function rankedCategories(counts, baseline) {
  if (!counts) return [];
  const list = [];
  for (const [key, count] of Object.entries(counts)) {
    const amount = count - (baseline?.[key] ?? 0);
    if (names.has(key) && amount > 0) list.push([names.get(key), amount]);
  }
  return list.sort((a, b) => b[1] - a[1]);
}
