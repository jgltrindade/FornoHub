export function newId(): string {
  return crypto.randomUUID();
}

export function formatZip(zip: string): string {
  const digits = (zip ?? '').replace(/\D/g, '');
  return digits.length === 8 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : zip;
}

export function addressLine(a?: { street: string; number: string; neighborhood: string; city: string } | null): string {
  return a ? `${a.street}, ${a.number} — ${a.neighborhood}, ${a.city}` : '';
}

/** Início do dia local em ISO (UTC) para filtros de data. */
export function startOfDayIso(date: string): string { return new Date(`${date}T00:00:00`).toISOString(); }
export function endOfDayIso(date: string): string { return new Date(`${date}T23:59:59`).toISOString(); }
export function todayInput(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
