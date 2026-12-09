/** Cor da borda na pré-visualização da pizza, pelo nome da borda escolhida. */
export function crustColor(name: string | null | undefined): string {
  const n = (name ?? '').toLowerCase();
  if (!n) return '#c98a4b';
  if (n.includes('chocolate')) return '#5a3220';
  if (n.includes('cheddar')) return '#e89a2c';
  if (n.includes('catupiry') || n.includes('requeij')) return '#f1e4c6';
  return '#e0b56a';
}
