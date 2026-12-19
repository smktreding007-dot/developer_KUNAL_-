import { useEffect, useRef, type MouseEvent } from 'react';
import {
  LAYER_LABELS,
  LINEUP_TAGS,
  mountScrollEngine,
} from './scrollEngine';

const FLAME_PATH =
  'M6 0c1 3 5 5 5 9.5A5 5 0 0 1 1 9.5C1 7 3 6 3 3.5 4.5 5 4.8 6 5 7 6 5 6.5 3 6 0z';

function Flame({ offsetLeft }: { offsetLeft: string }) {
  return (
    <svg
      className="flame"
      viewBox="0 0 12 16"
      aria-hidden="true"
      style={{ transform: `translateX(calc(-50% - ${offsetLeft}))` }}
    >
      <path d={FLAME_PATH} fill="var(--mus)" />
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 22 12" fill="none" aria-hidden="true">
      <path
        d="M0 6h20M15 1l5 5-5 5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const WHATSAPP_URL =
  'https://wa.me/917745041104?text=' +
  encodeURIComponent('hii, i want to make a website');

const stopNav = (e: MouseEvent<HTMLAnchorElement>) => {
  e.preventDefault();
};

export default function App() {
  const storyRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const plateRef = useRef<HTMLImageElement>(null);

  const s1aRef = useRef<HTMLDivElement>(null);
  const s1bRef = useRef<HTMLDivElement>(null);
  const s2tRef = useRef<HTMLDivElement>(null);
  const s3tRef = useRef<HTMLDivElement>(null);

  const prevRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const dashRef = useRef<HTMLDivElement>(null);
  const dashBtnsRef = useRef<Array<HTMLButtonElement | null>>([]);

  const labRefs = useRef<Array<HTMLDivElement | null>>([]);
  const labLineRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const tagRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    if (
      !storyRef.current ||
      !stageRef.current ||
      !canvasRef.current ||
      !plateRef.current ||
      !s1aRef.current ||
      !s1bRef.current ||
      !s2tRef.current ||
      !s3tRef.current ||
      !prevRef.current ||
      !nextRef.current ||
      !dashRef.current
    ) {
      return;
    }

    const revealEls = Array.from(
      storyRef.current.querySelectorAll<HTMLElement>('.reveal')
    );

    const cleanup = mountScrollEngine({
      story: storyRef.current,
      stage: stageRef.current,
      canvas: canvasRef.current,
      plate: plateRef.current,
      s1a: s1aRef.current,
      s1b: s1bRef.current,
      s2t: s2tRef.current,
      s3t: s3tRef.current,
      prevBtn: prevRef.current,
      nextBtn: nextRef.current,
      dash: dashRef.current,
      dashButtons: dashBtnsRef.current.filter(Boolean) as HTMLButtonElement[],
      labEls: labRefs.current.filter(Boolean) as HTMLElement[],
      labLines: labLineRefs.current.filter(Boolean) as HTMLElement[],
      tagEls: tagRefs.current.filter(Boolean) as HTMLElement[],
      revealEls,
    });

    return cleanup;
  }, []);

  return (
    <>
      <nav id="nav" aria-label="Primary">
        <button
          type="button"
          className="nav-menu"
          aria-label="Open menu"
          onClick={(e) => e.preventDefault()}
        >
          <span />
          <span />
          <span />
        </button>

        <a href="/" className="nav-wm" onClick={stopNav}>
          KU
          <span className="fl-wrap">
            N
            <Flame offsetLeft="0.02em" />
          </span>
          AL
        </a>

        <a href="/" className="nav-logo" onClick={stopNav}>
          DEV
          <span className="fl-wrap">
            E
            <Flame offsetLeft="0.08em" />
          </span>
          LOPED BY{' '}
          <span className="nav-logo-accent">
            KU
            <span className="fl-wrap">
              N
              <Flame offsetLeft="0.02em" />
            </span>
            AL
          </span>
        </a>

        <div className="nav-links">
          <a href="/" onClick={stopNav}>
            BURGERS
          </a>
          <a href="/" onClick={stopNav}>
            SIDES
          </a>
          <a href="/" onClick={stopNav}>
            DRINKS
          </a>
        </div>

        <a
          href={WHATSAPP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="nav-order"
        >
          ORDER NOW
        </a>

        <button
          type="button"
          className="nav-search"
          aria-label="Search"
          onClick={(e) => e.preventDefault()}
        >
          <svg viewBox="0 0 26 26" fill="none" aria-hidden="true">
            <circle cx="10.5" cy="10.5" r="7" stroke="var(--ink)" strokeWidth="1.8" />
            <line
              x1="16"
              y1="16"
              x2="22"
              y2="22"
              stroke="var(--ink)"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </nav>

      <a
        id="chat"
        href={WHATSAPP_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Message Developer KUNAL on WhatsApp"
      >
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M4 5.5h16v10.5H10l-4.5 3.5V16H4z"
            stroke="#17130F"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </a>

      <main id="story" ref={storyRef}>
        <div id="stage" ref={stageRef}>
          <img
            id="plate"
            ref={plateRef}
            alt="Six signature burgers presented in a showcase developed by KUNAL"
            crossOrigin="anonymous"
            referrerPolicy="no-referrer"
          />

          <canvas id="cv" ref={canvasRef} />

          {/* Section 1 UI */}
          <div id="u1" className="ui">
            <div id="s1a" ref={s1aRef}>
              <p className="eb reveal">Developed by KUNAL &mdash; 01</p>
              <h1 className="h reveal">
                Burgers,
                <br />
                stacked one
                <br />
                layer at a time.
              </h1>
              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="btn reveal"
              >
                <span>ORDER NOW</span>
                <ArrowIcon />
              </a>
            </div>

            <div id="s1b" ref={s1bRef}>
              <h2 className="h reveal">
                Smashed
                <br />
                to order.
              </h2>
              <p className="p reveal">
                Fresh beef, real ingredients,
                <br />
                thoughtfully layered and
                <br />
                smash-seared for maximum
                <br />
                flavour in every bite.
              </p>
              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="btn s1b-btn reveal"
              >
                <span>ORDER NOW</span>
                <ArrowIcon />
              </a>
            </div>
          </div>

          {/* Section 2 UI */}
          <div id="u2" className="ui">
            <div id="s2t" ref={s2tRef}>
              <p className="eb">Developed by KUNAL &mdash; 02</p>
              <h2 className="h">Flavour in every layer.</h2>
            </div>

            {LAYER_LABELS.map((lab, i) => (
              <div
                key={lab.text}
                className="lab"
                ref={(el) => {
                  labRefs.current[i] = el;
                }}
              >
                <span
                  className="line"
                  ref={(el) => {
                    labLineRefs.current[i] = el;
                  }}
                />
                <span className="txt">{lab.text}</span>
              </div>
            ))}

            <button
              id="prev"
              type="button"
              className="arrow"
              ref={prevRef}
              aria-label="Previous step"
            >
              <svg viewBox="0 0 26 44" fill="none" aria-hidden="true">
                <path
                  d="M24 2L3 22l21 20"
                  stroke="var(--ink)"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>

            <button
              id="next"
              type="button"
              className="arrow"
              ref={nextRef}
              aria-label="Next step"
            >
              <svg viewBox="0 0 26 44" fill="none" aria-hidden="true">
                <path
                  d="M2 2l21 20L2 42"
                  stroke="var(--ink)"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </div>

          {/* Section 3 UI */}
          <div id="u3" className="ui">
            <div id="s3t" ref={s3tRef}>
              <h2 className="h">
                A burger for
                <br />
                every craving.
              </h2>
              <p className="it">Developed by KUNAL.</p>
              <a href="/" className="btn fill" onClick={stopNav}>
                <span>SEE THE MENU</span>
                <ArrowIcon />
              </a>
            </div>

            {LINEUP_TAGS.map((tag, i) => (
              <div
                key={tag.text}
                className="tag"
                ref={(el) => {
                  tagRefs.current[i] = el;
                }}
              >
                <span className="word">
                  {tag.text}
                  <span className="tick" aria-hidden="true" />
                </span>
              </div>
            ))}
          </div>

          {/* Slider dashes */}
          <div id="dash" ref={dashRef} aria-label="Scroll chapters">
            {[0, 1, 2].map((i) => (
              <button
                key={i}
                type="button"
                className={i === 0 ? 'on' : undefined}
                aria-label={`Jump to section ${i + 1}`}
                ref={(el) => {
                  dashBtnsRef.current[i] = el;
                }}
              />
            ))}
          </div>
        </div>
      </main>
    </>
  );
}
