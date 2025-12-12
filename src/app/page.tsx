import MapView from "@/components/MapView"

export default function Home() {
  return (
    <main style={{ padding: 24 }}>
      <h1 style={{ fontSize: 24, fontWeight: 600 }}>WindBorne Balloon Explorer</h1>
      <p style={{ marginTop: 8 }}>
        Live global balloon constellation and 24-hour trajectories
      </p>

      <div style={{ marginTop: 16 }}>
        <MapView />
      </div>
    </main>
  )
}
