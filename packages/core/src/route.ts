import type { View } from "./types";

export function toHash(view: View): string {
  switch (view.name) {
    case "class": return "#/class/" + encodeURIComponent(view.className) + (view.watchId ? "/" + encodeURIComponent(view.watchId) : "")
      + (view.app ? "?app=" + encodeURIComponent(view.app) : "");
    case "all": return "#/all";
    case "requests": return "#/requests";
    case "connect": return "#/connect";
    case "settings": return "#/settings";
    default: return "#/";
  }
}

/** A part of an address as text. One cut in the middle of a %-sign, as in a broken link, is taken as it is. */
function plain(part: string): string {
  try { return decodeURIComponent(part); } catch { return part; }
}

export function fromHash(hash: string): View {
  const [path, query = ""] = hash.replace(/^#\/?/, "").split("?");
  const parts = path.split("/").map(plain);
  if (parts[0] === "class" && parts[1]) {
    const app = /(?:^|&)app=([^&]+)/.exec(query);
    return { name: "class", className: parts[1], watchId: parts[2] || null, ...(app ? { app: plain(app[1]) } : {}) };
  }
  if (parts[0] === "all") return { name: "all" };
  if (parts[0] === "requests") return { name: "requests" };
  if (parts[0] === "connect") return { name: "connect" };
  if (parts[0] === "settings") return { name: "settings" };
  return { name: "home" };
}
