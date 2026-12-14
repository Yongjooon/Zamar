import { ESCAPE_CLUES } from '../../shared/escape.js';

// The clue ID keeps the image tied to its digit even when scanned out of order.
export const ESCAPE_HINTS = [
  { clueId: 'forest', src: '/escape-hint-1.png', alt: '블록 배경에서 한 손을 든 사람과 L을 가져가 문구' }, // 6
  { clueId: 'meadow', src: '/escape-hint-2.png', alt: '엘리베이터 거울 앞에서 손을 맞대는 모습' }, // 3
  { clueId: 'courtyard', src: '/escape-hint-3.png', alt: '배전함 위 천장 근처에 놓인 상자' }, // 7
  { clueId: 'doorway', src: '/escape-hint-4.png', alt: '어두운 공간에서 바닥을 기어 나오는 모습' }, // 1
];

export function remainingEscapeHints(digits) {
  return ESCAPE_HINTS.filter(({ clueId }) => {
    const position = ESCAPE_CLUES.findIndex(({ id }) => id === clueId);
    return position >= 0 && digits?.[position] === '?';
  });
}
