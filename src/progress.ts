/** Remembers in this browser how far the player has got. */
const KEY = 'tumbles-adventures.unlocked';

// Also kept here, in case the browser blocks storage.
let highest = read();

function read(): number {
  try {
    const saved = Number(localStorage.getItem(KEY));
    return Number.isInteger(saved) && saved > 0 ? saved : 0;
  } catch {
    return 0;
  }
}

export function isUnlocked(index: number): boolean {
  return index <= highest;
}

export function unlock(index: number): void {
  if (index <= highest) return;
  highest = index;
  try {
    localStorage.setItem(KEY, String(index));
  } catch {
    // It still counts until the page is closed.
  }
}
