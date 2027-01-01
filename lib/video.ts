export type VideoSource = { kind: "youtube" | "file"; url: string };
export type Playback = { source: VideoSource | null; playing: boolean; time: number; at: number; revision: number };

export function parseVideo(input: string): VideoSource | null {
  try {
    const url = new URL(input.trim());
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    let id: string | null = null;
    if (host === "youtu.be") id = url.pathname.split("/")[1];
    if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(host)) {
      id = url.pathname === "/watch" ? url.searchParams.get("v") : url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1] ?? null;
    }
    if (id && /^[\w-]{11}$/.test(id)) return { kind: "youtube", url: id };
    if (/\.(mp4|webm|mkv)$/i.test(url.pathname)) return { kind: "file", url: url.href };
    return null;
  } catch { return null; }
}

export function validSource(value: unknown): value is VideoSource {
  if (!value || typeof value !== "object") return false;
  const s = value as VideoSource;
  if (typeof s.url !== "string") return false;
  if (s.kind === "youtube") return /^[\w-]{11}$/.test(s.url);
  const parsed = parseVideo(s.url);
  return s.kind === "file" && parsed?.kind === "file";
}

export function validPlayback(value: unknown): value is Playback {
  if (!value || typeof value !== "object") return false;
  const p = value as Playback;
  return (p.source === null || validSource(p.source)) && typeof p.playing === "boolean" &&
    Number.isFinite(p.time) && p.time >= 0 && Number.isFinite(p.at) && Number.isSafeInteger(p.revision) && p.revision >= 0;
}

export function position(state: Playback) {
  // Wall clocks can differ. Bound extrapolation if a device clock is ahead.
  return state.time + (state.playing ? Math.max(0, Math.min(10, (Date.now() - state.at) / 1000)) : 0);
}
