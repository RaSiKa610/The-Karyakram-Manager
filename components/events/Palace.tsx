// A line engraving, shared by the discovery masthead and city picker.
export function Palace() {
  return (
    <svg
      className="palace"
      aria-hidden
      viewBox="0 0 880 242"
      fill="none"
      stroke="#a16c32"
      strokeWidth="1"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <defs>
        <linearGradient id="ke-fade">
          <stop stopColor="white" stopOpacity="0" />
          <stop offset=".45" stopColor="white" />
        </linearGradient>
        <mask id="ke-haze">
          <rect width="880" height="242" fill="url(#ke-fade)" stroke="none" />
        </mask>
        <pattern id="ke-jaali" width="35" height="35" patternUnits="userSpaceOnUse">
          <path
            d="M0 0L17.5 7 35 0 28 17.5 35 35 17.5 28 0 35 7 17.5ZM7 17.5 17.5 7 28 17.5 17.5 28Z"
            strokeWidth=".7"
          />
        </pattern>
        <g id="ke-arch">
          <path d="M0 43V20Q-2 14 3 13Q2 9 7 8Q7 4 13 1Q19 4 19 8Q24 9 23 13Q28 14 26 20V43" fill="#f5e5c9" />
          <path
            d="M3 43V19Q3 14 6 14Q5 10 10 9Q10 6 13 5Q16 6 16 9Q21 10 20 14Q23 14 23 19V43"
            fill="#fffbef"
          />
        </g>
        <g id="ke-hall">
          <path fill="#fff7e6" d="M0 0H164V52H0Z" />
          {[0, 1, 2, 3, 4].map((i) => (
            <use key={i} href="#ke-arch" x={5 + 32 * i} y={5} />
          ))}
          <path d="M-5-6H169L164 0H0ZM0 3H164M0 48H164M0 51H164" fill="#f6e4bf" />
          <path d="M0-10H164" strokeWidth="5" strokeDasharray="2 3" />
        </g>
        <g id="ke-dome">
          <path d="M0 0V-24M-5 0L0-13 5 0" fill="#ac793b" />
          <circle cy="-8" r="2" />
          <path d="M-32 43C-50 15-12 13 0-2C12 13 50 15 32 43Z" fill="#f8ebd3" />
          <path d="M-24 43Q-38 26 0 0Q38 26 24 43M-13 43Q-23 25 0 0Q23 25 13 43M0 0V43M-36 37H36M-8 4H8" />
          <path d="M-36 43H36V49H-36ZM-47 49H47L39 55H-39Z" fill="#fcf6e8" />
          <path d="M-36 46H36" strokeDasharray="1 3" strokeWidth="3" />
          <path d="M-39 55H39V149H-39Z" fill="#fffaee" />
          {[-35, -11, 13].map((x) => (
            <use key={x} href="#ke-arch" transform={'translate(' + x + ' 58) scale(.85 1)'} />
          ))}
          <path d="M-41 102H41M-41 106H41M-38 111H38M-41 116H41M-40 122H40" />
          <path d="M-39 113H39" strokeWidth="4" strokeDasharray="2 3" />
        </g>
      </defs>
      <g mask="url(#ke-haze)">
        <rect x="590" width="300" height="242" stroke="none" fill="url(#ke-jaali)" opacity=".22" />
        <circle cx="409" cy="122" r="74" fill="#f1c478" stroke="none" opacity=".52" />
        <circle cx="409" cy="122" r="80" strokeDasharray="1 4" />
        <path
          d="M-10 124Q132 72 254 125T475 121T715 112T900 125V260H0Z"
          fill="#dfb875"
          stroke="none"
          opacity=".27"
        />
        <path
          d="M0 154Q192 105 280 144T495 143T720 122T900 114V260H0Z"
          fill="#c89347"
          stroke="none"
          opacity=".26"
        />
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <path
            key={i}
            transform={
              'translate(' +
              (184 + i * 30) +
              ' ' +
              [81, 72, 90, 62, 50, 74][i] +
              ') scale(' +
              (i % 2 ? 0.7 : 1) +
              ')'
            }
            d="M-10 0Q-4 0 0 5Q5-2 11-2Q4 1 0 8Q-4 2-10 0Z"
            fill="#ac7833"
          />
        ))}
        <g opacity=".85">
          {[0, 1, 2, 3, 4].map((i) => (
            <use key={i} href="#ke-hall" x={65 + 164 * i} y="161" />
          ))}
          {[140, 285, 440, 718, 840].map((x, i) => (
            <use
              key={x}
              href="#ke-dome"
              transform={
                'translate(' +
                x +
                ' ' +
                [127, 105, 97, 89, 69][i] +
                ') scale(' +
                [0.5, 0.66, 0.68, 0.77, 1][i] +
                ')'
              }
            />
          ))}
          <use href="#ke-hall" x="496" y="130" />
          <use href="#ke-dome" transform="translate(578 34) scale(1.29)" />
          {[495, 661].map((x) => (
            <use key={x} href="#ke-dome" transform={'translate(' + x + ' 79) scale(.59)'} />
          ))}
          <use href="#ke-hall" x="496" y="174" />
          <path d="M0 189H890V250H0Z" fill="#fbf2df" />
          <path d="M0 193H890M0 198H890M0 206H890" />
          <path d="M0 202H890" strokeWidth="4" strokeDasharray="1 4" />
        </g>
      </g>
    </svg>
  );
}
export function Landmark({ city }: { city: string }) {
  const gateway = city === 'Mumbai' || city === 'Delhi';
  return (
    <svg
      aria-hidden
      viewBox="0 0 92 60"
      width="78"
      height="52"
      stroke="currentColor"
      fill="none"
      strokeWidth="1.35"
      strokeLinejoin="round"
    >
      <path d="M4 56H88M10 53H82" />
      {gateway ? (
        <path d="M14 53V15H24V22H68V15H78V53ZM28 53V14H64V53M33 53V37Q46 9 59 37V53M10 15H26L19 6ZM66 15H82L73 6ZM25 14H67L62 8H30ZM28 20H64M18 31V43M73 31V43" />
      ) : city === 'Kolkata' ? (
        <path d="M4 46H88M12 46L25 14 67 14 82 46M26 46V12M67 46V12M13 46L26 17 36 39 46 14 56 39 67 14 80 46M9 39H83" />
      ) : (
        <>
          {[0, 1, 2, 3, 4].map((i) => (
            <g
              key={i}
              transform={
                'translate(' + (10 + i * 15) + ' ' + (5 + Math.abs(i - 2) * (city === 'Pune' ? 3 : 7)) + ')'
              }
            >
              <path
                d={
                  'M0 ' +
                  (48 - Math.abs(i - 2) * (city === 'Pune' ? 3 : 7)) +
                  'V13H12V' +
                  (48 - Math.abs(i - 2) * (city === 'Pune' ? 3 : 7)) +
                  'M-2 13L6 5 14 13ZM6 5V0M3 28V21Q6 14 9 21V28Z'
                }
              />
            </g>
          ))}
          <path d="M40 53V43Q46 31 52 43V53M10 47H40M52 47H82" />
        </>
      )}
    </svg>
  );
}
