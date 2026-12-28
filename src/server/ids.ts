/** 128 random bits as 22 URL-safe characters. */
export function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export const isRoomId = (s: string): boolean => /^[A-Za-z0-9_-]{22}$/.test(s);
