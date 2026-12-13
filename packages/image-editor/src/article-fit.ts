/** Preserve square and upright photos in wide editorial frames, including archive portraits. */
export function articleFit(width: number | null, height: number | null): 'cover' | 'contain' {
  return width && height && width * 3 >= height * 4 ? 'cover' : 'contain';
}
