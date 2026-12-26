"use client";

import "leaflet/dist/leaflet.css";
import type { Map as LeafletMap } from "leaflet";
import { MapPin } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { MAP_TILES } from "./geoapify";

export interface MapPoint {
  latitude: number;
  longitude: number;
  zoom?: number;
}

/** About three metres. Zooming may shift the middle by a fraction of that, which is no move of the pin. */
const NOTHING = 3e-5;
const isSame = (a: MapPoint, b: MapPoint) => Math.abs(a.latitude - b.latitude) < NOTHING && Math.abs(a.longitude - b.longitude) < NOTHING;

/**
 * A map with the pin fixed in its middle: the customer moves the map under it, with a finger, the mouse
 * or the arrow keys. A finger never has to hit, or hide, the pin.
 */
export function PlaceMap({ point, onMove }: { point: MapPoint; onMove: (point: MapPoint) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap>(null);
  /** Where the pin stands, as far as the form knows. */
  const known = useRef(point);
  const [isMissing, setIsMissing] = useState(false);
  const report = useEffectEvent(onMove);

  useEffect(() => {
    let isGone = false;
    // Loaded only where a map is shown.
    void import("leaflet").then(({ default: leaflet }) => {
      if (isGone || !box.current) return;
      const { latitude, longitude, zoom = 16 } = known.current;
      const drawn = leaflet.map(box.current, { center: [latitude, longitude], zoom, minZoom: 4, maxZoom: 19, scrollWheelZoom: false, touchZoom: "center", doubleClickZoom: "center" });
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

  return (
    <div className="relative isolate h-72 overflow-hidden rounded-md border border-muted bg-sand sm:h-80">
      <div ref={box} role="application" aria-label="Map. Move it with the arrow keys until the pin is at the entrance." className="size-full" />
      <MapPin aria-hidden size={44} strokeWidth={1.5} className="pointer-events-none absolute top-1/2 left-1/2 z-[500] -translate-x-1/2 -translate-y-[92%] fill-terracotta text-white" />
      {isMissing && <p role="status" className="absolute inset-x-0 top-0 z-[1000] bg-white p-3 font-medium">The map cannot be shown right now. The address you type is enough.</p>}
    </div>
  );
}
