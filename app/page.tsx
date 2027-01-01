"use client";

import { useEffect, useState } from "react";
import { Room } from "./room";
import { PwaButton } from "./pwa";
import { createId } from "../lib/id";

const roomPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function roomFromInput(input: string) {
  let value = input.trim();
  try { value = new URL(value).searchParams.get("room") ?? ""; } catch { /* A plain ID is also accepted. */ }
  return roomPattern.test(value) ? value.toLowerCase() : null;
}

export default function Home() {
  const [room, setRoom] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const readLocation = () => {
      const value = new URL(window.location.href).searchParams.get("room");
      setRoom(value ? roomFromInput(value) : null);
      if (value && !roomFromInput(value)) setError("That room link is invalid.");
    };
    readLocation();
    window.addEventListener("popstate", readLocation);
    return () => window.removeEventListener("popstate", readLocation);
  }, []);

  function navigate(id: string | null) {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("room", id); else url.searchParams.delete("room");
    window.history.pushState(null, "", url);
    setError("");
    setRoom(id);
  }
  function create() {
    const id = createId();
    sessionStorage.setItem(`watch-host:${id}`, "yes");
    navigate(id);
  }
  return <main className="shell">
    <header className="header"><span className="mark" aria-hidden="true">▶</span><span>Watch Together</span><PwaButton /></header>
    {room ? <Room key={room} id={room} onLeave={() => navigate(null)} /> :
      <section className="home">
        <h1>Watch together</h1>
        <p className="muted">Create a room or join one with a shared link.</p>
        <button className="primary" onClick={create}>Create room</button>
        <form className="join" onSubmit={(e) => {
          e.preventDefault();
          const id = roomFromInput(input);
          if (!id) { setError("Enter a valid room link or ID."); return; }
          navigate(id);
        }}>
          <label htmlFor="room-link">Join a room</label>
          <div className="row"><input id="room-link" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Room link or ID" required />
            <button type="submit">Join</button></div>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
      </section>}
  </main>;
}
