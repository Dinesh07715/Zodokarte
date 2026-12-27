"use client";

import "leaflet/dist/leaflet.css";
import type { Circle, Map as LeafletMap } from "leaflet";
import { MapPin } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { MAP_TILES } from "./geoapify";
import type { Reading } from "./locate";

export interface MapPoint {
  latitude: number;
  longitude: number;
  zoom?: number;
}

export interface PlaceMapProps {
  point: MapPoint;
  /** Where the device says it is, drawn as a circle of its accuracy. */
  reading?: Reading;
  onMove: (point: MapPoint) => void;
}

/** About three metres. Zooming may shift the middle by a fraction of that, which is no move of the pin. */
const NOTHING = 3e-5;
const isSame = (a: MapPoint, b: MapPoint) => Math.abs(a.latitude - b.latitude) < NOTHING && Math.abs(a.longitude - b.longitude) < NOTHING;

/**
 * Geoapify's map, with the pin fixed in its middle: the customer moves the map under it, with a finger, the mouse
 * or the arrow keys. A finger never has to hit, or hide, the pin. On a touch screen one finger scrolls the page,
 * so that scrolling past the map does not move the pin: two fingers move it, or one after "Move the pin".
 */
export function PlaceMap({ point, reading, onMove }: PlaceMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap>(null);
  /** Where the pin stands, as far as the form knows. */
  const known = useRef(point);
  const [isMissing, setIsMissing] = useState(false);
  const [drawn, setDrawn] = useState<{ map: LeafletMap; circle: Circle }>();
  /** null: no touch screen, where the map is always free to move. */
  const [isFree, setIsFree] = useState<boolean | null>(null);
  const report = useEffectEvent(onMove);

  useEffect(() => {
    let isGone = false;
    // Loaded only where a map is shown.
    void import("leaflet").then(({ default: leaflet }) => {
      if (isGone || !box.current) return;
      const { latitude, longitude, zoom = 16 } = known.current;
      const isTouch = window.matchMedia("(pointer: coarse)").matches;
      const drawn = leaflet.map(box.current, { center: [latitude, longitude], zoom, minZoom: 4, maxZoom: 19, scrollWheelZoom: false, dragging: !isTouch, doubleClickZoom: "center" });
      drawn.attributionControl.setPrefix(false);
      let hasTiles = false;
      leaflet
        .tileLayer(MAP_TILES, {
          maxZoom: 19,
          attribution: 'Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Geoapify</a> | © <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
        })
        .on("tileload", () => {
          hasTiles = true;
          setIsMissing(false);
        })
        .on("tileerror", () => !hasTiles && setIsMissing(true))
        .addTo(drawn);
      drawn.on("moveend", () => {
        const { lat, lng } = drawn.getCenter();
        const now = { latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)) };
        if (isSame(now, known.current)) return;
        known.current = now;
        report(now);
      });
      map.current = drawn;
      setIsFree(isTouch ? false : null);
      setDrawn({ map: drawn, circle: leaflet.circle([0, 0], { radius: 1, color: "#234D3A", weight: 2, fillOpacity: 0.12, interactive: false }) });
    });
    return () => {
      isGone = true;
      map.current?.remove();
      map.current = null;
    };
  }, []);

  const { latitude, longitude, zoom } = point;
  useEffect(() => {
    const next = { latitude, longitude, zoom };
    if (isSame(next, known.current)) return;
    // A suggestion or a saved address, and not the customer's own move.
    known.current = next;
    map.current?.setView([latitude, longitude], zoom ?? map.current.getZoom(), { animate: false });
  }, [latitude, longitude, zoom]);

  // How far off the device may be. It stays where the device was, also while the pin is moved.
  useEffect(() => {
    if (!drawn) return;
    if (reading) drawn.circle.setLatLng([reading.latitude, reading.longitude]).setRadius(reading.accuracy).addTo(drawn.map);
    else drawn.circle.remove();
  }, [drawn, reading]);

  const toggle = () => {
    if (isFree) map.current?.dragging.disable();
    else map.current?.dragging.enable();
    setIsFree(!isFree);
  };

  return (
    <div className="relative isolate h-72 overflow-hidden rounded-md border border-muted bg-sand sm:h-80">
      <div ref={box} role="application" aria-label="Map. Move it with the arrow keys until the pin is at the entrance." className="size-full" />
      <MapPin aria-hidden size={44} strokeWidth={1.5} className="pointer-events-none absolute top-1/2 left-1/2 z-[500] -translate-x-1/2 -translate-y-[92%] fill-terracotta text-white" />
      {isFree !== null && (
        <button type="button" aria-pressed={isFree} onClick={toggle} className="absolute right-3 bottom-12 z-[1000] min-h-12 rounded-md border border-green bg-white px-4 font-semibold text-green shadow-sm">
          {isFree ? "Done moving" : "Move the pin"}
        </button>
      )}
      {isMissing && <p role="status" className="absolute inset-x-0 top-0 z-[1000] bg-white p-3 font-medium">The map cannot be shown right now. The address you type is enough.</p>}
    </div>
  );
}
