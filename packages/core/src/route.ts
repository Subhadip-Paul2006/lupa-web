import type { View } from "./types";

export function toHash(view: View): string {
  switch (view.name) {
    case "class": return "#/class/" + encodeURIComponent(view.className) + (view.watchId ? "/" + encodeURIComponent(view.watchId) : "");
    case "all": return "#/all";
    case "requests": return "#/requests";
    case "connect": return "#/connect";
    case "settings": return "#/settings";
    default: return "#/";
  }
}

export function fromHash(hash: string): View {
  const parts = hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  if (parts[0] === "class" && parts[1]) return { name: "class", className: parts[1], watchId: parts[2] || null };
  if (parts[0] === "all") return { name: "all" };
  if (parts[0] === "requests") return { name: "requests" };
  if (parts[0] === "connect") return { name: "connect" };
  if (parts[0] === "settings") return { name: "settings" };
  return { name: "home" };
}
