/**
 * Which connection the device is on, and whether NoteX is running as the
 * installed app. Only Chrome on Android says Wi-Fi or mobile data
 * (navigator.connection.type); anything that can't be told counts as mobile
 * data, so nothing is downloaded behind the person's back.
 *
 * For testing on a computer: localStorage["notex-net"] = "offline" | "wifi" |
 * "cellular" | "unknown" pretends to be on that connection, and
 * localStorage["notex-installed"] = "1" pretends to be the installed app.
 */

export type Net = "offline" | "wifi" | "cellular" | "unknown";

interface ConnectionLike {
  type?: string;
  saveData?: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
}

const NETS: Net[] = ["offline", "wifi", "cellular", "unknown"];

export function classify(online: boolean, connection: ConnectionLike | undefined, override: string | null): Net {
  if (override && (NETS as string[]).includes(override)) return override as Net;
  if (!online) return "offline";
  if (connection?.saveData) return "cellular";
  if (connection?.type === "wifi" || connection?.type === "ethernet") return "wifi";
  if (connection?.type === "cellular" || connection?.type === "bluetooth" || connection?.type === "wimax") return "cellular";
  return "unknown";
}

const stored = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const connection = () => (navigator as Navigator & { connection?: ConnectionLike }).connection;

export const network = (): Net => classify(navigator.onLine, connection(), stored("notex-net"));

export const isInstalled = () =>
  stored("notex-installed") === "1" ||
  matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export function onNetworkChange(callback: () => void) {
  addEventListener("online", callback);
  addEventListener("offline", callback);
  connection()?.addEventListener?.("change", callback);
}
