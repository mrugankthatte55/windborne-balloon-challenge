import { NextResponse } from "next/server"

async function fetchHour(hourAgo: number) {
  const hh = String(hourAgo).padStart(2, "0")
  const url = `https://a.windbornesystems.com/treasure/${hh}.json`

  try {
    const res = await fetch(url, { cache: "no-store" })
    if (!res.ok) return null
    const text = await res.text()
    return JSON.parse(text)
  } catch {
    return null
  }
}

export async function GET() {
  const counts: Record<string, number> = {}
  const okHours: number[] = []
  const failedHours: number[] = []

  await Promise.all(
    Array.from({ length: 24 }, async (_, hour) => {
      const raw = await fetchHour(hour)
      if (!raw || !Array.isArray(raw)) {
        failedHours.push(hour)
        return
      }
      okHours.push(hour)
      counts[String(hour)] = raw.length
    })
  )

  okHours.sort((a, b) => a - b)
  failedHours.sort((a, b) => a - b)

  return NextResponse.json({
    generatedAt: new Date().toISOString(),
    okHours,
    failedHours,
    counts,
  })
}
