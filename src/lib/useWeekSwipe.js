import { useRef } from 'react';
import { swipeDirection } from './weekNavigation.js';

export function useWeekSwipe(onSwipe) {
  const touch = useRef(null);
  const suppressClickUntil = useRef(0);

  function cancel() { touch.current = null; }

  return {
    onTouchStart(event) {
      if (event.touches.length !== 1 || event.target.closest('input, textarea, select, [contenteditable], dialog, .videoFrame')) {
        cancel(); return;
      }
      const { identifier, clientX, clientY } = event.touches[0];
      touch.current = { identifier, clientX, clientY };
    },
    onTouchMove(event) {
      if (event.touches.length !== 1) { cancel(); return; }
      const origin = touch.current;
      if (!origin) return;
      const dx = event.touches[0].clientX - origin.clientX;
      const dy = event.touches[0].clientY - origin.clientY;
      // Once the user starts scrolling vertically, keep that gesture as a scroll.
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) cancel();
    },
    onTouchEnd(event) {
      const origin = touch.current;
      cancel();
      if (!origin || event.touches.length) return;
      const target = Array.from(event.changedTouches).find((item) => item.identifier === origin.identifier);
      if (!target) return;
      const direction = swipeDirection(origin, target);
      if (!direction) return;
      suppressClickUntil.current = Date.now() + 400;
      onSwipe(direction);
    },
    onTouchCancel: cancel,
    onClickCapture(event) {
      // Swiping on a song or date button must not also activate it as a tap.
      if (Date.now() < suppressClickUntil.current) {
        event.preventDefault(); event.stopPropagation();
      }
    },
  };
}
