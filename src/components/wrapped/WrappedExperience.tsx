import { isNative } from '@/lib/platform/platform';
import { WrappedArtwork } from "./WrappedImage";
import {
  useEffect,
  useMemo,
  useContext,
  createContext,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUpRight,
  Leaf,
  Map,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { WrappedPoster } from "./WrappedPoster";
import { WrappedTaxonomyChapter } from "./WrappedTaxonomyChapter";
import { WrappedCommunityChapter } from "./WrappedCommunityChapter";
import { useWrappedDesktopScroll } from "./useWrappedDesktopScroll";
import {
  ReadingChapter,
  ActivityHighlights,
  TasteHighlights,
} from "./ReadingChapter";
import type { WrappedData } from "./wrappedData";
import "./wrapped.css";

gsap.registerPlugin(ScrollTrigger);
const chapters = [
  "Your journey",
  "Your personality",
  "Your genres",
  "Favourite worlds",
  "Kindred spirits",
  "Memory train",
  "Little rituals",
  "Your constellation",
  "Your film poster",
  "Between the panels",
  "One more chapter",
  "Defining moment",
  "The people along the way",
];
const ChapterContext = createContext<number[]>([
  0, 1, 2, 3, 4, 5, 9, 10, 6, 7, 8,
]);
const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const wrappedMedia = (name: string) => `${isNative() ? 'https://tatakai.app' : ''}/wrapped/${name}`;
const picture = (name: string) => `/wrapped/${name}.webp`;
function Scene({
  image,
  children,
  className = "",
  id,
  number,
}: {
  image: string;
  children: ReactNode;
  className?: string;
  id: string;
  number: number;
}) {
  const visible = useContext(ChapterContext);
  const content = (
    <>
      <img
        data-image-original
        className="wr-scenery"
        src={picture(image)}
        alt=""
        loading="lazy"
      />
      <div className="wr-scene-shade" />
      <div className="wr-scene-content">
        <span className="wr-eyebrow">
          Chapter {String(visible.indexOf(number) + 1).padStart(2, "0")} —{" "}
          {chapters[number]}
        </span>
        {children}
      </div>
    </>
  );
  return (
    <section id={id} data-chapter={number} className={`wr-scene ${className}`}>
      {className === "wr-timeline" ? (
        <div className="wr-timeline-stage">{content}</div>
      ) : (
        content
      )}
    </section>
  );
}
function Count({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const obj = { value: 0 };
    const tween = gsap.to(obj, {
      value,
      duration: 1.8,
      ease: "power2.out",
      scrollTrigger: { trigger: ref.current, start: "top 92%", once: true },
      onUpdate: () => {
        if (ref.current)
          ref.current.textContent = Math.round(obj.value).toLocaleString();
      },
    });
    return () => {
      tween.scrollTrigger?.kill();
      tween.kill();
    };
  }, [value]);
  return <span ref={ref}>{value.toLocaleString()}</span>;
}
export function WrappedExperience({
  data,
  retryReading,
  shareControls,
  canvasRef,
  shareUrl,
}: {
  data: WrappedData;
  retryReading?: () => void;
  shareControls?: ReactNode;
  canvasRef?: RefObject<HTMLCanvasElement | null>;
  shareUrl?: string;
}) {
  const visible = useMemo(
    () => [
      ...(data.episodes || (!data.manga.total && !data.novels.total)
        ? [0]
        : []),
      1,
      ...(data.taxonomy || data.genres.length ||
      data.studios.length ||
      data.formats.length ||
      data.highestRated
        ? [2]
        : []),
      ...(data.favourites.length ? [3] : []),
      ...(data.favourites.length ? [11] : []),
      ...(data.characters.length ? [4] : []),
      5,
      ...(data.manga.total || data.manga.state !== "ready" ? [9] : []),
      ...(data.novels.total || data.novels.state !== "ready" ? [10] : []),
      ...(data.episodes ? [6] : []),
      ...(data.community ? [12] : []),
      ...(data.anime || data.manga.total || data.novels.total ? [7] : []),
      8,
    ],
    [
      data.episodes,
      data.favourites.length,
      data.anime,
      data.genres.length,
      data.taxonomy,
      data.studios.length,
      data.formats.length,
      data.highestRated,
      data.characters.length,
      data.manga.total,
      data.manga.state,
      data.novels.total,
      data.novels.state,
      data.community,
    ]
  );
  const chapterKey = visible.join(",");
  const constellationMemories = [
    ...data.favourites,
    ...data.manga.titles,
    ...data.novels.titles,
  ].slice(0, 5);
  const worldCount = data.anime + data.manga.total + data.novels.total;
  const heroStats = data.episodes
    ? [
        { value: data.anime, label: "anime worlds" },
        { value: data.episodes, label: "episodes recorded" },
        { value: data.hours, label: "hours of saved progress" },
      ]
    : [
        { value: data.manga.total, label: "manga worlds" },
        { value: data.novels.total, label: "novel worlds" },
        {
          value: data.manga.completed + data.novels.completed,
          label: "titles marked completed",
        },
      ];
  const heroBeatCount = 3;
  const introPlayed = useRef(false);
  const [heroBeat, setHeroBeat] = useState(0);
  const root = useRef<HTMLDivElement>(null),
    hero = useRef<HTMLElement>(null),
    video = useRef<HTMLVideoElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useWrappedDesktopScroll(root);
  const [chapter, setChapter] = useState(-1),
    [month, setMonth] = useState(0),
    [selected, setSelected] = useState(0);
  const [menu, setMenu] = useState(false),
    [sound, setSound] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [soundError, setSoundError] = useState("");
  const [videoFailed, setVideoFailed] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      setReducedMotion(query.matches);
      if (query.matches) setHeroBeat(0);
    };
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    let active = true;
    void document.fonts.ready.then(() => {
      if (active) ScrollTrigger.refresh();
    });
    return () => {
      active = false;
    };
  }, [data]);
  const peak = data.months.indexOf(Math.max(...data.months));
  const go = (index: number) => {
    if (index === 0 && !visible.includes(0)) index = visible[0];
    document
      .getElementById(index < 0 ? "wrapped-intro" : `wrapped-${index}`)
      ?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
    setMenu(false);
  };
  useEffect(() => {
    const motion = gsap.matchMedia();
    const triggers: ScrollTrigger[] = [];
    motion.add(
      "(prefers-reduced-motion: no-preference)",
      () => {
        if (!introPlayed.current) {
          introPlayed.current = true;
          gsap.from(".wr-title span", {
            yPercent: 120,
            rotate: 3,
            stagger: 0.12,
            duration: 1.6,
            ease: "power3.out",
            delay: 0.15,
          });
        }
        const beatTrigger = ScrollTrigger.create({
          trigger: hero.current,
          start: "top top",
          end: "bottom bottom",
          onUpdate: (self) => {
            const progress = self.progress;
            root.current?.style.setProperty(
              "--hero-progress",
              `${progress * 100}%`
            );
            setHeroBeat(
              Math.min(heroBeatCount - 1, Math.floor(progress * heroBeatCount))
            );
          },
        });
        root.current
          ?.querySelectorAll<HTMLElement>(".wr-scene")
          .forEach((section) => {
            const content =
              section.querySelector<HTMLElement>(".wr-scene-content");
            const scenery = section.querySelector<HTMLElement>(".wr-scenery");
            const sceneProgress = ScrollTrigger.create({
              trigger: section,
              start: "top bottom",
              end: "bottom top",
              scrub: 1.1,
              onUpdate: (self) => {
                section.style.setProperty(
                  "--scene-progress",
                  `${self.progress}`
                );
                section.toggleAttribute(
                  "data-scene-active",
                  self.progress > 0.27 && self.progress < 0.73
                );
              },
            });
            triggers.push(sceneProgress);
            gsap.fromTo(
              scenery,
              { yPercent: -7, scale: 1.12, filter: "blur(3px)" },
              {
                yPercent: 7,
                scale: 1,
                filter: "blur(0px)",
                ease: "none",
                scrollTrigger: {
                  trigger: section,
                  start: "top bottom",
                  end: "bottom top",
                  scrub: 1.15,
                },
              }
            );
            gsap.fromTo(
              section.querySelectorAll(".wr-scene-content > :not(.wr-eyebrow)"),
              { y: 44, opacity: 0, filter: "blur(8px)" },
              {
                y: 0,
                opacity: 1,
                filter: "blur(0px)",
                stagger: 0.06,
                ease: "power2.out",
                scrollTrigger: {
                  trigger: section,
                  start: "top 78%",
                  end: "top 35%",
                  scrub: 1,
                },
              }
            );
            if (content) content.style.setProperty("--scene-depth", "0");
          });
        const timeline = root.current?.querySelector<HTMLElement>("#wrapped-5");
        if (timeline)
          ScrollTrigger.create({
            trigger: timeline,
            start: "top top",
            end: "bottom bottom",
            onUpdate: (self) => {
              const index = Math.min(11, Math.floor(self.progress * 12));
              setMonth(index);
              timeline.style.setProperty(
                "--month-position",
                `${self.progress * 100}%`
              );
              const rail = timeline.querySelector<HTMLElement>(".wr-months");
              const viewport = timeline.querySelector<HTMLElement>(".wr-rail");
              if (rail && viewport)
                gsap.set(rail, {
                  x:
                    -Math.max(0, rail.scrollWidth - viewport.clientWidth) *
                    self.progress,
                });
            },
          });
        return () => beatTrigger.kill();
      },
      root
    );
    root.current
      ?.querySelectorAll<HTMLElement>("[data-chapter]")
      .forEach((section) => {
        triggers.push(
          ScrollTrigger.create({
            trigger: section,
            start: "top 50%",
            end: "bottom 50%",
            onEnter: () => setChapter(Number(section.dataset.chapter)),
            onEnterBack: () => setChapter(Number(section.dataset.chapter)),
          })
        );
      });
    const progress = ScrollTrigger.create({
      trigger: root.current,
      start: "top top",
      end: "bottom bottom",
      onUpdate: (self) =>
        root.current?.style.setProperty(
          "--journey-progress",
          `${self.progress * 100}%`
        ),
    });
    return () => {
      motion.revert();
      triggers.forEach((t) => t.kill());
      progress.kill();
    };
  }, [chapterKey, heroBeatCount]);
  useEffect(() => {
    const el = video.current;
    if (!el || reducedMotion) return;
    let desired = 0,
      frame = 0,
      active = true;
    // Coalesce wheel/touch updates while decoding; the latest scroll position always wins.
    const seek = () => {
      if (
        !active ||
        el.seeking ||
        !Number.isFinite(el.duration) ||
        Math.abs(el.currentTime - desired) < 0.035
      )
        return;
      el.currentTime = Math.min(desired, el.duration - 0.08);
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(seek);
    };
    el.addEventListener("seeked", schedule);
    const trigger = ScrollTrigger.create({
      trigger: hero.current,
      start: "top top",
      end: "bottom bottom",
      onUpdate: (self) => {
        desired = self.progress * (el.duration || 15.9);
        schedule();
      },
    });
    const ready = () => {
      desired = trigger.progress * el.duration;
      schedule();
    };
    el.addEventListener("loadedmetadata", ready);
    el.load();
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      trigger.kill();
      el.removeEventListener("seeked", schedule);
      el.removeEventListener("loadedmetadata", ready);
    };
  }, [reducedMotion]);
  useEffect(
    () => () => {
      if (audio.current) {
        audio.current.onplay = null;
        audio.current.onpause = null;
        audio.current.onerror = null;
      }
      audio.current?.pause();
      audio.current?.removeAttribute("src");
      audio.current?.load();
    },
    []
  );
  async function toggleSound() {
    if (audio.current && !audio.current.paused) {
      audio.current.pause();
      setSound(false);
      return;
    }
    if (!audio.current) {
      const track = new Audio(wrappedMedia("soundtrack.mp3"));
      track.preload = "none";
      track.loop = true;
      track.volume = 0.3;
      track.onplay = () => { setSound(true); setSoundError(""); };
      track.onpause = () => setSound(false);
      track.onerror = () => {
        setSound(false);
        setSoundError("The soundtrack couldn’t load. Tap sound to retry.");
      };
      audio.current = track;
    }
    try {
      if (audio.current.error) audio.current.load();
      await audio.current.play();
    } catch (error) {
      if ((error as Error).name !== "AbortError") {
        setSound(false);
        setSoundError("The soundtrack couldn’t play. Tap sound to retry.");
      }
    }
  }
  function selectMonth(index: number) {
    const target = Math.max(0, Math.min(11, index));
    if (reducedMotion) {
      setMonth(target);
      return;
    }
    const section = document.getElementById("wrapped-5");
    if (!section) return;
    const top = section.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({
      top:
        top +
        (section.offsetHeight - window.innerHeight) *
          (target === 11 ? 1 : (target + 0.25) / 12),
      behavior: "smooth",
    });
  }
  return (
    <ChapterContext.Provider value={visible}>
      <div ref={root} className="wrapped-world">
        <a className="wr-skip" href={`#wrapped-${visible[0]}`}>
          Skip introduction
        </a>
        <header className="wr-nav">
          <a href="/" className="wr-brand" aria-label="Back to Tatakai">
            <Leaf size={23} strokeWidth={1.3} />
            <span>
              tatakai<span className="wr-brand-dot">.</span>
            </span>
          </a>
          <div className="wr-edition">
            A YEAR IN ANOTHER WORLD <span>WRAPPED {data.year}</span>
          </div>
          <div className="wr-nav-actions">
            <button
              onClick={toggleSound}
              aria-pressed={sound}
              aria-label={sound ? "Pause soundtrack" : "Play soundtrack"}
            >
              {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
              <span>Sound {sound ? "on" : "off"}</span>
            </button>
            <button
              className="wr-map-toggle"
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
              aria-label="Open chapter map"
            >
              {menu ? <X size={19} /> : <Map size={19} />}
            </button>
          </div>
        </header>
        {soundError && <p className="wr-sound-error" role="status">{soundError}</p>}
        {menu && (
          <nav className="wr-chapter-menu" aria-label="Chapters">
            <button onClick={() => go(-1)}>
              The beginning <ArrowUpRight size={14} />
            </button>
            {visible.map((id, i) => (
              <button key={id} onClick={() => go(id)}>
                <span>
                  {String(i + 1).padStart(2, "0")} — {chapters[id]}
                </span>
                <ArrowUpRight size={14} />
              </button>
            ))}
          </nav>
        )}
        <main>
          <section
            id="wrapped-intro"
            data-chapter={-1}
            className="wr-hero"
            ref={hero}
          >
            <div className="wr-hero-stage">
              <img
                data-image-original
                className="wr-hero-poster"
                src={picture("hero")}
                alt="An anime lake nestled between green mountains beneath a sunlit sky"
                fetchPriority="high"
              />
              {!videoFailed && !reducedMotion && (
                <video
                  data-image-original
                  ref={video}
                  className="wr-hero-video"
                  muted
                  playsInline
                  preload="metadata"
                  poster={picture("hero")}
                  onError={() => setVideoFailed(true)}
                  aria-hidden="true"
                >
                  <source src={wrappedMedia("journey.mp4")} type="video/mp4" />
                </video>
              )}
              <div className="wr-hero-shade" />
              <div
                className="wr-hero-copy"
                data-active={heroBeat === 0}
                aria-hidden={heroBeat !== 0}
              >
                <p className="wr-eyebrow">EVERY ANIME LEAVES A MEMORY</p>
                <h1 className="wr-title">
                  <span>Your year.</span>
                  <span>
                    Another <i>world.</i>
                  </span>
                </h1>
                <p className="wr-hero-sub">
                  The places you escaped to. The stories you lived.
                  <br />A little journey through everything that made your{" "}
                  {data.year}.
                </p>
                <button
                  className="wr-begin"
                  tabIndex={heroBeat === 0 ? 0 : -1}
                  onClick={() => go(0)}
                >
                  Let’s wander back <ArrowDown size={17} />
                </button>
                <span className="wr-japanese" lang="ja">
                  あなたの一年、あなたの物語。
                </span>
              </div>
              <div
                className="wr-hero-beat wr-hero-numbers"
                data-active={heroBeat === 1}
                aria-hidden={heroBeat !== 1}
              >
                <span className="wr-eyebrow">THE WORLDS YOU MADE TIME FOR</span>
                <h2>
                  A little escape.
                  <br />
                  <i>A life full of stories.</i>
                </h2>
                <div className="wr-stats">
                  {heroStats.map((stat) => (
                    <div key={stat.label}>
                      <strong>{stat.value.toLocaleString()}</strong>
                      <span>{stat.label}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div
                className="wr-hero-beat wr-hero-invitation"
                data-active={heroBeat === heroBeatCount - 1}
                aria-hidden={heroBeat !== heroBeatCount - 1}
              >
                <span className="wr-eyebrow">THIS ONE BELONGS TO YOU</span>
                <h2>
                  {data.name},<br />
                  <i>let’s wander back.</i>
                </h2>
                <p>
                  Across screens, between panels, through pages.
                  <br />
                  Every story left a little of itself in you.
                </p>
                <button
                  className="wr-begin"
                  tabIndex={heroBeat === heroBeatCount - 1 ? 0 : -1}
                  onClick={() => go(0)}
                >
                  Step into your year <ArrowDown size={17} />
                </button>
              </div>
              <div className="wr-hero-footer">
                <span>
                  {data.demo
                    ? "AN ILLUSTRATED DEMO · SAMPLE MEMORIES"
                    : `A STORY FOR ${data.name.toUpperCase()}`}
                </span>
                <button onClick={() => go(0)}>
                  <span>SCROLL TO EXPLORE</span>
                  <span className="wr-scroll-line" />
                </button>
                <span>EST. IN YOUR IMAGINATION</span>
              </div>
              <div className="wr-film-caption">
                A TATAKAI ORIGINAL EXPERIENCE <span>2026</span>
              </div>
            </div>
          </section>
          {visible.includes(0) && (
            <Scene
              image="valley"
              id="wrapped-0"
              number={0}
              className="wr-journey"
            >
              <h2>
                A whole year.
                <br />
                <i>So many lives.</i>
              </h2>
              <p>
                Somewhere between “just one episode”
                <br />
                and the ending you weren’t ready for.
              </p>
              <div className="wr-stats">
                <div>
                  <strong>
                    <Count value={data.episodes} />
                  </strong>
                  <span>episodes lived</span>
                </div>
                <div>
                  <strong>
                    <Count value={data.anime} />
                  </strong>
                  <span>worlds discovered</span>
                </div>
                <div>
                  <strong>
                    <Count value={data.hours} />
                  </strong>
                  <span>hours away</span>
                </div>
              </div>
              <p className="wr-footnote">
                {data.completed.toLocaleString()} completed episodes
                {!data.demo &&
                  " · Hours reflect saved episode progress, not rewatch time."}
              </p>
              <ActivityHighlights data={data} />
            </Scene>
          )}
          <Scene
            image="forest"
            id="wrapped-1"
            number={1}
            className="wr-personality"
          >
            <span className="wr-small-italic">
              If your year had a soul, it would be…
            </span>
            <h2>
              {data.personality.replace("The ", "")}
              <i>
                {data.personality.startsWith("The ") ? "at heart." : "awaits."}
              </i>
            </h2>
            <p>{data.description}</p>
            <button className="wr-text-button" onClick={() => go(8)}>
              Keep this little part of you <ArrowUpRight size={17} />
            </button>
            <div className="wr-fireflies" aria-hidden="true">
              {Array.from({ length: 12 }, (_, i) => (
                <b
                  key={i}
                  style={{
                    left: `${12 + i * 7}%`,
                    top: `${20 + ((i * 19) % 65)}%`,
                    animationDelay: `${i * 0.37}s`,
                  }}
                />
              ))}
            </div>
          </Scene>
          {visible.includes(2) && (
            <Scene image="sky" id="wrapped-2" number={2} className="wr-genres">
              <h2>
                Where your
                <br />
                <i>heart wandered.</i>
              </h2>
              <p>Three ways to escape. A taste entirely your own.</p>
              <WrappedTaxonomyChapter data={data} retry={retryReading} />
              {(data.metadataMatched > 0 || data.highestRated) && <TasteHighlights data={data} />}
            </Scene>
          )}
          {visible.includes(3) && (
            <Scene
              image="coast"
              id="wrapped-3"
              number={3}
              className="wr-favourites"
            >
              <h2>
                The ones that
                <br />
                <i>stayed with you.</i>
              </h2>
              <p>Your most watched worlds. A thousand feelings.</p>
              <div className="wr-memory-gallery">
                {data.favourites.map((anime, i) => (
                  <button
                    className="wr-memory"
                    key={anime.title}
                    onClick={() => {
                      setSelected(i);
                      dialog.current?.showModal();
                    }}
                  >
                    <div className="wr-memory-photo">
                      <WrappedArtwork
                        data-image-original
                        src={anime.image}
                        alt={anime.title}
                        loading="lazy"
                      />
                    </div>
                    <div className="wr-memory-label">
                      <span>0{i + 1}</span>
                      <strong>{anime.title}</strong>
                      <ArrowUpRight size={16} />
                    </div>
                    <small>
                      {anime.episodes}{" "}
                      {data.demo ? "demo visits" : "episodes recorded"}
                    </small>
                  </button>
                ))}
              </div>
              {!data.favourites.length && (
                <a className="wr-text-button" href="/">
                  Find your first favourite world <ArrowUpRight size={17} />
                </a>
              )}
            </Scene>
          )}
          {visible.includes(11) && data.favourites[0] && (
            <section
              id="wrapped-11"
              data-chapter={11}
              className="wr-scene wr-defining-moment"
            >
              <WrappedArtwork
                className="wr-defining-art wr-scenery"
                src={data.favourites[0].image}
                alt={data.favourites[0].title}
                loading="lazy"
              />
              <div className="wr-defining-shade" />
              <div className="wr-scene-content wr-defining-copy">
                <span className="wr-eyebrow">
                  CHAPTER {String(visible.indexOf(11) + 1).padStart(2, "0")} —
                  DEFINING MOMENT
                </span>
                <h2>
                  Some stories
                  <br />
                  stay <i>with you.</i>
                </h2>
                <h3>{data.favourites[0].title}</h3>
                <p>
                  {data.favourites[0].note ||
                    `${data.favourites[0].episodes} episodes recorded. This was the world you returned to most.`}
                </p>
              </div>
              <span className="wr-defining-index">
                01 / {String(data.favourites.length).padStart(2, "0")}
              </span>
            </section>
          )}
          {visible.includes(4) && (
            <Scene
              image="howl"
              id="wrapped-4"
              number={4}
              className="wr-characters"
            >
              <h2>
                Some souls feel
                <br />
                <i>like old friends.</i>
              </h2>
              {data.characters.length ? (
                <div className="wr-character-gallery">
                  {data.characters.map((character) => (
                    <figure key={character.name}>
                      <WrappedArtwork
                        data-image-original
                        src={character.image}
                        alt={character.name}
                        loading="lazy"
                      />
                      <figcaption>
                        <h3>{character.name}</h3>
                        <span>{character.anime}</span>
                      </figcaption>
                    </figure>
                  ))}
                </div>
              ) : (
                <p>
                  Your favourite characters are yours to choose.
                  <br />
                  We won’t guess from your watching history.
                </p>
              )}
            </Scene>
          )}
          <Scene
            image="train"
            id="wrapped-5"
            number={5}
            className="wr-timeline"
          >
            <h2>
              Next stop:
              <br />
              <i>a little memory.</i>
            </h2>
            <p>Twelve stations. One unforgettable year.</p>
            <div className="wr-month-story" aria-live="polite">
              <div className="wr-month-art">
                {data.monthlyHighlights[month] ? (
                  <WrappedArtwork
                    data-image-original
                    key={month}
                    src={data.monthlyHighlights[month]!.image}
                    alt={data.monthlyHighlights[month]!.title}
                  />
                ) : (
                  <img
                    data-image-original
                    src={picture("train")}
                    alt="A quiet railway station"
                  />
                )}
                <span>{String(month + 1).padStart(2, "0")} / 12</span>
              </div>
              <div className="wr-month-detail">
                <strong>{months[month]}</strong>
                <span>
                  {data.months[month]
                    ? `${data.months[month]} episodes recorded`
                    : "No recorded activity. A quiet little station."}
                </span>
                <h3>
                  {data.monthlyHighlights[month]?.title ||
                    "Room for the next story"}
                </h3>
                {month === peak && data.episodes > 0 && (
                  <small>Your busiest chapter of the year</small>
                )}
              </div>
            </div>
            <div
              className="wr-rail"
              onKeyDown={(e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                  e.preventDefault();
                  selectMonth(month + (e.key === "ArrowRight" ? 1 : -1));
                }
              }}
            >
              <span className="wr-train-marker" aria-hidden="true">
                ▰
              </span>
              <div className="wr-months">
                {months.map((name, i) => (
                  <button
                    key={name}
                    aria-pressed={month === i}
                    aria-label={`${name}, ${data.months[i]} episodes`}
                    onClick={() => selectMonth(i)}
                  >
                    <span className="wr-station" />
                    <span>{name.slice(0, 3)}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="wr-month-controls">
              <button
                onClick={() => selectMonth(month - 1)}
                disabled={month === 0}
                aria-label="Previous month"
              >
                ←
              </button>
              <span>
                {reducedMotion
                  ? "Choose a station"
                  : "Scroll to travel through the months"}
              </span>
              <button
                onClick={() => selectMonth(month + 1)}
                disabled={month === 11}
                aria-label="Next month"
              >
                →
              </button>
            </div>
          </Scene>
          {visible.includes(9) && (
            <Scene
              image="manga"
              id="wrapped-9"
              number={9}
              className="wr-reading-scene wr-manga"
            >
              <ReadingChapter
                summary={data.manga}
                novel={false}
                retry={retryReading}
              />
            </Scene>
          )}
          {visible.includes(10) && (
            <Scene
              image="novels"
              id="wrapped-10"
              number={10}
              className="wr-reading-scene wr-novels"
            >
              <ReadingChapter
                summary={data.novels}
                novel
                retry={retryReading}
              />
            </Scene>
          )}
          {visible.includes(6) && (
            <Scene image="room" id="wrapped-6" number={6} className="wr-habits">
              <h2>
                Your own
                <br />
                <i>little rituals.</i>
              </h2>
              <p>The world got quiet. You pressed play.</p>
              <div className="wr-habit-stats">
                <div>
                  <strong>{data.activeHour}</strong>
                  <span>your favourite hour</span>
                </div>
                <div>
                  <strong>{data.activeDay}</strong>
                  <span>your day for another world</span>
                </div>
                <div>
                  <strong>{data.episodes ? months[peak] : "Not yet"}</strong>
                  <span>your most story-filled month</span>
                </div>
              </div>
              <div className="wr-recorded-habits">
                <div>
                  <strong>{data.activeDays}</strong>
                  <span>recorded active days</span>
                </div>
                <div>
                  <strong>{data.longestStreak} days</strong>
                  <span>longest recorded streak</span>
                </div>
                <div>
                  <strong>
                    {data.busiestDate
                      ? new Date(
                          data.busiestDate + "T12:00:00"
                        ).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                        })
                      : "Still to come"}
                  </strong>
                  <span>busiest recorded date</span>
                </div>
              </div>
              <p className="wr-footnote">
                Based on your latest saved episode timestamps, rather than a
                complete session log.
              </p>
            </Scene>
          )}
          {visible.includes(12) && data.community && (
            <WrappedCommunityChapter community={data.community} name={data.name}
              chapterNumber={visible.indexOf(12) + 1} retry={retryReading} />
          )}
          {visible.includes(7) && (
            <Scene
              image="night"
              id="wrapped-7"
              number={7}
              className="wr-constellation"
            >
              <h2>
                Look at all the worlds
                <br />
                <i>you carry with you.</i>
              </h2>
              <p>Each light, a story. Together, a sky that’s only yours.</p>
              <div
                className="wr-star-map"
                aria-label={`${worldCount} titles in your story constellation`}
              >
                {Array.from({ length: Math.min(worldCount, 86) }, (_, i) => (
                  <span
                    className="wr-star"
                    key={i}
                    style={
                      {
                        left: `${4 + ((i * 37.7) % 92)}%`,
                        top: `${5 + ((i * 23.3) % 80)}%`,
                        "--star-delay": `${i * -0.3}s`,
                      } as CSSProperties
                    }
                  />
                ))}
                {constellationMemories.map((anime, i) => (
                  <div
                    className="wr-named-star"
                    key={anime.title}
                    style={{
                      left: `${12 + i * 16}%`,
                      top: `${25 + (i % 2) * 28}%`,
                    }}
                  >
                    <b />
                    <span>{anime.title}</span>
                  </div>
                ))}
                {[0, 1, 2, 3]
                  .slice(0, Math.max(0, constellationMemories.length - 1))
                  .map((i) => (
                    <span
                      key={i}
                      className="wr-star-link"
                      style={{
                        left: `${12 + i * 16}%`,
                        top: `${25 + (i % 2) * 28}%`,
                        transform: `rotate(${i % 2 ? -36 : 36}deg)`,
                      }}
                    />
                  ))}
              </div>
              <span className="wr-small-italic">
                The {data.personality.replace("The ", "")} constellation ·{" "}
                {data.year}
              </span>
            </Scene>
          )}
          <Scene image="hero" id="wrapped-8" number={8} className="wr-finale">
            <p className="wr-small-italic">
              Every episode was a little part of your story.
            </p>
            <h2>
              And what a<br />
              <i>story it was.</i>
            </h2>
            <WrappedPoster
              data={data}
              canvasRef={canvasRef}
              shareUrl={shareUrl}
            />
            {shareControls}
            <button className="wr-text-button" onClick={() => go(-1)}>
              <ArrowLeft size={15} /> Wander through it again
            </button>
            <footer className="wr-endmark">
              <span>Made of stories. Made of you.</span>
              <a href="/">tatakai.</a>
              <span>See you in the next world.</span>
            </footer>
          </Scene>
        </main>
        <div className="wr-progress">
          <button onClick={() => setMenu(!menu)} aria-label="Choose a chapter">
            <span>
              {chapter < 0
                ? "PROLOGUE"
                : `${String(visible.indexOf(chapter) + 1).padStart(
                    2,
                    "0"
                  )} / ${String(visible.length).padStart(2, "0")}`}
            </span>
            <span>
              {chapter < 0
                ? "The beginning of a beautiful story"
                : chapters[chapter]}
            </span>
          </button>
          <div className="wr-progress-track">
            <span />
          </div>
          <span className="wr-progress-note">
            {data.demo ? "DEMO JOURNEY" : "YOUR 2026"}
          </span>
        </div>
        <dialog
          ref={dialog}
          aria-labelledby="wr-memory-title"
          className="wr-dialog"
          onClick={(e) => {
            if (e.target === e.currentTarget) dialog.current?.close();
          }}
        >
          <button
            className="wr-dialog-close"
            aria-label="Close memory"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
          {data.favourites[selected] && (
            <>
              <WrappedArtwork
                data-image-original
                src={data.favourites[selected].image}
                alt={data.favourites[selected].title}
              />
              <span className="wr-eyebrow">
                Memory {String(selected + 1).padStart(2, "0")}
              </span>
              <h2 id="wr-memory-title">{data.favourites[selected].title}</h2>
              <p>
                {data.favourites[selected].note ||
                  `${data.favourites[selected].episodes} episodes recorded in your ${data.year} journey.`}
              </p>
              {data.demo && (
                <small>
                  Illustrative demo memory · not your personal viewing history
                </small>
              )}
            </>
          )}
        </dialog>
      </div>
    </ChapterContext.Provider>
  );
}
