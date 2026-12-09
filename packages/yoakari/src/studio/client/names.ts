// File names for pictures added in the studio (to a post's folder, or to src/assets/ from the settings).

/** The name a picked or pasted file is saved under: its own, or a dated one for an unnamed paste. */
export function fileNameFor(file: File) {
  if (file.name && file.name !== 'image.png') return file.name;
  const ext = file.type.split('/')[1]?.replace('jpeg', 'jpg').replace('svg+xml', 'svg') ?? 'png';
  return `image-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}.${ext}`;
}

/** `wanted` made safe for a path and a Markdown link (lower-case extension), with -2, -3… when the name is taken. */
export function uniqueFileName(wanted: string, taken: Set<string>) {
  const clean = wanted.normalize('NFC').replace(/[\\/:*?"<>|#%\s]+/g, '-').replace(/^-+|-+$/g, '') || 'image';
  const dot = clean.lastIndexOf('.');
  const [stem, ext] = dot > 0 ? [clean.slice(0, dot), clean.slice(dot).toLowerCase()] : [clean, ''];
  let name = `${stem}${ext}`;
  for (let i = 2; taken.has(name); i++) name = `${stem}-${i}${ext}`;
  return name;
}

export const isImageName = (name: string) => /\.(png|jpe?g|webp|gif|avif|svg)$/i.test(name);

/** A URL or a site path (`/x.png`, loaded as is), as opposed to a file next to the document (`./x.png`). */
export const isExternal = (src: string) => /^([a-z][\w+.-]*:|\/)/i.test(src);
