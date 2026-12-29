export const isResponseSong = (song) => song.section === 'response';

export function splitSetlist(entries) {
  return { songs: entries.filter((song) => !isResponseSong(song)), responseSong: entries.find(isResponseSong) ?? null };
}
