"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { VideoSource } from "../lib/video";

type YTPlayer = {
  playVideo(): void; pauseVideo(): void; seekTo(time: number, allow: boolean): void;
  getCurrentTime(): number; getDuration(): number; getPlayerState(): number; destroy(): void;
  setVolume(volume: number): void; mute(): void; unMute(): void;
};
type YTNamespace = {
  Player: new (element: HTMLElement, options: {
    videoId: string; playerVars: Record<string, number | string>;
    events: { onReady: () => void; onStateChange: (e: { data: number }) => void; onError: () => void; onAutoplayBlocked: () => void };
  }) => YTPlayer;
};
declare global {
  interface Window { YT?: YTNamespace; onYouTubeIframeAPIReady?: () => void }
}
let youtubePromise: Promise<YTNamespace> | undefined;
function loadYouTube() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!youtubePromise) {
    youtubePromise = new Promise<YTNamespace>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        youtubePromise = undefined;
        document.getElementById("youtube-api")?.remove();
        reject(new Error("YouTube could not load."));
      }, 15000);
      window.onYouTubeIframeAPIReady = () => {
        clearTimeout(timeout);
        if (window.YT) resolve(window.YT);
      };
      const script = document.createElement("script");
      script.id = "youtube-api";
      script.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(script);
    });
  }
  return youtubePromise;
}

export type PlayerHandle = {
  read(): { time: number; duration: number; playing: boolean };
  apply(time: number, playing: boolean): void;
  setVolume(volume: number, muted: boolean): void;
};

export const Player = forwardRef<PlayerHandle, {
  source: VideoSource; onReady: () => void; onEnd: () => void;
  onError: (message: string) => void; onBlocked: () => void;
}>(function Player({ source, onReady, onEnd, onError, onBlocked }, ref) {
  const video = useRef<HTMLVideoElement>(null);
  const mount = useRef<HTMLDivElement>(null);
  const yt = useRef<YTPlayer | null>(null);
  const callbacks = useRef({ onReady, onEnd, onError, onBlocked });
  callbacks.current = { onReady, onEnd, onError, onBlocked };
  useImperativeHandle(ref, () => ({
    read() {
      const v = video.current;
      const p = yt.current;
      if (v) return { time: v.currentTime || 0, duration: Number.isFinite(v.duration) ? v.duration : 0, playing: !v.paused && !v.ended };
      if (p) return { time: p.getCurrentTime() || 0, duration: p.getDuration() || 0, playing: p.getPlayerState() === 1 };
      return { time: 0, duration: 0, playing: false };
    },
    apply(time, playing) {
      const v = video.current;
      if (v) {
        if (Math.abs(v.currentTime - time) > 0.3) v.currentTime = time;
        if (playing) void v.play().catch((error: DOMException) => {
          if (error.name === "NotAllowedError") callbacks.current.onBlocked();
        });
        else v.pause();
      } else if (yt.current) {
        const p = yt.current;
        if (Math.abs(p.getCurrentTime() - time) > 0.3) p.seekTo(time, true);
        if (playing) p.playVideo(); else p.pauseVideo();
      }
    },
    setVolume(volume, muted) {
      const v = video.current;
      if (v) {
        v.volume = Math.max(0, Math.min(1, volume));
        v.muted = muted;
      } else if (yt.current) {
        yt.current.setVolume(Math.round(Math.max(0, Math.min(1, volume)) * 100));
        if (muted) yt.current.mute(); else yt.current.unMute();
      }
    },
  }), []);

  useEffect(() => {
    if (source.kind !== "youtube") return;
    let cancelled = false;
    const container = mount.current;
    // YouTube replaces its target element, so create a fresh one for each mount.
    const target = document.createElement("div");
    container?.appendChild(target);
    void loadYouTube().then((api) => {
      if (cancelled) return;
      yt.current = new api.Player(target, {
        videoId: source.url,
        playerVars: { controls: 0, disablekb: 1, playsinline: 1, rel: 0, origin: window.location.origin },
        events: {
          onReady: () => { if (!cancelled) callbacks.current.onReady(); },
          onStateChange: (e) => { if (!cancelled && e.data === 0) callbacks.current.onEnd(); },
          onError: () => { if (!cancelled) callbacks.current.onError("This YouTube video cannot be played here."); },
          onAutoplayBlocked: () => { if (!cancelled) callbacks.current.onBlocked(); },
        },
      });
    }).catch(() => { if (!cancelled) callbacks.current.onError("YouTube could not load. Check your connection."); });
    return () => {
      cancelled = true;
      yt.current?.destroy();
      yt.current = null;
      container?.replaceChildren();
    };
  }, [source.kind, source.url]);

  return source.kind === "youtube"
    ? <div className="youtube" ref={mount} />
    : <video ref={video} src={source.url} playsInline preload="metadata"
        onLoadedMetadata={() => callbacks.current.onReady()}
        onEnded={() => callbacks.current.onEnd()}
        onError={() => callbacks.current.onError(/\.mkv(?:[?#]|$)/i.test(source.url)
          ? "This MKV could not be played. Your browser may not support its codecs. Try an MP4 version or check the link."
          : "This video could not be loaded. Check the link and format.")} />;
});
