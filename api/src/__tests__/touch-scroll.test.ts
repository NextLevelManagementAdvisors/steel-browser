import { readFileSync } from "node:fs";
import ejs from "ejs";
import { JSDOM, VirtualConsole } from "jsdom";
import { expect, it, vi } from "vitest";

it("forwards a scaled one-finger drag and leaves taps and pinch gestures alone", () => {
  const template = readFileSync(
    new URL("../templates/live-session-streamer.ejs", import.meta.url),
    "utf8",
  );
  const html = ejs.render(template, {
    theme: "light",
    singlePageMode: true,
    interactive: true,
    showControls: true,
    wsUrl: "ws://localhost/stream",
    dimensions: { width: 800, height: 800 },
  });
  const dom = new JSDOM(html, {
    runScripts: "outside-only",
    pretendToBeVisual: true,
    virtualConsole: new VirtualConsole(),
  });
  const { window } = dom;
  const send = vi.fn();
  let socket: MockSocket;
  class MockSocket {
    static OPEN = 1;
    readyState = MockSocket.OPEN;
    send = send;
    onopen = () => {};
    constructor() {
      socket = this;
    }
  }
  try {
    Object.defineProperty(window, "WebSocket", { value: MockSocket });
    vi.spyOn(window.HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    window.eval(window.document.querySelector("script")!.textContent!);
    socket!.onopen();
    socket!.onopen(); // Reattaching listeners must not double the wheel distance.
    const canvas = window.document.querySelector("canvas")!;
    vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 400,
      height: 400,
    } as DOMRect);
    function touch(type: string, ...positions: number[][]) {
      const event = new window.Event(type, { cancelable: true });
      Object.defineProperty(event, "touches", {
        value: positions.map(([clientX, clientY]) => ({ clientX, clientY })),
      });
      canvas.dispatchEvent(event);
      return event.defaultPrevented;
    }
    touch("touchstart", [100, 100]);
    expect(touch("touchmove", [99, 99])).toBe(false);
    expect(touch("touchmove", [80, 70])).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    expect(JSON.parse(send.mock.calls[0][0])).toMatchObject({
      pageId: "default",
      type: "mouseEvent",
      event: { type: "mouseWheel", x: 160, y: 140, deltaX: 40, deltaY: 60 },
    });
    touch("touchcancel");
    expect(touch("touchmove", [60, 60])).toBe(false);
    touch("touchstart", [30, 30]);
    touch("touchstart", [30, 30], [60, 60]);
    expect(touch("touchmove", [20, 20], [70, 70])).toBe(false);
    touch("touchend", [20, 20]);
    expect(touch("touchmove", [10, 10])).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
  } finally {
    dom.window.close();
  }
});
