import { NextResponse } from "next/server"

type HourPoint = {
  lat: number
  lon: number
  alt: number | null
  hourAgo: number
}

type TrackPoint = HourPoint & { trackId: string }
type Track = { id: string; points: TrackPoint[] }

function isNum(x: unknown): x is number {
  return typeof x === "number" && Number.isFinite(x)
}

function validLatLon(lat: number, lon: number) {
  return lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180
}

function extractPoints(raw: unknown, hourAgo: number): HourPoint[] {
  if (!Array.isArray(raw)) return []
  const out: HourPoint[] = []

  for (const row of raw) {
    if (!Array.isArray(row) || row.length < 2) continue
    const lat = row[0]
    const lon = row[1]
    const alt = row.length >= 3 ? row[2] : null

    if (!isNum(lat) || !isNum(lon)) continue
    if (!validLatLon(lat, lon)) continue

    out.push({ lat, lon, alt: isNum(alt) ? alt : null, hourAgo })
  }
  return out
}

function toRad(x: number) {
  return (x * Math.PI) / 180
}

function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6371
  const dLat = toRad(b.lat - a.lat)
  const dLon = toRad(b.lon - a.lon)
  const lat1 = toRad(a.lat)
  const lat2 = toRad(b.lat)

  const s =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.sin(dLon / 2) * Math.sin(dLon / 2) * Math.cos(lat1) * Math.cos(lat2)

  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)))
}

async function fetchWithTimeout(url: string, ms: number) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  try {
    return await fetch(url, { cache: "no-store", signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

async function fetchHour(hourAgo: number) {
  const hh = String(hourAgo).padStart(2, "0")
  const url = `https://a.windbornesystems.com/treasure/${hh}.json`

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetchWithTimeout(url, 4000)
      if (!res.ok) continue
      const text = await res.text()
      return JSON.parse(text)
    } catch {
      // retry
    }
  }
  return null
}

function stitchTracks(pointsByHour: Map<number, HourPoint[]>) {
  const maxMoveKmPerHour = 350 // generous, avoids breaking tracks
  const tracks: { id: string; last: HourPoint; points: TrackPoint[] }[] = []
  let nextId = 0

  const hours = Array.from(pointsByHour.keys()).sort((a, b) => b - a) // 23..0

  for (const h of hours) {
    const pts = pointsByHour.get(h) ?? []
    if (tracks.length === 0) {
      for (const p of pts) {
        const id = `trk_${nextId++}`
        tracks.push({ id, last: p, points: [{ ...p, trackId: id }] })
      }
      continue
    }

    const used = new Set<number>()

    for (const trk of tracks) {
      let bestIdx = -1
      let bestD = Infinity

      for (let i = 0; i < pts.length; i++) {
        if (used.has(i)) continue
        const dKm = haversineKm(trk.last, pts[i])

        // altitude penalty: if both alts exist, penalize large jumps
        let altPenaltyKm = 0
        if (trk.last.alt != null && pts[i].alt != null) {
        const dAlt = Math.abs(pts[i].alt - trk.last.alt)
        // alt is likely km-ish; treat big jumps as suspicious
        altPenaltyKm = dAlt > 5 ? 300 : dAlt * 10
        }

        const score = dKm + altPenaltyKm
        if (score < bestD) {
        bestD = score
        bestIdx = i
        }

      }

      if (bestIdx !== -1 && bestD <= maxMoveKmPerHour) {
        used.add(bestIdx)
        const p = pts[bestIdx]
        trk.last = p
        trk.points.push({ ...p, trackId: trk.id })
      }
    }

    for (let i = 0; i < pts.length; i++) {
      if (used.has(i)) continue
      const p = pts[i]
      const id = `trk_${nextId++}`
      tracks.push({ id, last: p, points: [{ ...p, trackId: id }] })
    }
  }

  const out: Track[] = tracks.map((t) => ({
    id: t.id,
    points: t.points.sort((a, b) => b.hourAgo - a.hourAgo), // oldest->newest
  }))

  return out
}

export async function GET() {
  const pointsByHour = new Map<number, HourPoint[]>()

  await Promise.all(
    Array.from({ length: 24 }, async (_, hour) => {
      const raw = await fetchHour(hour)
      if (!raw) return
      pointsByHour.set(hour, extractPoints(raw, hour))
    })
  )

  const tracks = stitchTracks(pointsByHour)

  // also provide “current points” for markers (hour 0 if present)
  const current = pointsByHour.get(0) ?? []

  return NextResponse.json({
    generatedAt: new Date().toISOString(),
    currentCount: current.length,
    trackCount: tracks.length,
    tracks,
  })
}
