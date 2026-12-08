/**
 * On narrow screens the event panel becomes a bottom sheet with three snap
 * points. Drag the handle (or tap it) to move between them. On wide screens
 * this does nothing.
 */
export type SheetState = 'peek' | 'half' | 'full';

const MOBILE = window.matchMedia('(max-width: 760px)');
const PEEK_PX = 150;

export class Sheet {
  state: SheetState = 'peek';
  private onChange: (s: SheetState) => void;

  constructor(
    private el: HTMLElement,
    handle: HTMLElement,
    onChange: (s: SheetState) => void,
  ) {
    this.onChange = onChange;
    this.apply();
    MOBILE.addEventListener('change', () => this.apply());
    window.addEventListener('resize', () => this.apply());

    // Drag to resize; a tap without movement cycles peek -> half -> full -> peek.
    let startY = 0;
    let startVisible = 0;
    let dragging = false;
    let moved = false;
    handle.addEventListener('pointerdown', (e) => {
      if (!MOBILE.matches) return;
      dragging = true;
      moved = false;
      startY = e.clientY;
      startVisible = this.visibleHeight();
      handle.setPointerCapture(e.pointerId);
      el.classList.add('is-dragging');
    });
    handle.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dy = e.clientY - startY;
      if (Math.abs(dy) > 4) moved = true;
      const vis = Math.max(PEEK_PX * 0.6, Math.min(this.fullHeight(), startVisible - dy));
      el.style.transform = `translateY(${this.fullHeight() - vis}px)`;
    });
    const end = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      el.classList.remove('is-dragging');
      el.style.transform = '';
      if (!moved) {
        this.set(this.state === 'peek' ? 'half' : this.state === 'half' ? 'full' : 'peek');
        return;
      }
      const vis = startVisible - (e.clientY - startY);
      const snaps: [SheetState, number][] = [
        ['peek', PEEK_PX],
        ['half', this.halfHeight()],
        ['full', this.fullHeight()],
      ];
      snaps.sort((a, b) => Math.abs(a[1] - vis) - Math.abs(b[1] - vis));
      this.set(snaps[0][0]);
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }

  get mobile() {
    return MOBILE.matches;
  }

  set(state: SheetState) {
    if (!MOBILE.matches) return;
    this.state = state;
    this.apply();
    this.onChange(state);
  }

  private fullHeight() {
    return this.el.offsetHeight || window.innerHeight * 0.85;
  }
  private halfHeight() {
    return Math.round(window.innerHeight * 0.5);
  }

  /** Pixels of the screen the sheet currently covers (0 on desktop). */
  visibleHeight(): number {
    if (!MOBILE.matches) return 0;
    return this.state === 'peek' ? PEEK_PX : this.state === 'half' ? this.halfHeight() : this.fullHeight();
  }

  private apply() {
    const vis = this.visibleHeight();
    this.el.dataset.sheet = MOBILE.matches ? this.state : '';
    this.el.style.setProperty('--sheet-offset', MOBILE.matches ? `${this.fullHeight() - vis}px` : '0px');
    document.documentElement.style.setProperty('--sheet-visible', `${vis}px`);
    document.body.classList.toggle('sheet-full', MOBILE.matches && this.state === 'full');
  }
}
