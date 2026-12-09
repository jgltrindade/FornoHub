/** Estilos compartilhados pelos modais de montar pizza e montar combo. */
export const BUILDER_STYLES = `
    .builder { display: flex; flex-direction: column; gap: 1.1rem; max-width: 600px; padding: 1.25rem 1.25rem 0; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; }
    .top h2 { margin: 0; font-size: 2rem; }
    .tight { gap: .3rem; }
    .close { width: 44px; height: 44px; flex: none; border-radius: 50%; border: 1px solid var(--line); background: transparent; color: var(--ink); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
    .preview { display: flex; align-items: center; gap: 1.1rem; padding: 1rem; border-radius: 20px; background: radial-gradient(120% 140% at 0% 100%, rgba(255,91,35,.28), transparent 60%), var(--coal); border: 1px solid var(--line); }
    .pizza { width: 96px; height: 96px; flex: none; border-radius: 50%; border: 8px solid #c98a4b; box-shadow: inset 0 0 0 2px rgba(0,0,0,.25), 0 12px 30px rgba(0,0,0,.45); transition: background .25s; }
    .preview-text { display: flex; flex-direction: column; gap: .3rem; min-width: 0; }
    .preview-text strong { font: 800 1.25rem var(--font-display); letter-spacing: -0.02em; }
    .block { display: flex; flex-direction: column; gap: .65rem; }
    .label { margin: 0; font: 600 .78rem var(--font-mono); letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
    .count { font: 600 .85rem var(--font-mono); color: var(--brand-dark); }
    .sizes { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: .5rem; }
    .size { display: flex; flex-direction: column; gap: .15rem; align-items: flex-start; padding: .8rem .9rem; border-radius: 16px; border: 1px solid var(--line); background: var(--surface-2); color: var(--muted); font: 500 .82rem var(--font-ui); cursor: pointer; text-align: left; }
    .size strong { color: var(--ink); font-size: 1rem; }
    .size.on { border-color: var(--brand); background: var(--brand-soft); }
    .flavors { display: flex; flex-direction: column; gap: .45rem; }
    .flavor { display: flex; align-items: center; gap: .8rem; width: 100%; padding: .75rem .9rem; border-radius: 16px; border: 1px solid var(--line); background: var(--surface-2); color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
    .flavor.on { border-color: var(--brand); background: var(--brand-soft); }
    .flavor:disabled { opacity: .45; cursor: not-allowed; }
    .swatch { width: 18px; height: 18px; flex: none; border-radius: 50%; border: 2px solid var(--line); }
    .flavor.on .swatch { border-color: transparent; }
    .flavor-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: .1rem; }
    .flavor-text .small { color: var(--muted); }
    .chips { display: flex; flex-wrap: wrap; gap: .5rem; }
    .chip { display: inline-flex; align-items: center; gap: .5rem; min-height: 44px; padding: 0 1rem; border-radius: 999px; border: 1px solid var(--line); background: transparent; color: var(--ink); font: 600 .9rem var(--font-ui); cursor: pointer; }
    .chip .price { color: var(--muted); font-size: .82rem; }
    .chip.on { background: var(--flour); border-color: var(--flour); color: var(--coal); }
    .chip.on .price { color: #5f5750; }
    .bar { position: sticky; bottom: 0; display: flex; gap: .75rem; align-items: center; margin: 0 -1.25rem; padding: .9rem 1.25rem; background: var(--surface); border-top: 1px solid var(--line); }
    .qty { display: flex; align-items: center; gap: .25rem; padding: 4px; border-radius: 999px; border: 1px solid var(--line); }
    .qty button { width: 38px; height: 38px; border-radius: 50%; border: 0; background: var(--surface-2); color: var(--ink); font-size: 1.2rem; cursor: pointer; }
    .qty strong { min-width: 1.6rem; text-align: center; font-family: var(--font-mono); }
    .add { flex: 1; min-height: 52px; }
  `;
