import { PACKS, PACK, APPEARANCE, choose, type Appearance, type PackId } from '../theme';

/** Small "Map style" popover (a sheet on phones): pick the texture pack and light/dark. */
export function initStylePanel(btn: HTMLElement, panel: HTMLElement) {
  const packs = panel.querySelector<HTMLElement>('.sp-packs')!;
  packs.innerHTML = PACKS.map(
    (p) => `
    <button class="sp-pack" role="radio" aria-checked="${p.id === PACK}" data-pack="${p.id}">
      <span class="sp-thumb sp-thumb-${p.id}" aria-hidden="true"><i></i><i></i><i></i></span>
      <b>${p.label}</b><small>${p.blurb}</small>
    </button>`,
  ).join('');

  panel.querySelectorAll<HTMLButtonElement>('[data-appearance]').forEach((b) => {
    b.setAttribute('aria-checked', String(b.dataset.appearance === APPEARANCE));
    b.disabled = PACK === 'holo';
    b.onclick = () => {
      if (b.dataset.appearance !== APPEARANCE) choose({ appearance: b.dataset.appearance as Appearance });
    };
  });
  panel.querySelector('#sp-appearance')!.classList.toggle('is-disabled', PACK === 'holo');
  packs.querySelectorAll<HTMLButtonElement>('[data-pack]').forEach((b) => {
    b.onclick = () => {
      if (b.dataset.pack !== PACK) choose({ pack: b.dataset.pack as PackId });
    };
  });

  const set = (open: boolean) => {
    panel.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('style-open', open);
  };
  btn.onclick = (e) => {
    e.stopPropagation();
    set(panel.hidden !== false);
  };
  panel.querySelector<HTMLElement>('[data-close-style]')!.onclick = () => set(false);
  document.addEventListener('click', (e) => {
    if (!panel.hidden && !(e.target as HTMLElement).closest('#style-panel, #map-style')) set(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) set(false);
  });

  // "Auto" follows the system: reload when it switches between light and dark.
  if (PACK === 'explore' && APPEARANCE === 'auto') {
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => location.reload());
  }
}
