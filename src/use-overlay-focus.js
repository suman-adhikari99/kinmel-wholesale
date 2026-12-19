import { useEffect } from 'react';

export function useOverlayFocus(open, ref, close) {
  useEffect(() => {
    if (!open || !ref.current) return;
    const overlay = ref.current;
    const opener = document.activeElement;
    const overflow = document.body.style.overflow;
    const focusables = () => [...overlay.querySelectorAll(
      'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex="0"]'
    )].filter(element => element.getClientRects().length);
    const frame = requestAnimationFrame(() => {
      const first = overlay.querySelector('[data-initial-focus]') || focusables()[0] || overlay;
      first.focus({ preventScroll: true });
    });
    document.body.style.overflow = 'hidden';
    function keyboard(event) {
      if (document.querySelector('dialog[open]')) return;
      if (event.key === 'Escape') close();
      if (event.key !== 'Tab') return;
      const elements = focusables();
      const index = elements.indexOf(document.activeElement);
      const loop = event.shiftKey ? index <= 0 : index < 0 || index === elements.length - 1;
      if (!loop) return;
      event.preventDefault();
      (elements[event.shiftKey ? elements.length - 1 : 0] || overlay).focus();
    }
    document.addEventListener('keydown', keyboard);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', keyboard);
      document.body.style.overflow = overflow;
      if (opener?.isConnected && !opener.closest('[inert]')) opener.focus();
    };
  }, [open, ref, close]);
}
