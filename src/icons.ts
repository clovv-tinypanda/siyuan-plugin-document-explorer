// Original line icons with consistent 24-unit view boxes.
const drawings = {
  more:"M4 12h1m6 0h1m6 0h1",
  select:"M4 4h16v16H4zM7 12l3 3 7-7",
  copy:"M8 8h12v13H8zM16 5V3H4v13h1",
  edit:"M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4",
  trash:"M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  link:"M9 15l6-6M10 7l2-2a5 5 0 0 1 7 7l-2 2M14 17l-2 2a5 5 0 0 1-7-7l2-2",
  large: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  small:
    "M3 4h3v3H3zM10 4h3v3h-3zM17 4h3v3h-3zM3 11h3v3H3zM10 11h3v3h-3zM17 11h3v3h-3zM3 18h3v3H3zM10 18h3v3h-3zM17 18h3v3h-3z",
  list: "M3 5h2m3 0h13M3 12h2m3 0h13M3 19h2m3 0h13",
  table: "M2 4h20v16H2zM2 9h20M2 14h20M10 9v11",
  panel: "M3 5h18v14H3zM14 5v14",
  recent: "M3 4v6h6M3 10a9 9 0 1 1 1 7M12 7v5l4 2",
  back: "M20 12H4m7-7-7 7 7 7",
  forward: "M4 12h16m-7-7 7 7-7 7",
  up: "M12 21V3m-8 8 8-8 8 8",
  refresh: "M20 10a8.2 8.2 0 1 0 0 5M20 4v6h-6",
  plus: "M12 3v18M3 12h18",
  home: "M3 10.5 11 3.6q1-1 2 0l8 6.9V19q0 2-2 2h-5v-7h-4v7H5q-2 0-2-2Z",
  next: "m9 5 7 7-7 7",
  down: "m5 9 7 7 7-7",
  clear: "M6 6l12 12M18 6 6 18",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6",
  star: "M12 2 15 8.4l7 .95-5.1 4.9 1.3 7L12 18l-6.2 3.25 1.3-7L2 9.35l7-.95Z",
  settings:
    "M10 2h4l.7 2.6 2 .9 2.4-1.1 2 3.5-1.9 1.9.1 2.2-.1 2.2 1.9 1.9-2 3.5-2.4-1.1-2 .9L14 22h-4l-.7-2.6-2-.9-2.4 1.1-2-3.5 1.9-1.9-.1-2.2.1-2.2-1.9-1.9 2-3.5 2.4 1.1 2-.9ZM16 12a4 4 0 1 0-8 0 4 4 0 1 0 8 0",
  open: "M14 4h6v6M20 4l-9 9M10 5H6a2 2 0 0 0-2 2v11q0 2 2 2h11q2 0 2-2v-4",
};
export function glyph(name: keyof typeof drawings) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("de-glyph");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", drawings[name]);
  svg.append(path);
  return svg;
}
