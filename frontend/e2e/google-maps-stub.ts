import type { Page } from "@playwright/test";

/**
 * Stands in for Google's map script, with the few parts of it that the website uses: a map, a pin to drag, tap
 * or move with the arrow keys, and a circle. One pixel is a ten-thousandth of a degree.
 */
function drawMap() {
  type Point = { lat: number; lng: number };
  type LatLng = Point & { toJSON: () => Point };
  const latLng = ({ lat, lng }: Point): LatLng => ({ lat, lng, toJSON: () => ({ lat, lng }) });
  const PIXEL = 1e-4;
  class Listening {
    handlers: Record<string, (event: object) => void> = {};
    addListener(name: string, handler: (event: object) => void) {
      this.handlers[name] = handler;
    }
  }
  class Map extends Listening {
    center: Point;
    zoom: number;
    constructor(
      readonly box: HTMLElement,
      options: { center: Point; zoom: number; gestureHandling: string; mapId: string },
    ) {
      super();
      Object.assign(window, { mapOptions: options });
      this.center = options.center;
      this.zoom = options.zoom;
      box.style.position = "relative";
      box.setAttribute("role", "region");
      box.setAttribute("aria-label", "Map");
      box.addEventListener("click", (event) => {
        if (event.target !== box) return;
        const { left, top, width, height } = box.getBoundingClientRect();
        this.handlers.click?.({ latLng: latLng({ lat: this.center.lat - (event.clientY - top - height / 2) * PIXEL, lng: this.center.lng + (event.clientX - left - width / 2) * PIXEL }) });
      });
    }
    getZoom = () => this.zoom;
    setZoom = (zoom: number) => void (this.zoom = zoom);
    getBounds = () => ({ contains: (at: Point) => Math.abs(at.lat - this.center.lat) < 100 * PIXEL && Math.abs(at.lng - this.center.lng) < 100 * PIXEL });
    redraw = () => undefined as void;
    setCenter = (center: Point) => {
      this.center = center;
      this.redraw();
    };
  }
  class AdvancedMarkerElement extends Listening {
    addEventListener = this.addListener.bind(this);
    pin = document.createElement("div");
    at: Point;
    owner: Map;
    constructor({ map, position, title, gmpDraggable }: { map: Map; position: Point; title: string; gmpDraggable: boolean }) {
      super();
      this.owner = map;
      this.at = position;
      this.pin.title = title;
      this.pin.tabIndex = 0;
      this.pin.setAttribute("role", "button");
      Object.assign(this.pin.style, { position: "absolute", width: "40px", height: "40px", background: "crimson", borderRadius: "50%", touchAction: "none" });
      map.box.append(this.pin);
      map.redraw = () => this.draw();
      if (gmpDraggable) this.makeDraggable();
      this.draw();
    }
    makeDraggable() {
      let from: { x: number; y: number; at: Point } | undefined;
      this.pin.addEventListener("pointerdown", ({ clientX: x, clientY: y, pointerId }) => {
        from = { x, y, at: this.at };
        this.pin.setPointerCapture(pointerId);
      });
      this.pin.addEventListener("pointermove", (event) => {
        if (from) this.position = { lat: from.at.lat - (event.clientY - from.y) * PIXEL, lng: from.at.lng + (event.clientX - from.x) * PIXEL };
      });
      this.pin.addEventListener("pointerup", () => {
        from = undefined;
        this.handlers["gmp-dragend"]?.({});
      });
      this.pin.addEventListener("keydown", ({ key }) => {
        if (key !== "ArrowRight") return;
        this.position = { lat: this.at.lat, lng: this.at.lng + 10 * PIXEL };
        this.handlers["gmp-dragend"]?.({});
      });
    }
    get position() {
      return this.at;
    }
    set position(at: Point) {
      this.at = { lat: at.lat, lng: at.lng };
      this.draw();
    }
    set map(map: null) {
      if (map === null) this.pin.remove();
    }
    draw() {
      this.pin.style.left = `calc(50% - 20px + ${(this.at.lng - this.owner.center.lng) / PIXEL}px)`;
      this.pin.style.top = `calc(50% - 20px - ${(this.at.lat - this.owner.center.lat) / PIXEL}px)`;
    }
  }
  class Circle {
    setCenter = (center: Point) => Object.assign(window, { circle: { ...(window as { circle?: object }).circle, center } });
    setRadius = (radius: number) => Object.assign(window, { circle: { ...(window as { circle?: object }).circle, radius } });
    setMap = () => undefined;
  }
  class LatLngOf {
    toJSON: () => Point;
    constructor(at: Point) {
      this.toJSON = () => ({ lat: at.lat, lng: at.lng });
    }
  }
  const libraries: Record<string, object> = { maps: { Map, Circle }, marker: { AdvancedMarkerElement } };
  Object.assign(window, { google: { maps: { importLibrary: (name: string) => Promise.resolve(libraries[name]), LatLng: LatLngOf, event: { clearInstanceListeners: () => undefined } } } });
  (window as unknown as { onGoogleMaps: () => void }).onGoogleMaps();
}

/** What Google does when the key is not for this website: its map throws at every change, and the page is told a little later. */
const REFUSE = `google.maps.importLibrary("marker").then(({ AdvancedMarkerElement }) =>
  Object.defineProperty(AdvancedMarkerElement.prototype, "position", { set() { throw new TypeError("Cannot read properties of undefined (reading 'get')"); } }));
setTimeout(() => window.gm_authFailure(), 300);`;

/** Answers with the requests for the script, whose addresses hold the key and the settings. */
export async function simulateGoogleMap(page: Page, isRefused = false) {
  const scripts: URLSearchParams[] = [];
  await page.route("https://maps.googleapis.com/**", (route) => {
    scripts.push(new URL(route.request().url()).searchParams);
    return route.fulfill({ contentType: "text/javascript", body: `(${drawMap.toString()})();${isRefused ? REFUSE : ""}` });
  });
  return scripts;
}
export const googlePin = (page: Page) => page.getByRole("button", { name: /^Delivery pin/ });

/** By this many pixels, right and down, as a finger or a mouse would. */
export async function dragPin(page: Page, right: number, down: number) {
  await googlePin(page).scrollIntoViewIfNeeded();
  const box = (await googlePin(page).boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + right, y + down, { steps: 5 });
  await page.mouse.up();
}
