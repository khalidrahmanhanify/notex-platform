/**
 * Runs the offline app's real service worker (apps/web/public/sw.js, with
 * sw-core.js) in Node, on a pretend phone: a site to fetch from, the page
 * store (Cache Storage) and the database (IndexedDB), all in memory.
 *
 * What browsers do and Node doesn't is copied here, because the worker
 * depends on it: a page may not be opened with a response that was
 * redirected; the browser follows a redirect given to it by itself; the page
 * store keeps the "redirected" mark, and refuses partial (206) answers; and
 * the browser's own cache keeps a file as long as the site says, unless asked
 * to check (`browserCache`). The worker's own waiting runs ten times faster.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const PUBLIC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "apps", "web", "public");
const ORIGIN = "https://notex.test";

interface Marks {
  redirected?: boolean;
  type?: string;
  url?: string;
}

/** A response as a browser's network gives it: marked redirected, or "opaqueredirect". */
class NetResponse extends Response {
  // Not set yet while Response itself is being made, which already asks for the status.
  private marks?: Marks;

  constructor(body: BodyInit | null, init: ResponseInit, marks: Marks = {}) {
    super(body, init);
    this.marks = marks;
  }

  get redirected() {
    return this.marks?.redirected ?? false;
  }
  get type() {
    return (this.marks?.type ?? "basic") as ResponseType;
  }
  get status() {
    return this.type === "opaqueredirect" ? 0 : super.status;
  }
  get ok() {
    return this.type === "opaqueredirect" ? false : super.ok;
  }
  clone() {
    const copy = super.clone();
    return new NetResponse(copy.body, { status: copy.status, statusText: copy.statusText, headers: copy.headers }, this.marks) as unknown as Response;
  }
}

/** What the site answers at an address. A string is a page's HTML. */
export type Answer = string | { body?: string | Uint8Array; status?: number; type?: string; redirectTo?: string; delay?: number };

const typeOf = (address: string) =>
  /\.pdf$/.test(address) ? "application/pdf" : /\.m?js$/.test(address) ? "text/javascript" : /\.css$/.test(address) ? "text/css" : /\.json$/.test(address) ? "application/json" : /\.\w+$/.test(address) ? "application/octet-stream" : "text/html; charset=utf-8";

interface FakeRequest {
  url: string;
  method: string;
  mode: string;
  destination: string;
  /** "no-cache" when the person reloads the page. */
  cache: string;
  headers: Headers;
}

export function startWorker(site: Record<string, Answer>) {
  const phone = {
    online: true,
    site,
    /** Every request that reached the network, in order. */
    asked: [] as string[],
    /** How many requests are on the network now, and the most there ever were. */
    active: 0,
    most: 0,
    /** What the browser's own cache still holds (files the site says to keep for a day). */
    browserCache: new Map<string, Uint8Array>(),
    caches: new Map<string, Map<string, { bytes: Uint8Array; status: number; headers: [string, string][]; redirected: boolean }>>(),
    stores: { items: new Map<string, any>(), blobs: new Map<string, any>() } as Record<string, Map<string, any>>,
    /** Set to make the database never answer. */
    databaseHangs: false,
  };

  const encoder = new TextEncoder();
  const bytesOf = (body: string | Uint8Array | undefined) => (typeof body === "string" ? encoder.encode(body) : (body ?? new Uint8Array()));

  /* ---------- The network ---------- */

  async function answer(address: string, init: { cache?: string; navigation?: boolean }, redirected = false): Promise<Response> {
    const found = phone.site[address];
    const known = typeof found === "string" ? { body: found } : found;

    if (known?.redirectTo) {
      if (!phone.online) throw new TypeError("Failed to fetch");
      if (init.navigation) return new NetResponse(null, { status: 200 }, { type: "opaqueredirect" }) as unknown as Response;
      phone.asked.push(address);
      return answer(known.redirectTo, init, true);
    }

    const isKeptByBrowser = /^\/(materials|pdf)\//.test(address);
    const held = isKeptByBrowser && init.cache !== "no-cache" ? phone.browserCache.get(address) : undefined;
    if (held) return new NetResponse(held as BodyInit, { headers: { "content-type": typeOf(address) } }) as unknown as Response;

    if (!phone.online) throw new TypeError("Failed to fetch");

    phone.asked.push(address);
    phone.most = Math.max(phone.most, ++phone.active);
    try {
      await new Promise((resolve) => setTimeout(resolve, known?.delay ?? 1));
      if (!phone.online) throw new TypeError("Failed to fetch");
    } finally {
      phone.active--;
    }

    if (!known) return new NetResponse("Not found", { status: 404, headers: { "content-type": "text/html" } }) as unknown as Response;

    const bytes = bytesOf(known.body);
    if (isKeptByBrowser && (known.status ?? 200) === 200) phone.browserCache.set(address, bytes);
    return new NetResponse(bytes as BodyInit, { status: known.status ?? 200, headers: { "content-type": known.type ?? typeOf(address) } }, { redirected, url: ORIGIN + address }) as unknown as Response;
  }

  const fetching = (input: string | FakeRequest, init: { cache?: string } = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url, ORIGIN);
    // Given options, the browser no longer treats a request as the opening of a page.
    const navigation = typeof input !== "string" && input.mode === "navigate" && Object.keys(init).length === 0;
    return answer(url.pathname, { ...init, navigation });
  };

  /* ---------- The page store ---------- */

  const keyOf = (input: any) => {
    const url = new URL(typeof input === "string" ? input : input.url, ORIGIN);
    url.hash = "";
    return url.href;
  };

  const cacheApi = (kept: Map<string, any>) => ({
    async put(input: any, response: Response) {
      if (response.status === 206) throw new TypeError("Partial response (status code 206) is unsupported");
      const redirected = response.redirected;
      const bytes = new Uint8Array(await response.arrayBuffer());
      kept.set(keyOf(input), { bytes, status: response.status, headers: [...response.headers], redirected });
    },
    async match(input: any) {
      const found = kept.get(keyOf(input));
      return found && (new NetResponse(found.bytes, { status: found.status, headers: found.headers }, { redirected: found.redirected }) as unknown as Response);
    },
    keys: async () => [...kept.keys()].map((url) => ({ url })),
    delete: async (input: any) => kept.delete(keyOf(input)),
  });

  const caches = {
    async open(name: string) {
      if (!phone.caches.has(name)) phone.caches.set(name, new Map());
      return cacheApi(phone.caches.get(name)!);
    },
    keys: async () => [...phone.caches.keys()],
    delete: async (name: string) => phone.caches.delete(name),
  };

  /* ---------- The database ---------- */

  const settle = (request: any, handler: string) => setImmediate(() => request[handler]?.());

  const db = {
    objectStoreNames: { contains: () => true },
    transaction(name: string) {
      const rows = phone.stores[name];
      const transaction: any = {
        objectStore: () => ({
          get: (key: string) => ({ result: structuredClone(rows.get(key)) }),
          getAll: () => ({ result: structuredClone([...rows.values()]) }),
          put: (row: any) => (rows.set(row.url, structuredClone(row)), {}),
          delete: (key: string) => (rows.delete(key), {}),
        }),
      };
      if (!phone.databaseHangs) settle(transaction, "oncomplete");
      return transaction;
    },
  };

  const indexedDB = {
    open() {
      const request: any = { result: db };
      if (!phone.databaseHangs) settle(request, "onsuccess");
      return request;
    },
  };

  /* ---------- The worker ---------- */

  const listeners: Record<string, (event: any) => void> = {};
  const scope: any = {
    location: new URL(ORIGIN),
    addEventListener: (type: string, listener: (event: any) => void) => (listeners[type] = listener),
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
    caches,
    indexedDB,
    fetch: fetching,
    Response,
    Headers,
    URL,
    crypto: globalThis.crypto,
    // The worker's waiting passes ten times faster than it would on a phone.
    setTimeout: (work: () => void, wait: number) => setTimeout(work, wait / 10),
    clearTimeout,
    console,
  };
  scope.self = scope;
  scope.importScripts = (name: string) => vm.runInContext(readFileSync(path.join(PUBLIC, name), "utf8"), scope);
  vm.createContext(scope);
  vm.runInContext(readFileSync(path.join(PUBLIC, "sw.js"), "utf8"), scope);

  /** Sends the worker an event and waits for everything it set going. */
  async function dispatch(type: string, extra: Record<string, unknown> = {}) {
    const pending: Promise<unknown>[] = [];
    let response: Promise<Response> | undefined;

    listeners[type]({ ...extra, waitUntil: (work: Promise<unknown>) => pending.push(work), respondWith: (work: Promise<Response>) => (response = Promise.resolve(work)) });

    const given = await response?.catch(() => null);
    const finished = (async () => {
      for (let at = 0; at < pending.length; at++) await pending[at];
    })();

    return { given, finished };
  }

  const request = (address: string, more: Partial<FakeRequest> & { save?: string } = {}): FakeRequest => ({
    url: new URL(address, ORIGIN).href,
    method: "GET",
    mode: more.mode ?? "cors",
    destination: more.destination ?? "",
    cache: more.cache ?? "default",
    headers: more.headers ?? new Headers(more.save ? { "X-NoteX-Save": more.save } : {}),
  });

  /** Something the page fetches (the site's router, the downloader); everything it set going has finished. */
  async function get(address: string, more: Parameters<typeof request>[1] = {}) {
    const { given, finished } = await dispatch("fetch", { request: request(address, more) });
    if (!given) return null;
    const answered = { status: given.status, ok: given.ok, redirected: given.redirected, text: "", bytes: new Uint8Array() };
    answered.bytes = new Uint8Array(await given.arrayBuffer());
    answered.text = new TextDecoder().decode(answered.bytes);
    await finished;
    return answered;
  }

  /** The browser opening an address, by its rules. */
  async function open(address: string, more: { cache?: string } = {}): Promise<{ at: string; text: string } | "ERR_FAILED"> {
    const { given, finished } = await dispatch("fetch", { request: request(address, { mode: "navigate", destination: "document", ...more }) });
    await finished;

    if (!given || given.type === "error" || given.redirected) return "ERR_FAILED";
    if (given.type === "opaqueredirect") return open((phone.site[address] as { redirectTo: string }).redirectTo);
    return { at: address, text: await given.text() };
  }

  const install = async () => {
    await (await dispatch("install")).finished;
    await (await dispatch("activate")).finished;
  };

  /** What the page asks the worker (/__notex/saved, sync, semester). */
  const ask = async (what: "saved" | "sync" | "semester") => JSON.parse((await get(`/__notex/${what}`))!.text);

  const cache = (kind: "pages" | "files") => {
    const name = [...phone.caches.keys()].find((key) => key.startsWith(`notex-${kind}-`));
    return name ? phone.caches.get(name)! : new Map();
  };
  /** The paths kept in the page store, sorted. */
  const keptPaths = (kind: "pages" | "files") => [...cache(kind).keys()].map((url) => new URL(url).pathname).sort();

  return Object.assign(phone, { get, open, install, ask, cache, keptPaths, dispatch, request });
}
