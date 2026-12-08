export function profileResolver(rows) {
  const cleanId = value => String(value ?? '').trim();
  const cleanName = value => String(value ?? '').normalize('NFKD').toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, '').replace(/[^a-z0-9]/g, '');
  const names = row => [row.display_name, `${row.first_name ?? ''} ${row.last_name ?? ''}`, `${row.football_name ?? ''} ${row.last_name ?? ''}`].map(cleanName).filter(Boolean);
  const gsis = new Map(), espn = new Map(), nameBirth = new Map();
  const add = (index, key, row) => {if (!key) return; const set = index.get(key) ?? new Set(); set.add(row); index.set(key, set);};
  for (const row of rows) {
    add(gsis, cleanId(row.gsis_id), row); add(espn, cleanId(row.espn_id), row);
    if (row.birth_date) for (const name of names(row)) add(nameBirth, name + ':' + row.birth_date, row);
  }
  return catalog => {
    if (!catalog) return null;
    const name = cleanName(catalog.full_name);
    if (!name) return null;
    const candidates = new Set([...(gsis.get(cleanId(catalog.gsis_id)) ?? []), ...(espn.get(cleanId(catalog.espn_id)) ?? [])].filter(row => names(row).includes(name)));
    if (candidates.size === 1) return [...candidates][0];
    // No name-only or birth-date-only fallback; ambiguous identities remain unmatched.
    const exact = catalog.birth_date ? nameBirth.get(name + ':' + catalog.birth_date) : null;
    return exact?.size === 1 ? [...exact][0] : null;
  };
}
