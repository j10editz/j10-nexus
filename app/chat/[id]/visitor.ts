/** A long random secret that lives only in this browser. It is what lets a visitor see their own chat again. */
export function visitorSecret(id: string) {
  const make = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  try {
    const key = `j10-chat-${id}`;
    const saved = localStorage.getItem(key);
    if (saved && /^[a-f0-9]{64}$/.test(saved)) return saved;
    const made = make();
    localStorage.setItem(key, made);
    return made;
  } catch {
    // Some browsers block storage inside another site. The chat then lasts until the page is closed.
    return make();
  }
}
