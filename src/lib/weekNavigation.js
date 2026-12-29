export function weekNeighbors(weeks, weekIndex, selectedSunday) {
  const week = weeks[weekIndex];
  return {
    previousIndex: week ? weekIndex - 1 : weeks.findLastIndex((entry) => entry.sunday < selectedSunday),
    nextIndex: week ? weekIndex + 1 : weeks.findIndex((entry) => entry.sunday > selectedSunday),
  };
}

export function swipeDirection(origin, target) {
  const dx = target.clientX - origin.clientX;
  const dy = target.clientY - origin.clientY;
  return Math.abs(dx) >= 55 && Math.abs(dx) > Math.abs(dy) * 1.5 ? (dx > 0 ? -1 : 1) : 0;
}
