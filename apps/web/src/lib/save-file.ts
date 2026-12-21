/**
 * Getting a file and handing it to the person: what the note's "Download
 * PDF" dialog and the PDF viewer use.
 *
 * Files are fetched rather than linked to, so the request goes through the
 * offline app (public/sw.js): a saved copy is used, offline too, and a new
 * one is saved. The bytes are then given to the browser as a download. (A
 * plain link would, on Android, go to the phone's downloader, which goes
 * around the offline app and fails without a connection.)
 */

/** Fetches a file, reporting how much has arrived (0–1, or null when the size isn't known). */
export async function fetchWithProgress(url: string, onProgress: (fraction: number | null) => void, signal?: AbortSignal): Promise<Blob> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);

  const type = response.headers.get("content-type") ?? "application/octet-stream";
  const total = Number(response.headers.get("content-length")) || 0;

  if (!response.body) {
    const blob = await response.blob();
    onProgress(1);
    return blob;
  }

  const reader = response.body.getReader();
  const pieces: Uint8Array[] = [];
  let received = 0;

  onProgress(total ? 0 : null);

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;

    pieces.push(value);
    received += value.length;
    onProgress(total ? Math.min(received / total, 1) : null);
  }

  onProgress(1);
  return new Blob(pieces as BlobPart[], { type });
}

/** Saves bytes as a file on the device, under the name given. */
export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = fileName;
  link.rel = "noopener";
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();

  // Some browsers read the file after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
