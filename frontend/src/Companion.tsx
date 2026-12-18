import { useId } from "react";
import {
  PencilRuler,
  Coffee,
  BookOpen,
  Sprout,
  StickyNote,
  LampDesk,
  Library,
  CalendarHeart,
  Trophy,
  Award,
} from "lucide-react";

export const badges = [
  [
    "first",
    "First step",
    "Finish a study session",
    "Pencil holder",
    PencilRuler,
  ],
  ["hour", "Getting started", "Study for one hour", "Coffee mug", Coffee],
  [
    "explorer",
    "Question explorer",
    "Attempt 50 distinct questions",
    "Notebook",
    BookOpen,
  ],
  ["week", "Consistency", "Reach a 7-day streak", "Desk plant", Sprout],
  [
    "revision",
    "Revision champion",
    "Complete 25 scheduled revisions",
    "Sticky notes",
    StickyNote,
  ],
  ["deep", "Deep focus", "Study for 25 hours", "Study lamp", LampDesk],
  ["subject", "Subject scholar", "Complete one subject", "Bookshelf", Library],
  [
    "month",
    "Unstoppable",
    "Reach a 30-day streak",
    "Golden calendar",
    CalendarHeart,
  ],
  ["century", "Century club", "Study for 100 hours", "Trophy", Trophy],
  [
    "complete",
    "Syllabus complete",
    "Finish all microthemes",
    "Certificate",
    Award,
  ],
] as const;

const ink = "#171815",
  paper = "#fff3dc",
  orange = "#ff6417",
  skin = "#edaa79",
  blush = "#f6b3ae",
  sage = "#a4ad8a",
  forest = "#294b3e";

export function Companion({
  earned = [],
  mood = "welcome",
}: {
  earned?: string[];
  mood?: string;
}) {
  const uid = useId().replace(/:/g, "");
  return (
    <svg
      className={"scene " + mood}
      viewBox="0 0 470 300"
      role="img"
      aria-label="Student reading with her cat at a desk"
      stroke={ink}
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    >
      <defs>
        <path
          id={uid + "burst"}
          d="M0 -13 Q1 -1 11 0Q1 1 0 13Q-1 1 -11 0Q-1 -1 0 -13Z"
          stroke="none"
        />
        <pattern
          id={uid + "hatch"}
          width="5"
          height="5"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(20)"
        >
          <path d="M1 0V5" stroke={ink} strokeWidth=".7" />
        </pattern>
      </defs>
      <g stroke="none">
        <path
          d="M41 285C-12 230 59 132 138 113C238 89 219 26 347 44C434 56 491 237 418 284Z"
          fill="#e3b79d"
          opacity=".25"
        />
        {[
          [37, 141],
          [130, 62],
          [363, 54],
          [412, 131],
          [313, 26],
          [64, 59],
        ].map(([x, y], i) => (
          <use
            key={i}
            transform={
              "translate(" + x + " " + y + ") scale(" + (i % 2 ? 0.54 : 1) + ")"
            }
            href={"#" + uid + "burst"}
            fill={i % 2 ? ink : orange}
          />
        ))}
      </g>
      <path
        d="M133 28l12 17m6-28 4 22M377 93l18-15m-11 25 21-6"
        stroke={orange}
        strokeWidth="4"
      />
      <g transform="rotate(-13 89 113)">
        <rect x="65" y="70" width="55" height="75" rx="4" fill={blush} />
        <path d="M71 71v73M93 133l5-29" />
        <path
          d="M95 120q-12 0-10-12q12 4 10 12m2-6q9-2 11-10q-10-2-11 10"
          fill={forest}
        />
        <path d="M83 85h25m-22 7h17" />
      </g>
      <g transform="rotate(12 351 116)">
        <path d="M321 84h61v73h-61z" fill={sage} />
        <path d="M330 85v72m11-59h30m-22 7h15" />
        <circle cx="355" cy="129" r="10" fill={paper} />
        <path
          d="M345 129h20m-11-10q-6 11 1 20m2-20q6 11 0 20"
          strokeWidth="1.3"
        />
      </g>
      <path d="M87 272Q89 217 145 197L189 178H265Q338 179 349 277" fill={ink} />
      <path
        d="M136 215q25-25 60-28l66-14q46 9 62 39l-15 65H146Z"
        fill={forest}
      />
      <g className="head">
        <path
          d="M178 92C134 75 169 13 212 22Q231 -2 263 12Q300 21 282 65L268 81Z"
          fill={ink}
        />
        <path
          d="M208 76Q163 36 203 11Q234 -4 269 36M177 55Q161 9 199 20M230 22Q253-6 281 24Q289 33 280 48M173 79Q120 111 167 173"
          strokeWidth="1.6"
        />
        <path
          d="M177 60Q177 27 212 26M194 59Q181 35 202 21M239 17Q271 17 269 49M246 27Q262 34 256 48M215 24Q198 36 209 49"
          stroke="#635953"
          strokeWidth="1.6"
        />
        <path d="M186 64Q228 37 265 58L260 71Q221 61 193 77Z" fill={orange} />
        <path
          d="M169 166C133 149 135 70 199 63Q226 46 263 63C314 75 323 132 292 168Q269 189 247 195L181 183Z"
          fill={ink}
        />
        <path
          d="M177 141C151 118 149 168 177 168Q183 192 223 200Q269 201 281 161C305 161 305 119 283 138L276 101L224 80L174 107Z"
          fill={skin}
        />
        <path
          d="M174 151Q169 140 163 145M284 150Q288 137 293 142M222 140l-4 12 6 1"
          stroke="#984632"
          strokeWidth="1.6"
        />
        <path
          d="M169 140Q169 79 212 77Q249 57 284 107L286 150Q270 111 248 93Q227 113 179 123L205 108Q183 115 169 140"
          fill={ink}
        />
        <path
          d="M249 86Q245 105 217 115M261 99Q268 138 299 128M157 129Q138 115 141 91M294 101Q309 106 309 131M262 65Q311 74 316 123"
          strokeWidth="1.7"
        />
        <path
          d="M157 117Q158 87 193 80M174 110Q193 82 218 78M186 109Q211 103 236 79M256 77Q285 87 289 109"
          stroke="#615753"
          strokeWidth="1.7"
        />
        <path
          d="M184 132Q193 125 207 129M236 126Q249 119 261 124"
          strokeWidth="4"
        />
        {[0, 1].map((i) => (
          <g key={i} transform={i ? "translate(449 -5) scale(-1 1)" : ""}>
            <path d="M180 160l22-2" stroke="#e27956" strokeWidth="9" />
            {mood === "celebrate" ? (
              <path d="M183 149Q195 132 208 148" strokeWidth="4" />
            ) : (
              <g className="eyes">
                <path
                  d="M184 147Q195 133 209 146Q196 157 184 147"
                  fill={paper}
                  stroke="none"
                />
                <ellipse cx="198" cy="146" rx="6.5" ry="7" fill={ink} />
                <circle cx="195" cy="143" r="1.8" fill={paper} stroke="none" />
                <path d="M182 142l3 4q11-13 24-1" strokeWidth="3" />
              </g>
            )}
            <path
              d="M166 158c-12 13 4 22 8 6"
              stroke="#ffd17a"
              strokeWidth="4"
            />
          </g>
        ))}
        <path d="M208 170q16 12 29-4" strokeWidth="2.5" />
      </g>
      <path d="M8 275L452 271L464 295H4Z" fill="#d39866" />
      <path d="M18 289L450 285" />
      <g transform="rotate(-4 225 215)">
        <path
          d="M127 155L223 188L316 146L308 260L221 282L140 257Z"
          fill={paper}
        />
        <path
          d="M125 162L223 193L322 155L310 265L222 285L135 262Z"
          fill={orange}
        />
        <path
          d="M219 193L219 282M225 193L225 282M132 168l8 82"
          strokeWidth="1.6"
        />
        <path d="M235 201L305 175M236 208L284 191" strokeWidth="3" />
        <path d="M161 202l17 14 18-7-17 20Z" fill={paper} />
        <path d="M260 237q1-15 12-4q7-18 14-6q1 7-13 19Z" fill={ink} />
      </g>
      <path
        d="M128 217Q113 189 127 190L146 201Q172 211 164 216Q158 221 139 209Q171 223 157 228L137 219Q164 230 151 236L134 229L141 240L119 245Z"
        fill={skin}
      />
      <path
        d="M105 225L141 248L116 277Q90 284 80 270Q75 255 105 225Z"
        fill={forest}
      />
      <path d="M110 227L144 243L137 253L101 233Z" fill={sage} />
      <path
        d="M104 247L88 266m18-9-14 15m20-9-9 11"
        stroke={sage}
        strokeWidth="1.3"
      />
      <path
        d="M317 222Q329 181 312 192L291 207Q284 214 293 216L308 206L289 224Q286 233 305 220L295 233Q303 242 322 223Z"
        fill={skin}
      />
      <g transform="translate(312 164)">
        <g className="cat">
          <path
            d="M94 98Q138 121 136 78C133 65 119 69 122 80Q124 95 101 85"
            fill={paper}
          />
          <path
            d="M24 100Q8 57 54 47Q105 44 113 96Q101 115 24 100Z"
            fill={paper}
          />
          <path
            d="M11 35L16 1L38 18Q50 15 59 18L79 0L85 35Q95 76 47 77Q2 76 11 35Z"
            fill={paper}
          />
          <path
            d="M12 31L16 1L38 18L46 17Q37 42 10 42ZM62 16L79 0L85 35Q63 34 62 16Z"
            fill={ink}
          />
          <path
            d="M21 13L19 26L30 21M74 12L67 22L77 25"
            fill={blush}
            stroke="none"
          />
          <path d="M25 46q6-7 11 0m21 0q6-7 11 0M39 56q3 5 8 0q4 6 7 0M25 55L1 51M24 59L1 63M69 56l23-6M70 59l22 4" />
          <path d="M44 52h7l-4 4Z" fill={ink} />
          <path d="M30 76q17 12 42-4" stroke={orange} strokeWidth="5" />
          <circle cx="48" cy="83" r="5" fill="#ffc441" />
          <path
            d="M32 107q-27 5-23-7q2-10 28-4m34 11q-25 5-23-7q3-9 25-3"
            fill={paper}
          />
        </g>
      </g>
      {["#efb4ad", "#273f32", paper].map((c, i) => (
        <g
          key={c}
          transform={
            "translate(" +
            (13 + i * 4) +
            " " +
            (260 - i * 19) +
            ") rotate(" +
            (i === 2 ? -6 : 0) +
            ")"
          }
        >
          <rect width="88" height="19" rx="4" fill={c} />
          <path d="M57 3H88V16H57Q51 11 57 3Z" fill={paper} />
          <path d="M10 9H41" stroke={i === 1 ? paper : ink} />
          <path d="M62 8H86M64 12H86" strokeWidth=".7" />
        </g>
      ))}
      <path d="M45 218L42 181H78L76 218Z" fill={orange} />
      <path d="M78 188Q102 182 92 201L78 205" strokeWidth="4" />
      <path d="M52 169q-8-9 0-15m10 19q-7-9 1-13" stroke={orange} />
      <path
        d="M43 186h9v29h-7Z"
        fill={"url(#" + uid + "hatch)"}
        stroke="none"
      />
      {earned.length > 0 && (
        <g transform="translate(296 4)">
          {badges
            .filter(([code]) => earned.includes(code))
            .map(([code, , , name, Icon], i) => (
              <g
                key={code}
                transform={
                  "translate(" +
                  (i % 5) * 32 +
                  " " +
                  Math.floor(i / 5) * 34 +
                  ")"
                }
              >
                <title>{name}</title>
                <g className="keepsake">
                  <path d="M1 28V5Q13-2 28 5V28Z" fill="#ffd06b" />
                  <Icon x="5" y="6" width="19" height="19" color={ink} />
                </g>
              </g>
            ))}
        </g>
      )}
    </svg>
  );
}
