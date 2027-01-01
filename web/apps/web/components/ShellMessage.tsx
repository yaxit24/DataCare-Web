'use client';
import { useEffect } from 'react';
import {
  REFUSAL_SELECTOR,
  REFUSAL_WAIT_MS,
  isRefusalAction,
  messageSnapshot,
  newRefusal,
  stillRefusal,
} from '../lib/shellMessage';

/** The pinned refusal box, and the work area's room for it (globals.css). */
export const PINNED_ATTRIBUTE = 'data-shell-message';
const OPEN_ATTRIBUTE = 'data-shell-message-open';
const ROOM_PROPERTY = '--shell-message-space';

/**
 * The shell message area (U100). The desktop shows a save refusal as a MsgBox in front of the form
 * (`Interaction.MsgBox`, e.g. "Please Insert Party and try", TR_SALE.cs:15076-15081). A web screen draws its refusal as
 * a `.msg.err` box, often under the items grid and so below the fold at 1366x768.
 *
 * After a save, or a press of the bar's Print or Delete (lib/shellMessage.ts `isRefusalAction`, B377), the first refusal
 * box that appears or changes is pinned to the top of the work area. It is the screen's own box (the text stays exactly the screen's), and the work area makes room for
 * it, so it covers nothing that was on screen. It goes back to its place as soon as it is no longer a refusal on the
 * screen (removed, emptied, hidden or turned into another kind of message), on Esc, or on a click on it. Visual only:
 * the focus stays where it was and the form is not blocked.
 */
export function useShellMessage(): void {
  useEffect(() => {
    const content = document.querySelector<HTMLElement>('main.content');
    if (!content) return;
    let waitUntil = 0;
    let waitPath = '';
    let pressing = false;
    let before = new Map<HTMLElement, string>();
    let pinned: HTMLElement | null = null;
    let addedRole = false;
    let sizer: ResizeObserver | null = null;
    const boxes = () => Array.from(content.querySelectorAll<HTMLElement>(REFUSAL_SELECTOR));

    const release = () => {
      if (!pinned) return;
      pinned.removeAttribute(PINNED_ATTRIBUTE);
      if (addedRole) pinned.removeAttribute('role');
      pinned = null;
      addedRole = false;
      sizer?.disconnect();
      sizer = null;
      content.removeAttribute(OPEN_ATTRIBUTE);
      content.style.removeProperty(ROOM_PROPERTY);
    };
    const pin = (box: HTMLElement) => {
      if (pinned === box) return;
      release();
      pinned = box;
      box.setAttribute(PINNED_ATTRIBUTE, 'pinned');
      if (!box.hasAttribute('role')) {
        box.setAttribute('role', 'alert');
        addedRole = true;
      }
      const room = () => content.style.setProperty(ROOM_PROPERTY, `${box.offsetHeight}px`);
      room();
      content.setAttribute(OPEN_ATTRIBUTE, '');
      sizer = new ResizeObserver(room);
      sizer.observe(box);
    };
    const showing = (box: HTMLElement) => {
      if (!stillRefusal(box)) return false;
      const style = getComputedStyle(box);
      return style.display !== 'none' && style.visibility !== 'hidden';
    };
    const check = () => {
      if (pinned && !showing(pinned)) release();
      // Never between press and release: a message of the box just left would move the button away, and the click with it.
      if (!waitUntil || pressing) return;
      if (Date.now() > waitUntil || window.location.pathname !== waitPath) {
        waitUntil = 0;
        return;
      }
      const box = newRefusal(boxes(), before);
      if (!box) return;
      waitUntil = 0;
      pin(box);
    };
    const onAction = (event: Event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target || !content.contains(target)) return;
      if (event.type === 'click' && pinned?.contains(target)) {
        release();
        return;
      }
      if (!isRefusalAction(event.type, target)) return;
      waitUntil = Date.now() + REFUSAL_WAIT_MS;
      waitPath = window.location.pathname;
      before = messageSnapshot(boxes());
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') release();
    };
    const onPointer = (event: Event) => {
      pressing = event.type === 'pointerdown';
    };
    const pointerEvents = ['pointerdown', 'pointerup', 'pointercancel'];
    for (const type of pointerEvents) document.addEventListener(type, onPointer, true);
    // Attributes too: a status box that turns from error to success, or is hidden, changes only its class or hidden.
    const observer = new MutationObserver(check);
    observer.observe(content, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['class', 'hidden', 'style'],
    });
    document.addEventListener('click', onAction, true);
    document.addEventListener('submit', onAction, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      observer.disconnect();
      for (const type of pointerEvents) document.removeEventListener(type, onPointer, true);
      document.removeEventListener('click', onAction, true);
      document.removeEventListener('submit', onAction, true);
      document.removeEventListener('keydown', onKey, true);
      release();
    };
  }, []);
}
