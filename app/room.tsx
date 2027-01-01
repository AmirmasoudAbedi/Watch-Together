"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient, type PubSubClient, type RealtimeChannel } from "@ably/pubsub-device";
import { parseVideo, position, validPlayback, type Playback } from "../lib/video";
import { createId } from "../lib/id";
import { Player, type PlayerHandle } from "./player";
import { CheckIcon, Maximize2Icon, MaximizeIcon, MinimizeIcon, PauseIcon, PlayIcon, RotateCcwIcon, RotateCwIcon, SendIcon, SkipForwardIcon, VolumeIcon, VolumeLowIcon, VolumeXIcon, XIcon } from "./icons";

type Person = { id: string; host: boolean; name: string };
type PlaylistItem = { id: string; url: string; by: string };
type Message = { sender: string; state?: Playback; target?: string; emoji?: string; reactionId?: string;
  text?: string; chatId?: string; name?: string; item?: PlaylistItem;
  queue?: PlaylistItem[]; pending?: PlaylistItem[]; cohosts?: string[] };
type Reaction = { id: string; emoji: string; left: number };
type ChatMessage = { id: string; sender: string; name: string; text: string; at: number; system?: boolean };
const REACTIONS = ["❤️", "😂", "🔥", "👏", "😮"];
const AVATAR_COLORS = ["#e9a13b", "#d97757", "#a3b18a", "#7fb3b0", "#c39bd3", "#e5989b"];
function cleanName(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, 24) : "";
}
function cleanItem(value: unknown): PlaylistItem | null {
  if (!value || typeof value !== "object") return null;
  const item = value as PlaylistItem;
  if (typeof item.id !== "string" || !item.id || typeof item.url !== "string" ||
    item.url.length > 2000 || !parseVideo(item.url)) return null;
  return { id: item.id.slice(0, 64), url: item.url, by: cleanName(item.by) };
}
function cleanItems(value: unknown): PlaylistItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => { const clean = cleanItem(item); return clean ? [clean] : []; }).slice(0, 50);
}
function youtubeId(item: PlaylistItem): string | null {
  const source = parseVideo(item.url);
  return source?.kind === "youtube" ? source.url : null;
}
function itemLabel(item: PlaylistItem, titles: Record<string, string>): string {
  const source = parseVideo(item.url);
  if (!source) return item.url;
  if (source.kind === "youtube") return titles[source.url] ?? `YouTube · ${source.url}`;
  try { return decodeURIComponent(new URL(source.url).pathname.split("/").pop() || source.url); }
  catch { return source.url; }
}
function avatarColor(seed: string): string {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}
const empty = (): Playback => ({ source: null, playing: false, time: 0, at: Date.now(), revision: 0 });
const ablyKey = process.env.NEXT_PUBLIC_ABLY_KEY;
const sourceKey = (state: Playback) => state.source ? `${state.source.kind}:${state.source.url}` : "";
function formatTime(seconds: number) {
  const n = Math.max(0, Math.floor(seconds || 0));
  const hours = Math.floor(n / 3600);
  const minutes = Math.floor((n % 3600) / 60);
  const secs = String(n % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${secs}`
    : `${minutes}:${secs}`;
}

export function Room({ id, onLeave }: { id: string; onLeave: () => void }) {
  const [host, setHost] = useState(false);
  const [status, setStatus] = useState("Connecting");
  const [connected, setConnected] = useState(false);
  const [people, setPeople] = useState<Person[]>([]);
  const [playback, setPlayback] = useState<Playback>(empty);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [mediaError, setMediaError] = useState("");
  const [blocked, setBlocked] = useState(false);
  const [ready, setReady] = useState(false);
  const [duration, setDuration] = useState(0);
  const [clock, setClock] = useState(0);
  const [copied, setCopied] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [scrub, setScrub] = useState<number | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [queue, setQueue] = useState<PlaylistItem[]>([]);
  const [pending, setPending] = useState<PlaylistItem[]>([]);
  const [suggestUrl, setSuggestUrl] = useState("");
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [cohosts, setCohosts] = useState<string[]>([]);
  const [selfId, setSelfId] = useState("");
  const [typing, setTyping] = useState<Record<string, { name: string; until: number }>>({});
  const [glow, setGlow] = useState("rgba(233, 161, 59, 0.28)");
  const state = useRef(playback);
  const player = useRef<PlayerHandle>(null);
  const stage = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const chatList = useRef<HTMLDivElement>(null);
  const channel = useRef<RealtimeChannel | null>(null);
  const isReady = useRef(false);
  const hostRef = useRef(false);
  const self = useRef("");
  const hostId = useRef("");
  const online = useRef(false);
  const nameRef = useRef("");
  const seenReactions = useRef(new Set<string>());
  const seenChat = useRef(new Set<string>());
  const knownPeople = useRef<Map<string, Person> | null>(null);
  const queueRef = useRef<PlaylistItem[]>([]);
  const pendingRef = useRef<PlaylistItem[]>([]);
  const titleAttempts = useRef(new Set<string>());
  const cohostsRef = useRef<string[]>([]);
  const controllerRef = useRef(false);
  const lastTyping = useRef(0);

  const send = useCallback((event: string, payload: Message) => {
    if (!online.current || !channel.current) return;
    void channel.current.publish(event, payload).catch(() => {
      if (online.current) setStatus("Sync connection interrupted");
    });
  }, []);

  const addReaction = useCallback((reactionId: string, emoji: string) => {
    if (!REACTIONS.includes(emoji) || seenReactions.current.has(reactionId)) return;
    seenReactions.current.add(reactionId);
    const reaction = { id: reactionId, emoji, left: 8 + Math.random() * 80 };
    setReactions((current) => [...current.slice(-29), reaction]);
    window.setTimeout(() => {
      setReactions((current) => current.filter((r) => r.id !== reactionId));
      seenReactions.current.delete(reactionId);
    }, 2600);
  }, []);

  const addChat = useCallback((message: ChatMessage) => {
    if (seenChat.current.has(message.id)) return;
    seenChat.current.add(message.id);
    setChat((current) => [...current.slice(-99), message]);
  }, []);

  const applyPlaylist = useCallback((nextQueue: PlaylistItem[], nextPending: PlaylistItem[]) => {
    queueRef.current = nextQueue; pendingRef.current = nextPending;
    setQueue(nextQueue); setPending(nextPending);
  }, []);
  const broadcastPlaylist = useCallback(() => {
    send("playlist", { sender: self.current, queue: queueRef.current, pending: pendingRef.current });
  }, [send]);

  const applyCohosts = useCallback((list: string[]) => {
    cohostsRef.current = list;
    controllerRef.current = hostRef.current || list.includes(self.current);
    setCohosts(list);
  }, []);
  const broadcastCohosts = useCallback(() => {
    send("cohosts", { sender: self.current, cohosts: cohostsRef.current });
  }, [send]);

  const store = useCallback((next: Playback) => {
    const changed = sourceKey(state.current) !== sourceKey(next);
    state.current = next;
    if (changed) {
      isReady.current = false;
      setReady(false); setDuration(0); setMediaError(""); setBlocked(false); setScrub(null);
    }
    setPlayback(next);
    setClock(position(next));
  }, []);

  const publish = useCallback(() => {
    const current = state.current;
    const time = isReady.current && player.current ? player.current.read().time : position(current);
    const snapshot = { ...current, time, at: Date.now() };
    state.current = snapshot;
    send("state", { sender: self.current, state: snapshot });
  }, [send]);

  useEffect(() => {
    if (!ablyKey) { setStatus("Add an Ably key to connect."); return; }
    nameRef.current = cleanName(localStorage.getItem("watch-name"));
    setNameInput(nameRef.current);
    const creator = sessionStorage.getItem(`watch-host:${id}`) === "yes";
    hostRef.current = creator;
    controllerRef.current = creator;
    setHost(creator);
    self.current = createId();
    setSelfId(self.current);
    let active = true;
    let initialized = false;
    let presenceVersion = 0;
    let client: PubSubClient;
    try {
      client = createClient({ key: ablyKey, clientId: self.current });
    } catch {
      setStatus("Invalid Ably configuration");
      return;
    }
    if (!creator) store(empty());
    const roomChannel = client.channels.get(`watch:${id}`);
    channel.current = roomChannel;
    const refreshPresence = async () => {
      const version = ++presenceVersion;
      try {
        const members = await roomChannel.presence.get();
        if (!active || version !== presenceVersion) return;
        const valid: Person[] = members.flatMap((member) =>
          member.clientId && typeof member.data?.host === "boolean"
            ? [{ id: member.clientId, host: member.data.host, name: cleanName(member.data.name) }] : []);
        valid.sort((a, b) => Number(b.host) - Number(a.host) || a.name.localeCompare(b.name));
        if (knownPeople.current) {
          for (const person of valid) {
            if (!knownPeople.current.has(person.id) && person.id !== self.current) {
              addChat({ id: createId(), sender: person.id, name: person.name, at: Date.now(), system: true,
                text: `${person.name || (person.host ? "Host" : "Guest")} joined` });
            }
          }
          for (const person of knownPeople.current.values()) {
            if (!valid.some((p) => p.id === person.id) && person.id !== self.current) {
              addChat({ id: createId(), sender: person.id, name: person.name, at: Date.now(), system: true,
                text: `${person.name || (person.host ? "Host" : "Guest")} left` });
            }
          }
        }
        knownPeople.current = new Map(valid.map((person) => [person.id, person]));
        setPeople(valid);
        if (creator && cohostsRef.current.some((id) => !valid.some((person) => person.id === id))) {
          applyCohosts(cohostsRef.current.filter((id) => valid.some((person) => person.id === id)));
          broadcastCohosts();
        }
        const nextHost = valid.find((p) => p.host)?.id ?? "";
        if (!creator && hostId.current && hostId.current !== nextHost) {
          store(empty());
        }
        hostId.current = nextHost;
        if (!creator && hostId.current) send("request", { sender: self.current });
      } catch {
        if (active) setStatus("Could not update participants");
      }
    };
    const resume = () => {
      if (!active || !initialized || client.connection.state !== "connected") return;
      online.current = true; setConnected(true); setStatus("Connected");
      if (creator) publish(); else send("request", { sender: self.current });
      void refreshPresence();
    };
    client.connection.on("connected", resume);
    client.connection.on(["disconnected", "suspended", "failed", "closed"], () => {
      if (!active) return;
      online.current = false; setConnected(false); setStatus("Connection lost");
    });
    roomChannel.on("failed", () => {
      if (active) { online.current = false; setConnected(false); setStatus("Room connection failed"); }
    });
    void (async () => {
      try {
        await roomChannel.subscribe("request", (message) => {
          const payload = message.data as Message | undefined;
          if (active && controllerRef.current && payload && message.clientId === payload.sender) {
            const current = state.current;
            const time = isReady.current && player.current ? player.current.read().time : position(current);
            send("state", { sender: self.current, target: payload.sender, state: { ...current, time, at: Date.now() } });
            broadcastPlaylist();
            if (creator) broadcastCohosts();
          }
        });
        await roomChannel.subscribe("state", (message) => {
          const payload = message.data as Message | undefined;
          if (!active || !payload || message.clientId !== payload.sender || payload.sender === self.current ||
            (payload.sender !== hostId.current && !cohostsRef.current.includes(payload.sender)) ||
            (payload.target && payload.target !== self.current) || !validPlayback(payload.state)) return;
          const next = payload.state;
          if (next.revision < state.current.revision) return;
          const same = sourceKey(state.current) === sourceKey(next);
          store(next);
          if (same && isReady.current && player.current) {
            const actual = player.current.read();
            const target = position(next);
            if (Math.abs(actual.time - target) > 0.8 || actual.playing !== next.playing) {
              player.current.apply(target, next.playing);
            }
          }
        });
        await roomChannel.subscribe("reaction", (message) => {
          const payload = message.data as Message | undefined;
          if (active && payload && message.clientId === payload.sender &&
            typeof payload.emoji === "string" && typeof payload.reactionId === "string") {
            addReaction(payload.reactionId, payload.emoji);
          }
        });
        await roomChannel.subscribe("chat", (message) => {
          const payload = message.data as Message | undefined;
          const text = typeof payload?.text === "string" ? payload.text.trim().slice(0, 500) : "";
          if (active && payload && message.clientId === payload.sender && text &&
            typeof payload.chatId === "string") {
            addChat({ id: payload.chatId, sender: payload.sender,
              name: cleanName(payload.name), text, at: Date.now() });
            setTyping((current) => {
              const next = { ...current };
              delete next[payload.sender];
              return next;
            });
          }
        });
        await roomChannel.subscribe("typing", (message) => {
          const payload = message.data as Message | undefined;
          if (!active || !payload || message.clientId !== payload.sender || payload.sender === self.current) return;
          setTyping((current) => ({ ...current,
            [payload.sender]: { name: cleanName(payload.name), until: Date.now() + 3500 } }));
        });
        await roomChannel.subscribe("cohosts", (message) => {
          const payload = message.data as Message | undefined;
          if (!active || creator || !payload || message.clientId !== payload.sender ||
            payload.sender !== hostId.current || !Array.isArray(payload.cohosts)) return;
          applyCohosts(payload.cohosts.filter((id): id is string =>
            typeof id === "string" && id.length <= 64).slice(0, 20));
        });
        await roomChannel.subscribe("suggest", (message) => {
          const payload = message.data as Message | undefined;
          const item = cleanItem(payload?.item);
          if (!active || !controllerRef.current || !payload || message.clientId !== payload.sender || !item) return;
          if (pendingRef.current.some((p) => p.id === item.id) ||
            queueRef.current.some((q) => q.id === item.id)) return;
          applyPlaylist(queueRef.current, [...pendingRef.current.slice(-49), item]);
          broadcastPlaylist();
        });
        await roomChannel.subscribe("playlist", (message) => {
          const payload = message.data as Message | undefined;
          if (!active || !payload || message.clientId !== payload.sender || payload.sender === self.current ||
            (payload.sender !== hostId.current && !cohostsRef.current.includes(payload.sender))) return;
          applyPlaylist(cleanItems(payload.queue), cleanItems(payload.pending));
        });
        await roomChannel.presence.subscribe(() => { void refreshPresence(); });
        if (!active) return;
        await roomChannel.presence.enter({ host: creator, name: nameRef.current });
        if (!active) return;
        initialized = true;
        resume();
      } catch {
        if (active) { online.current = false; setConnected(false); setStatus("Could not connect to Ably"); }
      }
    })();
    const timer = window.setInterval(() => {
      if (!online.current) return;
      if (creator) publish();
      else send("request", { sender: self.current });
    }, 3000);
    const ticker = window.setInterval(() => {
      const current = state.current;
      setClock(isReady.current && player.current ? player.current.read().time : position(current));
      if (isReady.current && player.current) setDuration(player.current.read().duration);
    }, 500);
    return () => {
      active = false; online.current = false;
      clearInterval(timer); clearInterval(ticker);
      channel.current = null; hostId.current = "";
      client.close();
    };
  }, [id, attempt, publish, send, store, addReaction, addChat, applyPlaylist, broadcastPlaylist, applyCohosts, broadcastCohosts]);

  useEffect(() => {
    const update = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);

  useEffect(() => {
    const saved = Number(localStorage.getItem("watch-volume"));
    if (Number.isFinite(saved) && saved >= 0 && saved <= 1 && localStorage.getItem("watch-volume") !== null) {
      setVolume(saved);
    }
    setMuted(localStorage.getItem("watch-muted") === "yes");
  }, []);

  useEffect(() => {
    if (ready) player.current?.setVolume(volume, muted);
  }, [volume, muted, ready]);

  useEffect(() => {
    const list = chatList.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [chat]);

  useEffect(() => {
    const ids = [...queue, ...pending]
      .map(youtubeId)
      .filter((id): id is string => Boolean(id) && !titleAttempts.current.has(id as string));
    for (const id of ids) {
      titleAttempts.current.add(id);
      const watch = encodeURIComponent(`https://www.youtube.com/watch?v=${id}`);
      fetch(`https://noembed.com/embed?url=${watch}`)
        .then((response) => response.ok ? response.json() : Promise.reject(new Error("oembed")))
        .catch(() => fetch(`https://www.youtube.com/oembed?url=${watch}&format=json`)
          .then((response) => response.ok ? response.json() : Promise.reject(new Error("oembed"))))
        .then((data: { title?: unknown }) => {
          if (typeof data.title === "string" && data.title.trim()) {
            setTitles((current) => ({ ...current, [id]: data.title as string }));
          }
        })
        .catch(() => { /* keep the YouTube · id label */ });
    }
  }, [queue, pending]);

  useEffect(() => {
    if (Object.keys(typing).length === 0) return;
    const timer = window.setInterval(() => {
      setTyping((current) => Object.fromEntries(
        Object.entries(current).filter(([, value]) => value.until > Date.now())));
    }, 1000);
    return () => clearInterval(timer);
  }, [typing]);

  const glowKey = sourceKey(playback);
  useEffect(() => {
    const source = playback.source;
    if (!source) { setGlow("rgba(233, 161, 59, 0.28)"); return; }
    const canvas = document.createElement("canvas");
    canvas.width = 16; canvas.height = 9;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return;
    const sample = (image: CanvasImageSource) => {
      try {
        context.drawImage(image, 0, 0, 16, 9);
        const data = context.getImageData(0, 0, 16, 9).data;
        let r = 0, g = 0, b = 0, count = 0;
        for (let i = 0; i < data.length; i += 4) {
          r += data[i]; g += data[i + 1]; b += data[i + 2]; count++;
        }
        r /= count; g /= count; b /= count;
        const boost = Math.max(r, g, b) > 0 ? Math.min(2.2, 175 / Math.max(r, g, b)) : 1;
        setGlow(`rgba(${Math.round(Math.min(255, r * boost))}, ${Math.round(Math.min(255, g * boost))}, ${Math.round(Math.min(255, b * boost))}, 0.45)`);
      } catch { /* tainted canvas (no CORS): keep the warm fallback */ }
    };
    if (source.kind === "youtube") {
      const image = new Image();
      image.crossOrigin = "anonymous";
      image.onload = () => sample(image);
      image.src = `https://i.ytimg.com/vi/${source.url}/mqdefault.jpg`;
      return;
    }
    const timer = window.setInterval(() => {
      const video = screen.current?.querySelector("video");
      if (video && video.readyState >= 2 && !video.paused) sample(video);
    }, 800);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [glowKey]);

  function change(next: Partial<Playback>) {
    if (!controllerRef.current || !online.current) return;
    const current = state.current;
    const nextState: Playback = {
      ...current, time: isReady.current && player.current ? player.current.read().time : position(current),
      ...next, at: Date.now(), revision: current.revision + 1,
    };
    store(nextState);
    if (isReady.current) player.current?.apply(nextState.time, nextState.playing);
    send("state", { sender: self.current, state: nextState });
  }
  function onReady() {
    isReady.current = true; setReady(true); setMediaError("");
    const current = state.current;
    player.current?.apply(position(current), current.playing);
    setDuration(player.current?.read().duration ?? 0);
  }
  const controller = host || cohosts.includes(selfId);
  const canControl = controller && ready && connected;
  function toggle() {
    if (canControl) change({ playing: !state.current.playing });
  }
  function skip(seconds: number) {
    if (!canControl) return;
    const now = player.current ? player.current.read().time : position(state.current);
    change({ time: Math.max(0, Math.min(duration || Infinity, now + seconds)) });
  }
  function commitSeek() {
    if (scrub === null) return;
    const time = scrub;
    setScrub(null);
    change({ time });
  }
  function clickScreen() {
    if (blocked) {
      setBlocked(false);
      player.current?.apply(position(state.current), state.current.playing);
    } else toggle();
  }
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stage.current?.requestFullscreen();
    } catch {
      setError("Fullscreen is not available in this browser.");
    }
  }
  function changeVolume(next: number) {
    setVolume(next);
    localStorage.setItem("watch-volume", String(next));
    if (next > 0 && muted) {
      setMuted(false);
      localStorage.setItem("watch-muted", "no");
    }
  }
  function toggleMute() {
    const next = !muted;
    setMuted(next);
    localStorage.setItem("watch-muted", next ? "yes" : "no");
  }

  function commitName() {
    const next = cleanName(nameInput);
    setNameInput(next);
    if (next === nameRef.current) return;
    nameRef.current = next;
    localStorage.setItem("watch-name", next);
    if (online.current && channel.current) {
      void channel.current.presence.update({ host: hostRef.current, name: next }).catch(() => {});
    }
  }
  function sendChat() {
    const text = chatInput.trim().slice(0, 500);
    if (!text || !connected) return;
    const chatId = createId();
    addChat({ id: chatId, sender: self.current, name: nameRef.current, text, at: Date.now() });
    send("chat", { sender: self.current, chatId, name: nameRef.current, text });
    setChatInput("");
  }
  async function toggleVideoFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await screen.current?.requestFullscreen();
    } catch { /* fullscreen unsupported (e.g. iPhone Safari) */ }
  }
  function submitSuggestion() {
    const url = suggestUrl.trim();
    if (!parseVideo(url)) { setError("Enter a YouTube, MP4, WebM or MKV URL to suggest."); return; }
    setError("");
    const item: PlaylistItem = { id: createId(), url, by: nameRef.current };
    if (controllerRef.current) {
      applyPlaylist([...queueRef.current.slice(-49), item], pendingRef.current);
      broadcastPlaylist();
    } else {
      applyPlaylist(queueRef.current, [...pendingRef.current.slice(-49), item]);
      send("suggest", { sender: self.current, item });
    }
    setSuggestUrl("");
  }
  function acceptSuggestion(id: string) {
    const item = pendingRef.current.find((p) => p.id === id);
    if (!item || !controllerRef.current) return;
    applyPlaylist([...queueRef.current.slice(-49), item],
      pendingRef.current.filter((p) => p.id !== id));
    broadcastPlaylist();
  }
  function denySuggestion(id: string) {
    if (!controllerRef.current) return;
    applyPlaylist(queueRef.current, pendingRef.current.filter((p) => p.id !== id));
    broadcastPlaylist();
  }
  function removeFromQueue(id: string) {
    if (!controllerRef.current) return;
    applyPlaylist(queueRef.current.filter((q) => q.id !== id), pendingRef.current);
    broadcastPlaylist();
  }
  function playFromPlaylist(id: string) {
    const item = queueRef.current.find((q) => q.id === id);
    const source = item ? parseVideo(item.url) : null;
    if (!item || !source || !controllerRef.current) return;
    applyPlaylist(queueRef.current.filter((q) => q.id !== id), pendingRef.current);
    broadcastPlaylist();
    change({ source, time: 0, playing: true });
  }
  function playNext() {
    const next = queueRef.current[0];
    if (next) playFromPlaylist(next.id);
  }
  function toggleCohost(personId: string) {
    if (!host) return;
    const next = cohostsRef.current.includes(personId)
      ? cohostsRef.current.filter((id) => id !== personId)
      : [...cohostsRef.current, personId];
    applyCohosts(next);
    broadcastCohosts();
  }
  function maybeTyping(value: string) {
    if (!value.trim() || !connected) return;
    const now = Date.now();
    if (now - lastTyping.current < 2000) return;
    lastTyping.current = now;
    send("typing", { sender: self.current, name: nameRef.current });
  }
  function sendReaction(emoji: string) {
    const reactionId = createId();
    addReaction(reactionId, emoji);
    send("reaction", { sender: self.current, emoji, reactionId });
  }

  const actions = useRef({ toggle, skip, toggleFullscreen, toggleVideoFullscreen, toggleMute });
  actions.current = { toggle, skip, toggleFullscreen, toggleVideoFullscreen, toggleMute };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === " " && target?.closest("button")) return;
      const key = e.key.toLowerCase();
      if (key === " " || key === "k") { e.preventDefault(); actions.current.toggle(); }
      else if (key === "arrowleft" || key === "j") { e.preventDefault(); actions.current.skip(-10); }
      else if (key === "arrowright" || key === "l") { e.preventDefault(); actions.current.skip(10); }
      else if (key === "f" && e.shiftKey) void actions.current.toggleVideoFullscreen();
      else if (key === "f") void actions.current.toggleFullscreen();
      else if (key === "m") actions.current.toggleMute();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function copyLink() {
    if (["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)) {
      setError("This localhost link only works on this device. Open the app using your PC’s Wi-Fi address or deploy it to Netlify to share it.");
    }
    if (!navigator.clipboard) {
      window.prompt("Copy this room link", window.location.href);
      return;
    }
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true); window.setTimeout(() => setCopied(false), 2000);
    } catch { setError("Could not copy automatically. Copy the address from your browser."); }
  }
  const source = playback.source;
  const progressPercent = duration > 0
    ? Math.min(100, Math.max(0, ((scrub ?? clock) / duration) * 100)) : 0;
  const volumePercent = muted ? 0 : volume * 100;
  return <section className="room">
    <div className="roomHeading">
      <div><h1>Room</h1><p className="muted status"><span className={`dot ${connected ? "online" : ""}`} />{status} · {people.length} {people.length === 1 ? "person" : "people"}{host ? " · You’re host" : controller ? " · You’re co-host" : ""}</p></div>
      <div className="actions">
        {!connected && <button className="primary" onClick={() => setAttempt((n) => n + 1)}>Reconnect</button>}
        <button onClick={copyLink}>{copied ? "Copied" : "Copy link"}</button>
        <button onClick={onLeave}>Leave</button>
      </div>
    </div>
    <div className="peopleRow">
      <div className="people" aria-label="People in the room">
        {people.map((person) => {
          const label = person.name || (person.host ? "Host" : "Guest");
          return <span key={person.id} className={`person${person.id === self.current ? " self" : ""}`}
            title={person.id === self.current ? `${label} (you)` : label}>
            <span className="avatar" style={{ background: avatarColor(person.id) }} aria-hidden="true">
              {label.charAt(0).toUpperCase()}
            </span>
            <span className="personName">{label}</span>
            {person.host && <span className="hostBadge">host</span>}
            {!person.host && cohosts.includes(person.id) && <span className="hostBadge cohostBadge">co-host</span>}
            {host && !person.host && person.id !== selfId && (
              <button className="cohostButton" onClick={() => toggleCohost(person.id)}
                title={cohosts.includes(person.id) ? "Remove co-host" : "Make co-host"}>
                {cohosts.includes(person.id) ? "remove" : "make co-host"}
              </button>
            )}
          </span>;
        })}
        {people.length === 0 && <span className="muted">Just you so far</span>}
      </div>
      <form className="nameForm" onSubmit={(e) => { e.preventDefault(); commitName(); }}>
        <input aria-label="Your name" placeholder="Your name" maxLength={24}
          value={nameInput} onChange={(e) => setNameInput(e.target.value)} onBlur={commitName} />
      </form>
    </div>
    {connected && !host && !hostId.current && <p className="muted">Waiting for the host to connect.</p>}
    {controller && <form className="sourceForm" onSubmit={(e) => {
      e.preventDefault();
      const source = parseVideo(url);
      if (!source) { setError("Enter a YouTube, MP4, WebM or MKV URL."); return; }
      setError(""); setMediaError("");
      change({ source, time: 0, playing: false });
    }}>
      <label htmlFor="video-url">Video URL</label>
      <div className="row"><input id="video-url" type="url" placeholder="YouTube, MP4, WebM or MKV link" value={url} onChange={(e) => setUrl(e.target.value)} required />
        <button className="primary" disabled={!connected}>Load</button></div>
    </form>}
    {error && <p className="error" role="alert">{error}</p>}
    <div className="roomGrid" ref={stage}>
    <div className="stage">
      <div className="screen" ref={screen} style={{ boxShadow: `0 0 90px 12px ${glow}` }}>
        {source ? <Player key={sourceKey(playback)} ref={player} source={source} onReady={onReady}
          onEnd={() => {
            if (!controllerRef.current) return;
            if (queueRef.current.length > 0) playNext();
            else change({ playing: false, time: player.current?.read().time ?? 0 });
          }}
          onError={(message) => { setMediaError(message); setReady(false); isReady.current = false; }}
          onBlocked={() => setBlocked(true)} /> : <p>{controller ? "Load a video to start" : "Waiting for a video"}</p>}
        {source && <div className={`screenOverlay${canControl || blocked ? " clickable" : ""}`} onClick={clickScreen}>
          {!playback.playing && ready && <span className="centerPlay"><PlayIcon /></span>}
        </div>}
        <div className="reactionLayer" aria-hidden="true">
          {reactions.map((reaction) => (
            <span key={reaction.id} className="floatReaction" style={{ left: `${reaction.left}%` }}>
              {reaction.emoji}
            </span>
          ))}
        </div>
      </div>
      {blocked && <p className="enableRow"><button onClick={clickScreen}>Enable playback</button></p>}
      {source && <div className="controls">
        <button className="iconButton" disabled={!canControl} onClick={toggle}
          aria-label={playback.playing ? "Pause" : "Play"} title={playback.playing ? "Pause (Space)" : "Play (Space)"}>
          {playback.playing ? <PauseIcon /> : <PlayIcon />}
        </button>
        <button className="iconButton skipButton" disabled={!canControl} onClick={() => skip(-10)}
          aria-label="Back 10 seconds" title="Back 10 seconds (←)">
          <RotateCcwIcon /><span>10</span>
        </button>
        <button className="iconButton skipButton" disabled={!canControl} onClick={() => skip(10)}
          aria-label="Forward 10 seconds" title="Forward 10 seconds (→)">
          <RotateCwIcon /><span>10</span>
        </button>
        <span className="time">{formatTime(scrub ?? clock)}</span>
        <input className="progress" aria-label="Seek video" type="range" min={0} max={duration || 1} step={0.1}
          style={{ "--fill": `${progressPercent}%` } as React.CSSProperties}
          value={Math.min(scrub ?? clock, duration || 1)}
          disabled={!canControl || !duration}
          onChange={(e) => setScrub(Number(e.target.value))}
          onPointerUp={commitSeek} onKeyUp={commitSeek} onBlur={commitSeek} />
        <span className="time">{formatTime(duration)}</span>
        <button className="iconButton" onClick={toggleMute}
          aria-label={muted ? "Unmute" : "Mute"} title={muted ? "Unmute (M)" : "Mute (M)"}>
          {muted || volume === 0 ? <VolumeXIcon /> : volume < 0.5 ? <VolumeLowIcon /> : <VolumeIcon />}
        </button>
        <input className="volume" aria-label="Volume" type="range" min={0} max={1} step={0.05}
          style={{ "--fill": `${volumePercent}%` } as React.CSSProperties}
          value={muted ? 0 : volume} onChange={(e) => changeVolume(Number(e.target.value))} />
        <button className="iconButton" onClick={() => void toggleFullscreen()}
          aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen with controls and chat"}
          title={fullscreen ? "Exit fullscreen (F)" : "Fullscreen with controls and chat (F)"}>
          {fullscreen ? <MinimizeIcon /> : <MaximizeIcon />}
        </button>
        <button className="iconButton" onClick={() => void toggleVideoFullscreen()}
          aria-label="Video only fullscreen" title="Video only fullscreen (Shift+F)">
          <Maximize2Icon />
        </button>
      </div>}
      {source && <div className="reactionBar" aria-label="Send a reaction">
        {REACTIONS.map((emoji) => (
          <button key={emoji} className="reactionButton" disabled={!connected}
            aria-label={`React with ${emoji}`} onClick={() => sendReaction(emoji)}>
            {emoji}
          </button>
        ))}
      </div>}
      {!controller && source && <p className="muted">Playback is controlled by the host.</p>}
      <div className="playlistPanel">
        <div className="playlistHead">
          <h2>Playlist{queue.length > 0 ? ` · ${queue.length}` : ""}</h2>
          {controller && queue.length > 0 && <button className="nextButton" disabled={!connected} onClick={playNext}>
            <SkipForwardIcon /> Play next
          </button>}
        </div>
        <form className="suggestForm" onSubmit={(e) => { e.preventDefault(); submitSuggestion(); }}>
          <input aria-label="Suggest a video" type="url" placeholder="YouTube, MP4, WebM or MKV link"
            value={suggestUrl} disabled={!connected} onChange={(e) => setSuggestUrl(e.target.value)} />
          <button className="primary" disabled={!connected || !suggestUrl.trim()}>
            {controller ? "Add" : "Suggest"}
          </button>
        </form>
        {pending.length > 0 && <>
          <h3>Suggestions</h3>
          <ul className="playlistList">
            {pending.map((item) => <li key={item.id} className="playlistItem pendingItem">
              {youtubeId(item) && <img className="playlistThumb" alt="" loading="lazy"
                src={`https://i.ytimg.com/vi/${youtubeId(item)}/mqdefault.jpg`} />}
              <span className="playlistLabel" title={itemLabel(item, titles)}>{itemLabel(item, titles)}</span>
              <span className="playlistBy">{item.by || "Guest"}</span>
              {controller
                ? <span className="playlistActions">
                    <button className="iconButton acceptButton" aria-label="Accept suggestion" title="Accept"
                      onClick={() => acceptSuggestion(item.id)}><CheckIcon /></button>
                    <button className="iconButton denyButton" aria-label="Deny suggestion" title="Deny"
                      onClick={() => denySuggestion(item.id)}><XIcon /></button>
                  </span>
                : <span className="playlistWaiting">waiting for host</span>}
            </li>)}
          </ul>
        </>}
        {queue.length > 0
          ? <ol className="playlistList">
              {queue.map((item, index) => <li key={item.id} className="playlistItem">
                <span className="playlistIndex">{index + 1}</span>
                {youtubeId(item) && <img className="playlistThumb" alt="" loading="lazy"
                src={`https://i.ytimg.com/vi/${youtubeId(item)}/mqdefault.jpg`} />}
              <span className="playlistLabel" title={itemLabel(item, titles)}>{itemLabel(item, titles)}</span>
                <span className="playlistBy">{item.by || "Guest"}</span>
                {controller && <span className="playlistActions">
                  <button className="iconButton" aria-label="Play this video" title="Play now"
                    disabled={!connected} onClick={() => playFromPlaylist(item.id)}><PlayIcon /></button>
                  <button className="iconButton denyButton" aria-label="Remove from playlist" title="Remove"
                    onClick={() => removeFromQueue(item.id)}><XIcon /></button>
                </span>}
              </li>)}
            </ol>
          : <p className="muted playlistEmpty">
              {controller ? "Nothing queued yet. Add a video or accept a suggestion."
                : "Nothing queued yet. Suggest a video for the host."}
            </p>}
      </div>
    </div>
    <aside className="chatPanel" aria-label="Room chat">
      <h2>Chat</h2>
      <div className="chatList" ref={chatList}>
        {chat.length === 0 && <p className="muted chatEmpty">No messages yet. Say hi.</p>}
        {chat.map((message, index) => {
          if (message.system) return <p key={message.id} className="chatSystem">{message.text}</p>;
          const previous = chat[index - 1];
          const grouped = Boolean(previous && !previous.system &&
            previous.sender === message.sender && message.at - previous.at < 5 * 60 * 1000);
          return <div key={message.id}
            className={`chatMessage${message.sender === self.current ? " self" : ""}${grouped ? " grouped" : ""}`}>
            {grouped
              ? <span className="chatAvatarSpacer" aria-hidden="true" />
              : <span className="avatar chatAvatar" style={{ background: avatarColor(message.sender) }} aria-hidden="true">
                  {(message.name || "G").charAt(0).toUpperCase()}
                </span>}
            <div className="chatBody">
              {!grouped && <p className="chatMeta">
                <span className="chatName">{message.name || "Guest"}</span>
                <span className="chatTime">{new Date(message.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
              </p>}
              <p className="chatText">{message.text}</p>
            </div>
          </div>;
        })}
      </div>
      <p className="typingLine" aria-live="polite">
        {Object.values(typing).length > 0 &&
          `${Object.values(typing).map((t) => t.name || "Guest").join(", ")} ${Object.values(typing).length === 1 ? "is" : "are"} typing…`}
      </p>
      <form className="chatForm" onSubmit={(e) => { e.preventDefault(); sendChat(); }}>
        <input aria-label="Chat message" placeholder={connected ? "Message…" : "Connecting…"}
          maxLength={500} value={chatInput} disabled={!connected}
          onChange={(e) => { setChatInput(e.target.value); maybeTyping(e.target.value); }} />
        <button className="primary iconButton" disabled={!connected || !chatInput.trim()}
          aria-label="Send message" title="Send">
          <SendIcon />
        </button>
      </form>
    </aside>
    </div>
    {mediaError && <p className="error" role="alert">{mediaError}</p>}
  </section>;
}
