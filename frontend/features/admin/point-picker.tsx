"use client";

import { useState } from "react";
import { AddressField } from "@/features/places/address-field";
import { HYDERABAD } from "@/features/places/geoapify";
import { GoogleMap } from "@/features/places/google-map";
import { PlaceMap, type MapPoint } from "@/features/places/place-map";
import { useMapsProvider } from "@/features/places/provider";

/** Finds a point by its address and on the map. Nothing is saved until the form around it is sent. */
export function PointPicker({ point, onChange }: { point: unknown; onChange: (point: MapPoint) => void }) {
  const { provider, hasMap } = useMapsProvider();
  const [zoom, setZoom] = useState<number>();
  const [isOpen, setIsOpen] = useState(false);
  const { latitude, longitude } = (point ?? {}) as { latitude?: number | null; longitude?: number | null };
  const isPoint = typeof latitude === "number" && typeof longitude === "number" && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
  if (!provider) return null;
  const Map = provider === "google" ? GoogleMap : PlaceMap;
  return (
    // Enter in the search must not save the setting.
    <div className="space-y-3" onKeyDown={(event) => event.key === "Enter" && event.target instanceof HTMLInputElement && event.preventDefault()}>
      <AddressField
        label="Search for the kitchen’s address"
        hint="Then check the pin on the map."
        onOpenMap={hasMap ? () => setIsOpen(true) : undefined}
        onChoose={async (option) => {
          const place = await option.find().catch(() => null);
          if (place?.latitude === undefined || place.longitude === undefined) return null;
          setZoom(place.zoom);
          setIsOpen(true);
          onChange({ latitude: place.latitude, longitude: place.longitude });
          return place;
        }}
      />
      {hasMap && !isOpen && (
        <button type="button" className="min-h-12 font-semibold text-green underline" onClick={() => setIsOpen(true)}>
          Show the map
        </button>
      )}
      {hasMap && isOpen && <Map point={isPoint ? { latitude, longitude, zoom } : HYDERABAD} onMove={(moved) => { setZoom(moved.zoom); onChange(moved); }} />}
    </div>
  );
}
