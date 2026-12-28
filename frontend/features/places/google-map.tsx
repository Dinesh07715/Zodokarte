"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { loadGoogleMaps, MAP_ID } from "./google";
import type { Reading } from "./locate";
import type { MapPoint, PlaceMapProps } from "./place-map";

const toLatLng = ({ latitude, longitude }: MapPoint) => ({ lat: latitude, lng: longitude });
/** What the page may do to a map once it is there. */
interface Drawn {
  showPin: (at: MapPoint) => void;
  showReading: (reading: Reading | undefined) => void;
}

/**
 * Google's map with a pin to drag, by finger or mouse. A tap on the map puts the pin there. By keyboard,
 * Alt and Space take the pin up, the arrow keys move it and Space puts it down. One finger scrolls the page past the map, and two move the map.
 */
export function GoogleMap({ point, reading, onMove }: PlaceMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const start = useRef(point);
  const [drawn, setDrawn] = useState<Drawn>();
  const [isMissing, setIsMissing] = useState(false);
  const report = useEffectEvent((at: google.maps.LatLng | google.maps.LatLngLiteral, zoom?: number) => {
    const { lat, lng } = new google.maps.LatLng(at).toJSON();
    onMove({ latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)), zoom });
  });

  useEffect(() => {
    let isGone = false;
    let remove: (() => void) | undefined;
    const giveUp = () => {
      if (isGone) return;
      setIsMissing(true);
      setDrawn(undefined);
    };
    /** Once Google has refused the key, its map throws at every change. That must not take the page with it. */
    const safely = (work: () => void) => {
      try {
        work();
      } catch {
        giveUp();
      }
    };
    loadGoogleMaps(giveUp)
      .then(({ maps, marker }) => {
        if (isGone || !box.current) return;
        const map = new maps.Map(box.current, {
          mapId: MAP_ID,
          center: toLatLng(start.current),
          zoom: start.current.zoom ?? 17,
          minZoom: 4,
          gestureHandling: "cooperative",
          clickableIcons: false,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });
        const pin = new marker.AdvancedMarkerElement({ map, position: toLatLng(start.current), gmpDraggable: true, title: "Delivery pin: drag it to the entrance" });
        pin.addEventListener("gmp-dragend", () => pin.position && report(pin.position as google.maps.LatLngLiteral, map.getZoom()));
        map.addListener("click", ({ latLng }: google.maps.MapMouseEvent) => {
          if (!latLng) return;
          safely(() => (pin.position = latLng));
          report(latLng, map.getZoom());
        });
        const circle = new maps.Circle({ strokeColor: "#234D3A", strokeWeight: 2, fillColor: "#234D3A", fillOpacity: 0.12, clickable: false });
        remove = () => {
          pin.map = null;
          circle.setMap(null);
          google.maps.event.clearInstanceListeners(map);
        };
        setDrawn({
          showPin: (to) =>
            safely(() => {
              const at = toLatLng(to);
              pin.position = at;
              if (to.zoom && to.zoom !== map.getZoom()) map.setZoom(to.zoom);
              // Moved by hand, the pin is in view already, and the map holds still.
              if (!map.getBounds()?.contains(at)) map.setCenter(at);
            }),
          showReading: (reading) =>
            safely(() => {
              if (reading) {
                circle.setCenter(toLatLng(reading));
                circle.setRadius(reading.accuracy);
              }
              circle.setMap(reading ? map : null);
            }),
        });
      })
      .catch(giveUp);
    return () => {
      isGone = true;
      if (remove) safely(remove);
      setDrawn(undefined);
    };
  }, []);

  const { latitude, longitude, zoom } = point;
  useEffect(() => {
    start.current = { latitude, longitude, zoom };
    drawn?.showPin(start.current);
  }, [drawn, latitude, longitude, zoom]);
  // How far off the device may be. It stays where the device was, also while the pin is moved.
  useEffect(() => drawn?.showReading(reading), [drawn, reading]);

  return (
    <div className="relative isolate h-72 overflow-hidden rounded-md border border-muted bg-sand sm:h-80">
      {/* Google names and describes the map to screen readers itself. */}
      <div ref={box} className="size-full" />
      {isMissing && <p role="status" className="absolute inset-x-0 top-0 z-10 bg-white p-3 font-medium">The map cannot be shown right now. The address you type is enough.</p>}
    </div>
  );
}
