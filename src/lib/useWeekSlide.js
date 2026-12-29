import { useLayoutEffect, useRef } from 'react';
import { flushSync } from 'react-dom';

export function useWeekSlide(view) {
  const ref = useRef(null);
  const current = useRef(null);

  useLayoutEffect(() => () => {
    const job = current.current;
    current.current = null;
    job?.animation?.cancel();
  }, [view]);

  async function transition(direction, select) {
    if (current.current) return;
    const element = ref.current;
    if (!element?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      select(); return;
    }
    const job = { animation: null };
    current.current = job;
    try {
      job.animation = element.animate([
        { transform: 'translateX(0)', opacity: 1 },
        { transform: `translateX(${-direction * 100}%)`, opacity: 0 },
      ], { duration: 150, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' });
      await job.animation.finished;
      if (current.current !== job) return;
      // Commit the new date and content together before animating the incoming view.
      flushSync(select);
      if (current.current !== job) return;
      job.animation.cancel();
      job.animation = element.animate([
        { transform: `translateX(${direction * 100}%)`, opacity: 0 },
        { transform: 'translateX(0)', opacity: 1 },
      ], { duration: 210, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'both' });
      await job.animation.finished;
    } catch (error) {
      // Leaving the page or opening the editor cancels the animation.
      if (error.name !== 'AbortError') throw error;
    } finally {
      if (current.current === job) {
        job.animation?.cancel();
        current.current = null;
      }
    }
  }

  return { ref, transition };
}
