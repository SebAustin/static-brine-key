/**
 * Keep keyboard focus inside an open dialog. Tab and Shift+Tab are handled here rather than left
 * to the browser: Safari's Tab skips buttons by default, so its own order would walk straight out
 * of a dialog of buttons. Here every control in the dialog is reached, in order, and it wraps.
 */
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]';

const isGrouped = (el: Element | null): el is HTMLInputElement => el instanceof HTMLInputElement && el.type === 'radio' && el.name !== '';

/** The usable radios sharing `radio`'s name. */
function groupOf(container: ParentNode, radio: HTMLInputElement): HTMLInputElement[] {
  return [...container.querySelectorAll<HTMLInputElement>('input[type="radio"]')].filter(
    (r) => r.name === radio.name && !r.disabled && r.closest('[hidden]') === null,
  );
}

export function focusables(container: ParentNode): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => {
    if (el.closest('[hidden]') !== null) return false;
    // A named radio group is one Tab stop: its checked radio (arrow keys move within it).
    if (isGrouped(el)) {
      const group = groupOf(container, el);
      const stop = group.find((r) => r.checked) ?? group[0];
      return el === stop;
    }
    return true;
  });
}

/** Handle a keydown for `container`: on Tab, move focus to the next (or previous) control and return true. */
export function trapTab(container: ParentNode, event: KeyboardEvent, active: Element | null): boolean {
  if (event.key !== 'Tab') return false;
  const items = focusables(container);
  if (items.length === 0) return false;
  // A radio that isn't the group's stop (just moved off by arrows) counts as its group's stop.
  const at = items.findIndex((item) => item === active || (isGrouped(active) && isGrouped(item) && item.name === active.name));
  const next = at < 0 ? (event.shiftKey ? items.length - 1 : 0) : (at + (event.shiftKey ? -1 : 1) + items.length) % items.length;
  items[next]!.focus();
  return true;
}
