const DEFAULT_MAX_DIMENSION = 1600;
const DEFAULT_QUALITY = 0.8;
/** Sa ilalim nito, hindi na kailangang i-re-encode — masisira lang ang kalidad. */
const SKIP_BELOW_BYTES = 400_000;

export function scaledSize(width: number, height: number, max: number) {
  const longest = Math.max(width, height);
  if (!longest || longest <= max) return { width, height };
  const ratio = max / longest;
  return { width: Math.round(width * ratio), height: Math.round(height * ratio) };
}

/**
 * Paliitin ang larawan bago i-upload. Ang 8 MB na litrato ng phone ay nagiging
 * ~300 KB — mas mabilis sa mobile data at hindi tatamaan ang 5 MB na limit.
 *
 * Ibinalik ang orihinal kapag: hindi larawan, GIF/SVG, malabo ang decode
 * (HEIC sa ilang browser), o hindi naman lumiit.
 */
export async function compressImage(
  file: File,
  max = DEFAULT_MAX_DIMENSION,
  quality = DEFAULT_QUALITY,
): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  if (file.type === "image/gif" || file.type === "image/svg+xml") return file;
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return file;

  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = scaledSize(bitmap.width, bitmap.height, max);

    if (width === bitmap.width && height === bitmap.height && file.size <= SKIP_BELOW_BYTES) {
      bitmap.close();
      return file;
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return file;
    }

    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality),
    );
    if (!blob || blob.size >= file.size) return file;

    const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], name, { type: "image/jpeg", lastModified: Date.now() });
  } catch {
    return file;
  }
}
