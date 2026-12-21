/**
 * Downloads a list of addresses one at a time, in order. One that fails
 * (gone from the site, a dropped connection) is counted and skipped; the
 * queue never retries in a loop. Before each address it asks whether to
 * pause (the connection changed, the person pressed Stop).
 */
export async function runQueue(
  addresses: string[],
  fetchOne: (address: string) => Promise<boolean>,
  shouldPause: () => boolean,
  onProgress: (done: number, failed: number) => void,
): Promise<"done" | "paused"> {
  let done = 0;
  let failed = 0;

  for (const address of addresses) {
    if (shouldPause()) return "paused";

    const ok = await fetchOne(address).catch(() => false);
    if (ok) done++;
    else failed++;

    onProgress(done, failed);
  }

  return "done";
}
