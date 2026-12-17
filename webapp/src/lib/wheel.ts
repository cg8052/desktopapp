export const WISHLIST = "https://throne.com/officialgoddessmyra/wishlist";
export const DEFAULT_TITLE = "Myra’s GACHA";
export const DEFAULT_GODDESS = "Myra";
export const DEFAULT_DEDICATION =
  "Tribute your goddess. Whatever pull you land on is the gift you send.";
export const DEFAULT_SIGNOFF = "Make your goddess happy~";

export type Slice = {
  id: string;
  label: string;
  amount: number;
  text: string;
  weight: number;
  flavor: string;
  url: string;
  once: boolean;
};

export type WheelBackground = "" | "low" | "medium" | "high";

export type Wheel = {
  title: string;
  goddess: string;
  dedication: string;
  signoff: string;
  wishlistUrl: string;
  slices: Slice[];
  spinLimit: boolean;
  spins: number;
  consume: boolean;
  background: WheelBackground;
  backgroundUrl: string;
};

export type WheelSource = "default" | "draft" | "sealed";
export type SavedWheel = { id: string; name: string; at: number; token: string };
export type PullHit = { face: string; at: number };

export function httpsMedia(value: string): string {
  const trimmed = value.trim().slice(0, 500);
  if (!trimmed || /^javascript:/i.test(trimmed)) return "";
  const withScheme = /^https:\/\//i.test(trimmed)
    ? trimmed
    : /^http:\/\//i.test(trimmed)
      ? `https://${trimmed.slice(7)}`
      : `https://${trimmed.replace(/^\/+/, "")}`;
  try {
    const parsed = new URL(withScheme);
    return parsed.protocol === "https:" ? parsed.toString() : "";
  } catch {
    return "";
  }
}

export function mediaSrc(url: string): string {
  const absolute = httpsMedia(url);
  if (!absolute || typeof window === "undefined") return absolute;
  try {
    if (new URL(absolute).origin === window.location.origin) return absolute;
  } catch {
    return "";
  }
  const prefix = /^\/hds-[a-z0-9]+-\d+-[a-z0-9]+(?=\/|$)/i.exec(window.location.pathname)?.[0] ?? "";
  return `${prefix}/api/media?u=${encodeURIComponent(absolute)}`;
}

export function isVideoMedia(url: string): boolean {
  return /\.(mp4|webm|ogg|mov)(\?|#|$)/i.test(url);
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function blankSlice(): Slice {
  return { id: uid(), label: "Item", amount: 0, text: "Item", weight: 12, flavor: "", url: "", once: false };
}

function priced(amount: number, weight: number, flavor: string): Slice {
  return { ...blankSlice(), amount, text: money(amount), label: money(amount), weight, flavor };
}

function phrase(text: string, weight: number, flavor: string): Slice {
  return { ...blankSlice(), amount: 0, text, label: text, weight, flavor };
}

const shell = {
  title: DEFAULT_TITLE,
  goddess: DEFAULT_GODDESS,
  dedication: DEFAULT_DEDICATION,
  signoff: DEFAULT_SIGNOFF,
  wishlistUrl: WISHLIST,
  spinLimit: false,
  spins: 5,
  consume: false,
  background: "" as WheelBackground,
  backgroundUrl: "",
};

export const LOW_STAKES_WHEEL: Wheel = {
  ...shell,
  background: "low",
  slices: [
    priced(5, 18, "A whisper. She noticed."),
    priced(10, 10, "A petal. Do not stop there."),
    priced(5, 18, "Again. She is still listening."),
    priced(20, 5, "Thorns. Now you have her attention."),
    priced(5, 18, "A small thing. Do not rush."),
    priced(10, 10, "A little louder."),
    priced(5, 18, "One more whisper."),
    priced(20, 5, "Thorns again."),
  ],
};

export const MEDIUM_STAKES_WHEEL: Wheel = {
  ...shell,
  background: "medium",
  slices: [
    priced(10, 18, "A petal. Do not stop there."),
    priced(20, 10, "Thorns. Now you have her attention."),
    priced(10, 18, "A little louder."),
    priced(50, 5, "Velvet. She might actually smile."),
    priced(10, 18, "She is still listening."),
    priced(20, 10, "Thorns again."),
    priced(10, 18, "Another petal."),
    priced(50, 5, "Velvet, once more."),
  ],
};

export const HIGH_STAKES_WHEEL: Wheel = {
  ...shell,
  background: "high",
  slices: [
    priced(20, 18, "Thorns. Now you have her attention."),
    priced(50, 10, "Velvet. She might actually smile."),
    priced(20, 18, "Thorns again."),
    priced(100, 5, "A crown. Send it without haggling."),
    priced(20, 18, "She expects this."),
    priced(50, 10, "Velvet, once more."),
    priced(20, 18, "Do not flinch."),
    priced(100, 5, "The crown, again."),
  ],
};

export const FATE_WHEEL: Wheel = {
  ...shell,
  slices: [
    phrase("Mercy", 28, "She lets this one pass."),
    phrase("Kneel", 14, "Down. She did not ask twice."),
    phrase("Praise", 26, "A kind word. Do not get used to it."),
    priced(20, 18, "A punishment. Send it."),
    phrase("A smile", 24, "Rare. She almost means it."),
    phrase("Beg", 10, "Use your words."),
    phrase("Forgiven", 22, "This once."),
    priced(50, 6, "She is not feeling kind."),
  ],
};

export const MENU_WHEELS = [
  { id: "low", name: "Low stakes" },
  { id: "medium", name: "Medium stakes" },
  { id: "high", name: "High stakes" },
  { id: "fate", name: "Reward / punishment" },
] as const;

export type MenuWheelId = (typeof MENU_WHEELS)[number]["id"];

export function menuWheel(id: MenuWheelId): Wheel {
  if (id === "medium") return MEDIUM_STAKES_WHEEL;
  if (id === "high") return HIGH_STAKES_WHEEL;
  if (id === "fate") return FATE_WHEEL;
  return LOW_STAKES_WHEEL;
}

export function cloneWheel(wheel: Wheel): Wheel {
  return { ...wheel, slices: wheel.slices.map((slice) => ({ ...slice })) };
}

export function money(amount: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(amount);
}

export function sliceFace(slice: Slice): string {
  const text = slice.text.trim();
  if (text) return text;
  return slice.label.trim() || "item";
}

export function tributeAmount(slice: Slice): number | null {
  const match = sliceFace(slice).match(/\$(\d{1,3}(?:,\d{3})*|\d+)/);
  if (!match) return null;
  const amount = Number(match[1].replace(/,/g, ""));
  return amount >= 1 && amount <= 100000 ? amount : null;
}

export function hitValue(face: string): number {
  const match = face.match(/\$(\d{1,3}(?:,\d{3})*|\d+)/);
  if (!match) return 0;
  const amount = Number(match[1].replace(/,/g, ""));
  return amount >= 1 && amount <= 100000 ? amount : 0;
}

export function spinBonus(slice: Slice): number {
  const match = sliceFace(slice).match(/\+(\d+)\s*spins?/i);
  if (!match) return 0;
  const count = Number(match[1]);
  return Number.isInteger(count) && count >= 1 && count <= 99 ? count : 0;
}

export function isWords(slice: Slice): boolean {
  return tributeAmount(slice) == null && spinBonus(slice) === 0;
}

export function sliceArcs(slices: { weight: number }[]): { start: number; end: number; mid: number }[] {
  const total = slices.reduce((sum, slice) => sum + Math.max(1, slice.weight), 0) || 1;
  let cursor = 0;
  return slices.map((slice) => {
    const sweep = (Math.max(1, slice.weight) / total) * 360;
    const arc = { start: cursor, end: cursor + sweep, mid: cursor + sweep / 2 };
    cursor += sweep;
    return arc;
  });
}

export function pickSlice(wheel: Wheel): Slice {
  const total = wheel.slices.reduce((sum, slice) => sum + Math.max(1, slice.weight), 0) || 1;
  let roll = Math.random() * total;
  for (const slice of wheel.slices) {
    roll -= Math.max(1, slice.weight);
    if (roll < 0) return slice;
  }
  return wheel.slices[wheel.slices.length - 1]!;
}

function mixIn(base: Slice[], extras: Slice[]): Slice[] {
  if (!extras.length) return base;
  const gap = Math.max(1, Math.floor(base.length / extras.length));
  const result = [...base];
  extras.forEach((extra, index) => {
    result.splice(Math.min(result.length, 1 + index * gap), 0, extra);
  });
  return result;
}

export function withSpinLimit(wheel: Wheel, spins: number): Wheel {
  const have = wheel.slices.filter((slice) => /^\+1 spin/i.test(slice.text.trim())).length;
  const extras: Slice[] = [];
  for (let i = have; i < 3 && wheel.slices.length + extras.length < 20; i += 1) {
    extras.push({
      ...blankSlice(),
      text: "+1 spin + $5",
      label: "+1 spin + $5",
      amount: 5,
      weight: 16,
      flavor: "One more spin, and five dollars.",
    });
  }
  return { ...wheel, spinLimit: true, spins, slices: mixIn(wheel.slices, extras) };
}

export function limitSpins(wheel: Wheel): Wheel {
  if (!wheel.consume || !wheel.spinLimit) return wheel;
  const spins = Math.min(Math.max(0, wheel.spins), wheel.slices.length);
  return spins === wheel.spins ? wheel : { ...wheel, spins };
}

export function normalize(wheel: Wheel): Wheel {
  const slices = wheel.slices
    .map((slice) => ({
      ...slice,
      text: (slice.text || slice.label).trim().slice(0, 32) || "Item",
      label: (slice.label || slice.text).trim().slice(0, 32) || "Item",
      weight: Math.max(1, Math.min(999, Math.round(slice.weight || 1))),
      flavor: slice.flavor.trim().slice(0, 140),
      url: slice.url.trim().slice(0, 300),
      once: Boolean(slice.once),
    }))
    .slice(0, 20);
  return {
    title: (wheel.title.trim() || DEFAULT_TITLE).slice(0, 48),
    goddess: DEFAULT_GODDESS,
    dedication: (wheel.dedication.trim() || DEFAULT_DEDICATION).slice(0, 180),
    signoff: (wheel.signoff.trim() || DEFAULT_SIGNOFF).slice(0, 80),
    wishlistUrl: wheel.wishlistUrl.startsWith("https://") ? wheel.wishlistUrl : WISHLIST,
    spinLimit: Boolean(wheel.spinLimit),
    spins: Math.max(1, Math.min(999, Math.round(wheel.spins || 5))),
    consume: Boolean(wheel.consume),
    background: wheel.background === "low" || wheel.background === "medium" || wheel.background === "high" ? wheel.background : "",
    backgroundUrl: httpsMedia(wheel.backgroundUrl),
    slices: slices.length >= 2 ? slices : cloneWheel(LOW_STAKES_WHEEL).slices,
  };
}

export function wheelError(wheel: Wheel): string {
  if (wheel.slices.length < 2) return "Add at least two items.";
  if (wheel.slices.some((slice) => !slice.text.trim())) return "Every item needs a name.";
  return "";
}

export function encodeWheel(wheel: Wheel): string {
  const clean = normalize(wheel);
  const payload = {
    t: clean.title,
    g: clean.goddess,
    d: clean.dedication,
    o: clean.signoff,
    u: clean.wishlistUrl,
    n: clean.spinLimit ? clean.spins : 0,
    c: clean.consume ? 1 : 0,
    b: clean.background,
    l: clean.backgroundUrl,
    s: clean.slices.map((slice) => [
      slice.label,
      tributeAmount(slice) ?? 0,
      slice.weight,
      slice.flavor,
      slice.url,
      slice.text,
      slice.once ? 1 : 0,
    ]),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function decodeWheel(token: string): Wheel | null {
  try {
    if (!token || token.length < 8 || token.length > 12000) return null;
    let b64 = token.replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const row = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
    if (!Array.isArray(row.s) || row.s.length < 2) return null;
    const slices: Slice[] = [];
    for (const item of row.s) {
      if (!Array.isArray(item)) return null;
      const text = String(item[5] ?? item[0] ?? "").trim().slice(0, 32);
      if (!text) return null;
      slices.push({
        id: `s${slices.length}`,
        label: String(item[0] ?? text).trim().slice(0, 32),
        amount: 0,
        text,
        weight: Math.max(1, Math.min(999, Math.round(Number(item[2]) || 1))),
        flavor: String(item[3] ?? "").slice(0, 140),
        url: String(item[4] ?? "").startsWith("https://") ? String(item[4]) : "",
        once: item[6] === 1 || item[6] === true,
      });
    }
    const starting = Math.round(Number(row.n));
    const spinLimit = Number.isFinite(starting) && starting >= 1;
    return normalize({
      title: String(row.t ?? DEFAULT_TITLE),
      goddess: DEFAULT_GODDESS,
      dedication: String(row.d ?? DEFAULT_DEDICATION),
      signoff: String(row.o ?? DEFAULT_SIGNOFF),
      wishlistUrl: String(row.u ?? WISHLIST),
      slices,
      spinLimit,
      spins: spinLimit ? starting : 5,
      consume: row.c === 1 || row.c === true,
      background: row.b === "low" || row.b === "medium" || row.b === "high" ? row.b : "",
      backgroundUrl: httpsMedia(String(row.l ?? "")),
    });
  } catch {
    return null;
  }
}

export function signature(wheel: Wheel): string {
  return [
    wheel.title,
    wheel.spinLimit ? String(wheel.spins) : "0",
    wheel.consume ? "1" : "0",
    wheel.background,
    wheel.backgroundUrl,
    ...wheel.slices.map((slice) => `${sliceFace(slice)}:${slice.weight}:${slice.once ? 1 : 0}`),
  ].join("|");
}

export function readToken(): string | null {
  if (typeof window === "undefined") return null;
  const token = new URLSearchParams(window.location.hash.replace(/^#/, "")).get("w");
  return token && token.length >= 8 ? token : null;
}

export function writeHash(wheel: Wheel) {
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = `w=${encodeWheel(wheel)}`;
  window.history.replaceState(null, "", `${url.pathname}${url.hash}`);
}

export function clearHash() {
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
}

export function devoteeLink(wheel: Wheel): string {
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = `w=${encodeWheel(wheel)}`;
  return url.toString();
}

const LIB_KEY = "myra-wheels-v1";

export function loadLibrary(): SavedWheel[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LIB_KEY) || "[]") as SavedWheel[];
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function saveToLibrary(wheel: Wheel): SavedWheel {
  const saved: SavedWheel = {
    id: uid(),
    name: wheel.title.trim().slice(0, 48) || "Untitled wheel",
    at: Date.now(),
    token: encodeWheel(wheel),
  };
  const next = [saved, ...loadLibrary()].slice(0, 24);
  localStorage.setItem(LIB_KEY, JSON.stringify(next));
  return saved;
}

export function deleteSaved(id: string) {
  localStorage.setItem(LIB_KEY, JSON.stringify(loadLibrary().filter((item) => item.id !== id)));
}

function pullsKey(wheel: Wheel): string {
  let hash = 0;
  const sig = signature(wheel);
  for (let i = 0; i < sig.length; i++) hash = (hash * 31 + sig.charCodeAt(i)) >>> 0;
  return `myra-pulls-${hash.toString(16)}`;
}

export function loadPulls(wheel: Wheel): { hits: PullHit[]; gone: string[]; left?: number } {
  try {
    const raw = JSON.parse(localStorage.getItem(pullsKey(wheel)) || "{}") as {
      hits?: PullHit[];
      gone?: string[];
      left?: number;
    };
    return {
      hits: Array.isArray(raw.hits) ? raw.hits : [],
      gone: Array.isArray(raw.gone) ? raw.gone : [],
      left: typeof raw.left === "number" ? raw.left : undefined,
    };
  } catch {
    return { hits: [], gone: [] };
  }
}

export function savePulls(wheel: Wheel, data: { hits: PullHit[]; gone: string[]; left?: number }) {
  localStorage.setItem(pullsKey(wheel), JSON.stringify(data));
}

export function clearPulls(wheel: Wheel) {
  localStorage.removeItem(pullsKey(wheel));
}

export function oddsOf(wheel: Wheel): { slice: Slice; pct: number }[] {
  const total = wheel.slices.reduce((sum, slice) => sum + Math.max(1, slice.weight), 0) || 1;
  return wheel.slices.map((slice) => ({ slice, pct: (Math.max(1, slice.weight) / total) * 100 }));
}

export function formatPct(pct: number): string {
  return pct < 10 ? `${pct.toFixed(1)}%` : `${Math.round(pct)}%`;
}
