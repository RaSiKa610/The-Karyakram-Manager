interface ZoneData {
  id: string;
  name: string;
  capacity: number;
  currentOccupancy: number;
}

export default function RoyalVenueMap({ zones }: { zones: ZoneData[] }) {
  return (
    <div className="glass-card">
      <h3>Check-ins by zone</h3>
      {zones.map((zone) => {
        const percent = zone.capacity > 0 ? (100 * zone.currentOccupancy) / zone.capacity : 0;
        return (
          <div key={zone.id} style={{ marginTop: '1.25rem' }}>
            <label htmlFor={zone.id}>
              {zone.name} · {zone.currentOccupancy} / {zone.capacity}
            </label>
            <progress
              id={zone.id}
              value={percent}
              max={100}
              style={{ width: '100%', accentColor: percent > 90 ? '#800020' : 'var(--clover-green)' }}
            />
          </div>
        );
      })}
      {!zones.length && <p>No zones defined.</p>}
    </div>
  );
}
