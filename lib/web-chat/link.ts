/** The end of a chat address: the first part of the chat's id. The words before it are only for people to read. */
const CODE = /^(?:[a-z0-9-]*-)?([0-9a-f]{8})$/;

/** "Glow Studio" becomes /chat/glow-studio-2852561e. */
export function chatPath(id: string, business: string) {
  const name = business.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 30).replace(/^-+|-+$/g, "");
  return `/chat/${name ? `${name}-` : ""}${id.slice(0, 8)}`;
}

/** Every id that starts with this code, or null when it is not a short address. */
export function chatRange(address: string) {
  const code = address.toLowerCase().match(CODE)?.[1];
  return code ? { from: `${code}-0000-0000-0000-000000000000`, to: `${code}-ffff-ffff-ffff-ffffffffffff` } : null;
}
