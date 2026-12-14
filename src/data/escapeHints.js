import { ESCAPE_CLUES } from '../../shared/escape.js';

// Add each image URL to src when the hint images are supplied.
// The clue ID keeps the image tied to its digit even when scanned out of order.
export const ESCAPE_HINTS = [
  { clueId: 'forest', src: null, alt: '첫 번째 자리의 힌트 이미지' }, // 6
  { clueId: 'meadow', src: null, alt: '두 번째 자리의 힌트 이미지' }, // 3
  { clueId: 'courtyard', src: null, alt: '세 번째 자리의 힌트 이미지' }, // 7
  { clueId: 'doorway', src: null, alt: '네 번째 자리의 힌트 이미지' }, // 1
];

export function remainingEscapeHints(digits) {
  return ESCAPE_HINTS.filter(({ clueId }) => {
    const position = ESCAPE_CLUES.findIndex(({ id }) => id === clueId);
    return position >= 0 && digits?.[position] === '?';
  });
}
