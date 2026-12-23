/** The game's address for an old `/m1` one, keeping its query (`?cast=`, `?beam=` and the rest). */
export const toPlay = ({ search, hash }: { search: string; hash: string }) => ({
  pathname: '/play',
  search,
  hash,
});
