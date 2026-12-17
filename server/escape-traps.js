// The original 23 printed QR images all decode to an empty string.
export const ESCAPE_TRAPS = [
  ...Array.from({ length: 23 }, (_, index) => ({ filename: `${index + 1}.png`, token: '' })),
  { filename: '24.png', token: 'zamar:escape:trap:v1:6fe7b42b-2a87-42c2-9914-e5930c079de4' },
  { filename: '25.png', token: 'zamar:escape:trap:v1:d96e291d-a49e-428e-b7a7-0f7d7a4386eb' },
];

export const ESCAPE_SCAN_COOLDOWN_MS = 3 * 60 * 1000;
const trapTokens = new Set(ESCAPE_TRAPS.map(({ token }) => token));

export function isEscapeTrap(code) {
  return trapTokens.has(code);
}
