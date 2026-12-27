import './events.css';
export default function Loading() {
  return (
    <div id="ke" role="status" aria-label="Loading events">
      <div className="inner skeleton">
        <div />
        <div />
        <div className="cards">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} />
          ))}
        </div>
      </div>
    </div>
  );
}
