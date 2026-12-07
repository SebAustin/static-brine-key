/**
 * Keep keyboard focus inside an open dialog: Tab from its last control comes back to its first,
 * and Shift+Tab from its first goes to its last, so a keyboard player never tabs out behind it.
 */
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]';

export function focusables(container: ParentNode): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.closest('[hidden]') === null);
}

/** Handle a keydown for `container`: returns true when it moved focus (the event is then used). */
export function trapTab(container: ParentNode, event: KeyboardEvent, active: Element | null): boolean {
  if (event.key !== 'Tab') return false;
  const items = focusables(container);
  const first = items[0];
  const last = items[items.length - 1];
  if (!first || !last) return false;
  const inside = active !== null && items.includes(active as HTMLElement);
  if (event.shiftKey && (active === first || !inside)) {
    last.focus();
    return true;
  }
  if (!event.shiftKey && (active === last || !inside)) {
    first.focus();
    return true;
  }
  return false;
}
