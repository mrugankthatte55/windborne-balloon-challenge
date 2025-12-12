"use client"

import { useEffect, useMemo, useState } from "react"
import { MapContainer, TileLayer, CircleMarker, Popup, Polyline } from "react-leaflet"
import LeafletSetup from "./LeafletSetup"

type TrackPoint = { lat: number; lon: number; alt: number | null; hourAgo: number; trackId: string }
type Track = { id: string; points: TrackPoint[] }
type ApiResp = { generatedAt: string; currentCount: number; trackCount: number; tracks: Track[] }

export default function MapView() {
  const [data, setData] = useState<ApiResp | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        setError(null)
        const res = await fetch("/api/tracks", { cache: "no-store" })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const json = (await res.json()) as ApiResp
        if (!cancelled) setData(json)
      } catch (e: any) {
        if (!cancelled) setError(e?.message ?? "failed")
      }
    }

    load()
    const t = setInterval(load, 2 * 60 * 1000) // refresh every 2 min
    return () => {
      cancelled = true
      clearInterval(t)
    }
  }, [])

  const selected = useMemo(
    () => data?.tracks.find((t) => t.id === selectedId) ?? null,
    [data, selectedId]
  )

  const currentPoints = useMemo(() => {
    // use each track’s latest point (hourAgo == 0) as the “current” marker
    if (!data) return []
    const out: { id: string; p: TrackPoint }[] = []
    for (const t of data.tracks) {
      const latest = t.points[t.points.length - 1]
      if (latest && latest.hourAgo === 0) out.push({ id: t.id, p: latest })
    }
    return out
  }, [data])

  const polylinePositions = useMemo(() => {
    if (!selected) return null
    return selected.points.map((p) => [p.lat, p.lon] as [number, number])
  }, [selected])

  return (
    <div style={{ height: "80vh", width: "100%", position: "relative" }}>
      <LeafletSetup />

      <MapContainer center={[20, 0]} zoom={2} style={{ height: "100%", width: "100%" }}>
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution="&copy; OpenStreetMap contributors"
        />

        {polylinePositions && <Polyline positions={polylinePositions} />}

        {currentPoints.map(({ id, p }) => (
          <CircleMarker
            key={id}
            center={[p.lat, p.lon]}
            radius={selectedId === id ? 7 : 4}
            eventHandlers={{
              click: () => setSelectedId(id),
            }}
          >
            <Popup>
              <div style={{ fontSize: 12 }}>
                <div><b>Track</b> {id}</div>
                <div><b>Lat</b> {p.lat.toFixed(4)}</div>
                <div><b>Lon</b> {p.lon.toFixed(4)}</div>
                <div><b>Alt</b> {p.alt ?? "n/a"}</div>
                <div style={{ marginTop: 8 }}>
                  <button onClick={() => setSelectedId(id)}>Select track</button>
                </div>
              </div>
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>

      <div
        style={{
          position: "absolute",
          top: 12,
          left: 12,
          background: "rgba(255,255,255,0.95)",
          padding: 10,
          borderRadius: 10,
          fontSize: 12,
          maxWidth: 360,
        }}
      >
        <div><b>Status</b> {error ? `Error: ${error}` : "OK"}</div>
        <div><b>Tracks</b> {data?.trackCount ?? "..."}</div>
        <div><b>Generated</b> {data?.generatedAt ?? "..."}</div>
        <div style={{ marginTop: 6 }}>
          <b>Selected</b> {selectedId ?? "none"}
        </div>
        <div style={{ marginTop: 6 }}>
          Tip: click a marker to draw its last 24 hours path
        </div>
      </div>
    </div>
  )
}
