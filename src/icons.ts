import type * as React from "react";

export type IconName =
  | "mic"
  | "headphones"
  | "speech"
  | "pin"
  | "close"
  | "settings"
  | "camera"
  | "stream"
  | "server";

export function createIcon(react: typeof React) {
  const h = react.createElement;
  const paths: Record<IconName, React.ReactNode> = {
    mic: h(
      "g",
      null,
      h("rect", {
        x: 9,
        y: 2,
        width: 6,
        height: 13,
        rx: 3,
        fill: "currentColor",
        stroke: "none",
      }),
      h("path", { d: "M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8" }),
    ),
    headphones: h(
      "g",
      null,
      h("path", { d: "M3 14v-3a9 9 0 0 1 18 0v3" }),
      h("rect", {
        x: 2,
        y: 12,
        width: 5,
        height: 9,
        rx: 2,
        fill: "currentColor",
        stroke: "none",
      }),
      h("rect", {
        x: 17,
        y: 12,
        width: 5,
        height: 9,
        rx: 2,
        fill: "currentColor",
        stroke: "none",
      }),
    ),
    speech: h("path", {
      d: "M21.5 10.5c0 5-4.3 8.5-9.5 8.5-1.1 0-2.2-.2-3.2-.5L3 22l1.5-6.2C3.2 14.3 2.5 12.5 2.5 10.5 2.5 5.8 6.8 2 12 2s9.5 3.8 9.5 8.5Z",
      fill: "currentColor",
      stroke: "none",
    }),
    pin: h(
      "g",
      null,
      h("path", {
        d: "m14 3 7 7-3 1-3 5-3-1-6 6 3-9-1-3 5-3Z",
        fill: "currentColor",
        stroke: "none",
      }),
    ),
    close: h("path", { d: "m5 5 14 14M19 5 5 19" }),
    settings: h(
      "g",
      null,
      h("path", {
        d: "m10 2-.7 3-2 .9-2.8-.9-2 3.5 2.2 2.1v2.8l-2.2 2.1 2 3.5 2.8-.9 2 .9.7 3h4l.7-3 2-.9 2.8.9 2-3.5-2.2-2.1v-2.8l2.2-2.1-2-3.5-2.8.9-2-.9L14 2Z",
      }),
      h("circle", { cx: 12, cy: 12, r: 3.3 }),
    ),
    camera: h(
      "g",
      { fill: "currentColor", stroke: "none" },
      h("rect", { x: 2, y: 5, width: 14, height: 14, rx: 2 }),
      h("path", { d: "m17 9 6-4v14l-6-4Z" }),
    ),
    stream: h(
      "g",
      null,
      h("rect", { x: 2, y: 3, width: 20, height: 15, rx: 2 }),
      h("path", { d: "M8 22h8M12 18v4" }),
      h("path", {
        d: "m10 7 6 3.5-6 3.5Z",
        fill: "currentColor",
        stroke: "none",
      }),
    ),
    server: h(
      "g",
      null,
      ...[4, 14].flatMap((x) =>
        [4, 14].map((y) =>
          h("rect", {
            key: `${x}-${y}`,
            x,
            y,
            width: 6,
            height: 6,
            rx: 1.5,
            fill: "currentColor",
            stroke: "none",
          }),
        ),
      ),
    ),
  };
  return function Icon({
    name,
    slashed = false,
  }: {
    name: IconName;
    slashed?: boolean;
  }) {
    return h(
      "svg",
      {
        className: "dvw-icon",
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 2,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        "aria-hidden": true,
      },
      paths[name],
      slashed ? h("path", { d: "m2 2 20 20", strokeWidth: 2.5 }) : null,
    );
  };
}
