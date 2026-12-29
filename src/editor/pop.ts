/** Põe um menu abaixo do cursor ou, se não couber (teclado do telemóvel aberto), acima. */
export function placePop(el: HTMLElement, rect: DOMRect) {
  const vv = window.visualViewport;
  const top = vv?.offsetTop ?? 0;
  const bottom = top + (vv?.height ?? innerHeight);
  const below = bottom - rect.bottom - 14;
  const above = rect.top - top - 14;
  const up = below < 220 && above > below;
  el.style.maxHeight = Math.max(120, Math.min(340, up ? above : below)) + 'px';
  el.style.left = Math.max(8, Math.min(rect.left, innerWidth - el.offsetWidth - 8)) + 'px';
  el.style.top = (up ? rect.top - el.offsetHeight - 6 : rect.bottom + 6) + 'px';
}
