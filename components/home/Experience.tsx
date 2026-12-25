import Image from 'next/image';
import { ArrowRight } from 'lucide-react';

const guestSteps = [
  ['discover', 'Discover', 'Find events that interest you.'],
  ['register', 'Register', 'Reserve your place.'],
  ['pass', 'Receive', 'Get your digital event pass.'],
  ['attend', 'Attend', 'Check in and enjoy the event.'],
];
const hostSteps = [
  ['register', 'Create', 'Set up your event and venue.'],
  ['community', 'Coordinate', 'Invite staff and assign duties.'],
  ['conference', 'Manage', 'Oversee bookings and zones.'],
  ['monitor', 'Monitor', 'Follow guest admissions live.'],
];

function SampleDashboard() {
  return (
    <div
      className="mock"
      role="img"
      aria-label="Example organizer dashboard showing registrations, check-ins and staff"
    >
      <div className="board">
        <div className="brow">• • •</div>
        <div className="work">
          <div className="rail">
            <b>Karyakram</b>Overview
            <br />
            Events
            <br />
            Staff
            <br />
            Zones
            <br />
            Admissions
          </div>
          <div className="mini">
            <strong>Event overview</strong>
            <div className="minirow">
              <div>
                Registered<b>1,248</b>
              </div>
              <div>
                Checked in<b>864</b>
              </div>
              <div>
                Staff<b>32</b>
              </div>
            </div>
            Guest arrivals
            <div className="chart">
              {[8, 25, 18, 41, 38, 68, 84, 75, 95, 90].map((h) => (
                <i key={h} style={{ height: h + '%' }} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
export default function Experience({
  organizer,
  setOrganizer,
}: {
  organizer: boolean;
  setOrganizer: (value: boolean) => void;
}) {
  return (
    <>
      <section className="part green dark center" id="km-about" aria-labelledby="experience-title">
        <div className="wrap">
          <div className="cap">The Karyakram Experience</div>
          <h2 id="experience-title">Two perspectives. One extraordinary experience.</h2>
          <div className="pair">
            <article>
              <div className="mock" role="img" aria-label="Illustrative mobile event pass">
                <div className="phone">
                  <div className="ticket">Rang • Kathak</div>
                  <div className="passinfo">18 Jan · 7:00 PM · Jaipur</div>
                  <Image loading="eager" src="/home/sample-pass.svg" width={100} height={100} alt="" />
                </div>
              </div>
              <span className="tiny">For Attendees</span>
              <h3>Be part of the experience.</h3>
              <p>
                Discover events, reserve your place and keep your digital passes and live updates together.
              </p>
              <a className="link" href="#km-events">
                Explore Events <ArrowRight className="pic" aria-hidden />
              </a>
            </article>
            <article>
              <SampleDashboard />
              <span className="tiny">For Organizers</span>
              <h3>Bring your vision to life.</h3>
              <p>
                Plan your event, coordinate staff across venue zones and follow registrations and check-ins as
                they happen.
              </p>
              <a className="link" href="#km-organize">
                Organize an Event <ArrowRight className="pic" aria-hidden />
              </a>
            </article>
          </div>
        </div>
      </section>
      <section className="part wrap center" id="km-how" aria-labelledby="journey-title">
        <div className="cap">How It Works</div>
        <h2 id="journey-title">From an idea to an occasion.</h2>
        <div className="switch">
          <button aria-pressed={!organizer} onClick={() => setOrganizer(false)}>
            For Attendees
          </button>
          <button aria-pressed={organizer} onClick={() => setOrganizer(true)}>
            For Organizers
          </button>
        </div>
        <div className="journey" aria-live="polite">
          {(organizer ? hostSteps : guestSteps).map(([icon, name, description], i) => (
            <div key={name} className="stage">
              <Image
                loading="eager"
                width={58}
                height={58}
                className="draw"
                alt=""
                src={'/home/icons/' + icon + '.svg'}
              />
              <b>
                0{i + 1} · {name}
              </b>
              <p>{description}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
