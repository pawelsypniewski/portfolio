/* ============================================================
   STATE
   ============================================================ */
const state = {
  route: "home",
  projectSlug: null,
  newsSlug: null,
  slideIndex: 0,
  sheetOpen: false,
  lang: "pl",
  // Adres w przeglądarce nie pasował do żadnego widoku (strona 404).
  notFound: false,
};

const $  = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));

// Tekst wstawiany do ATRYBUTU w szablonie. Angielskie tytuły aktualności
// zawierają cudzysłowy („"Night Birds" at…"), które bez tego zamykały
// atrybut w połowie i psuły znacznik.
const attr = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/"/g, "&quot;");

/* ============================================================
   PREFERENCES — localStorage persistence
   ============================================================ */
const LS = {
  lang: "ps-portfolio-lang"
};

// O języku decyduje ADRES (/labirynt/ vs /en/labirynt/), nie zapamiętany
// wybór — inaczej polska strona potrafiłaby wyświetlić się po angielsku,
// zaprzeczając własnemu canonical i myląc zarówno Google, jak i człowieka,
// który kliknął w polski link. Zapamiętany wybór zostaje w localStorage
// (przełącznik go zapisuje), ale nie nadpisuje tego, co mówi adres.
function loadPrefs() { /* język ustawia parseRoute() na podstawie adresu */ }

function savePref(key, value) {
  try { localStorage.setItem(key, value); } catch (e) {}
}

/* ============================================================
   ROUTING — prawdziwe adresy (URL ↔ stan widoku)
   Przykłady URL-i:
     /                  → home
     /o-autorze/        → about
     /kontakt/          → contact
     /aktualnosci/      → achievements
     /aktualnosci/offoto-opole-2026/ → newsItem (jedna aktualność)
     /labirynt/         → projekt „Labirynt”

   Każdy z tych adresów to osobny plik wygenerowany przez
   tools/build-pages.js — dzięki temu Google widzi je jako osobne
   strony (wcześniej wszystko żyło pod „/” za znakiem #, którego
   wyszukiwarki nie indeksują).

   ZGODNOŚĆ WSTECZNA: stare linki z hashem (/#/labirynt, /#/about)
   nadal działają — parseRoute() je rozumie, a init() podmienia je
   w pasku adresu na nowy odpowiednik.
   ============================================================ */
const PATH_BY_ROUTE = {
  pl: {
    home:         "/",
    about:        "/o-autorze/",
    contact:      "/kontakt/",
    achievements: "/aktualnosci/",
  },
  en: {
    home:         "/en/",
    about:        "/en/about/",
    contact:      "/en/contact/",
    achievements: "/en/news/",
  },
  cs: {
    home:         "/cs/",
    about:        "/cs/o-autorovi/",
    contact:      "/cs/kontakt/",
    achievements: "/cs/aktuality/",
  },
};
// Wersje językowe i przedrostek adresu każdej z nich. Polska mieszka
// w korzeniu witryny, pozostałe pod własnym katalogiem (/en/, /cs/).
const LANGS = ["pl", "en", "cs"];
const LANG_PREFIX = { pl: "/", en: "/en/", cs: "/cs/" };
const OG_LOCALE = { pl: "pl_PL", en: "en_US", cs: "cs_CZ" };

// Tekst interfejsu w danym języku (data.js → window.I18N). Brakujący klucz
// bierzemy z angielskiego, żeby nigdy nie pokazać pustego miejsca.
function tr(key, L) {
  const lang = L || state.lang;
  const dict = window.I18N[lang] || {};
  return dict[key] != null ? dict[key] : ((window.I18N.en || {})[key] || "");
}

// Liczba prac z właściwą formą: po czesku 1 práce / 2–4 práce / 5+ prací.
function worksLabel(n, L) {
  if (L === "pl") return "prac";
  if (L === "cs") return n >= 1 && n <= 4 ? "práce" : "prací";
  return n === 1 ? "work" : "works";
}
// Ścieżka (bez ukośników na brzegach) → widok i język
const ROUTE_BY_PATH = {
  "o-autorze":   { route: "about",        lang: "pl" },
  "kontakt":     { route: "contact",      lang: "pl" },
  "aktualnosci": { route: "achievements", lang: "pl" },
  "en":          { route: "home",         lang: "en" },
  "en/about":    { route: "about",        lang: "en" },
  "en/contact":  { route: "contact",      lang: "en" },
  "en/news":     { route: "achievements", lang: "en" },
  "cs":             { route: "home",         lang: "cs" },
  "cs/o-autorovi":  { route: "about",        lang: "cs" },
  "cs/kontakt":     { route: "contact",      lang: "cs" },
  "cs/aktuality":   { route: "achievements", lang: "cs" },
};
// Stare hashe → nazwa widoku (PL i EN slug dla osiągnięć — zachowujemy oba)
const ROUTE_BY_HASH = {
  about:        "about",
  contact:      "contact",
  achievements: "achievements",
  osiagniecia:  "achievements",
};

function isProjectSlug(slug) {
  return !!(window.PROJECTS && window.PROJECTS.find(p => p.slug === slug));
}

// Adres pojedynczej aktualności bierze się z pola `id` w content/news/*.json —
// to samo, którego używa tools/build-pages.js przy generowaniu podstrony.
function isNewsSlug(slug) {
  return !!(window.ACHIEVEMENTS && window.ACHIEVEMENTS.find(a => a.id === slug));
}

function findNews(slug) {
  return (window.ACHIEVEMENTS || []).find(a => a.id === slug) || null;
}

// Slug bieżącego widoku — projekty i aktualności trzymają go w osobnych
// polach stanu, a adres i przełącznik języka potrzebują tego jednego.
function currentSlug() {
  if (state.route === "project") return state.projectSlug;
  if (state.route === "newsItem") return state.newsSlug;
  return null;
}

// Nazwa widoku → adres. Używane i przy zmianie URL-a, i przy canonical/OG.
// Adresy projektów mają w obu wersjach ten sam slug — to nazwa własna cyklu,
// a angielskie słowa kluczowe niesie tytuł i opis strony.
function routeToPath(route, slug, lang) {
  const L = lang || state.lang;
  if (route === "project" && slug) return (LANG_PREFIX[L] || "/") + slug + "/";
  // Aktualność mieszka POD listą aktualności — adres pokazuje tę zależność
  // i człowiekowi, i wyszukiwarce (/aktualnosci/ → /aktualnosci/wpis/).
  if (route === "newsItem") {
    const list = (PATH_BY_ROUTE[L] || PATH_BY_ROUTE.pl).achievements;
    return slug ? list + slug + "/" : list;
  }
  return (PATH_BY_ROUTE[L] || PATH_BY_ROUTE.pl)[route] || LANG_PREFIX[L] || "/";
}

// Adres → widok i język. Zwraca null dla ścieżek, których nie znamy
// (np. /google98eb…html) — takie linki zostawiamy przeglądarce.
function routeFromPath(pathname) {
  // „/index.html” to ten sam widok co „/” — GitHub Pages podaje go pod
  // obiema nazwami, a nie chcemy pokazywać przy nim komunikatu 404.
  const seg = (pathname || "/").replace(/^\/+|\/+$/g, "").replace(/\/?index\.html$/, "");
  if (!seg) return { route: "home", lang: "pl" };
  if (ROUTE_BY_PATH[seg]) return Object.assign({}, ROUTE_BY_PATH[seg]);
  // Pojedyncza aktualność — sprawdzamy PRZED projektami, bo ścieżka jest
  // dłuższa (dwa człony) i nie ma szans pomylić się ze slugiem cyklu.
  if (seg.startsWith("aktualnosci/") && isNewsSlug(seg.slice(12))) {
    return { route: "newsItem", slug: seg.slice(12), lang: "pl" };
  }
  if (isProjectSlug(seg)) return { route: "project", slug: seg, lang: "pl" };
  // Pozostałe wersje językowe: /en/…, /cs/… — lista aktualności i cykle.
  for (const L of LANGS) {
    if (L === "pl") continue;
    const prefix = LANG_PREFIX[L].slice(1);          // "en/", "cs/"
    const news = PATH_BY_ROUTE[L].achievements.slice(1); // "en/news/", "cs/aktuality/"
    if (seg.startsWith(news) && isNewsSlug(seg.slice(news.length))) {
      return { route: "newsItem", slug: seg.slice(news.length), lang: L };
    }
    if (seg.startsWith(prefix) && isProjectSlug(seg.slice(prefix.length))) {
      return { route: "project", slug: seg.slice(prefix.length), lang: L };
    }
  }
  return null;
}

function parseRoute() {
  // Stary adres ?lang=en (deklarowany kiedyś w hreflang) — dziś wersja
  // angielska ma własne ścieżki, więc traktujemy go jak link do podmiany.
  let paramLang = null;
  try {
    const v = new URLSearchParams(window.location.search).get("lang");
    if (LANGS.includes(v)) paramLang = v;
  } catch (e) { /* nietypowy URL — ignoruj */ }

  const withLang = (r) => {
    // Adres rozstrzyga o języku. Wyjątek: ?lang= na ścieżce bez przedrostka
    // /en/ — to stary link, więc honorujemy parametr i podmieniamy adres.
    if (paramLang && paramLang !== r.lang) {
      return Object.assign({}, r, { lang: paramLang, legacy: true });
    }
    return r;
  };

  // 1. Ścieżka — nowy, indeksowalny adres
  const fromPath = routeFromPath(window.location.pathname);
  if (fromPath) {
    // Ktoś wszedł na „/” ze starym hashem — obsłuż go niżej, nie jako home
    if (!(fromPath.route === "home" && window.location.hash)) return withLang(fromPath);
  }
  // 2. Stary hash (#/labirynt) — linki sprzed przejścia na prawdziwe adresy
  const hash = (window.location.hash || "").replace(/^#\/?/, "");
  if (hash) {
    const lang = paramLang || "pl";
    if (ROUTE_BY_HASH[hash]) return { route: ROUTE_BY_HASH[hash], lang, legacy: true };
    if (isProjectSlug(hash)) return { route: "project", slug: hash, lang, legacy: true };
  }
  // 3. Adres nie pasuje do niczego — GitHub Pages podał 404.html. Pokazujemy
  //    stronę główną z komunikatem, w języku, na który wskazuje przedrostek
  //    adresu (/en/…, /cs/…).
  if (!fromPath) {
    const m = /^\/(en|cs)(\/|$)/.exec(window.location.pathname);
    return withLang({ route: "home", lang: m ? m[1] : "pl", notFound: true });
  }
  return withLang(fromPath);
}

function writeUrl(route, slug) {
  // Bez ?lang= — o języku mówi sama ścieżka (/en/…), a duplikat adresu
  // z parametrem byłby dla wyszukiwarki osobnym, zbędnym URL-em.
  const target = routeToPath(route, slug);
  if (window.location.pathname !== target || window.location.search || window.location.hash) {
    history.pushState(null, "", target);
  }
}

/* ============================================================
   I18N
   ============================================================ */
/* Zdarzenie do Google Analytics. Przed zgodą w banerze trafia tylko do kolejki
   dataLayer; biblioteka Google (ładowana po „Akceptuj”) wysyła je dopiero wtedy.
   Nazwy zdarzeń: contact_form_sent, photo_view, lang_switch, page_not_found —
   w GA4 → Zdarzenia można oznaczyć je gwiazdką jako kluczowe. */
function track(name, params) {
  if (typeof window.gtag === "function") window.gtag("event", name, params || {});
}

/* Kliknięcia w adres e-mail i numer telefonu. Pomiar zaawansowany GA4 liczy
   tylko linki prowadzące na inne domeny (http/https) — mailto: i tel: pomija,
   a to najważniejsze „kontakty” na stronie fotografa. Jeden nasłuch na całym
   dokumencie obejmuje też linki dorysowywane później przez JavaScript. */
function initContactLinkTracking() {
  document.addEventListener("click", (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a[href^="mailto:"], a[href^="tel:"]') : null;
    if (!a) return;
    const href = a.getAttribute("href") || "";
    track(href.startsWith("tel:") ? "phone_click" : "email_click", {
      link_url: href,
      page_path: window.location.pathname,
    });
  });
}

function applyI18n() {
  document.documentElement.lang = state.lang;
  $$("[data-i18n]").forEach(el => {
    const k = el.getAttribute("data-i18n");
    const dict = window.I18N[state.lang] || {};
    if (dict[k] != null) el.textContent = dict[k];
  });
  // stan przełącznika PL/EN ustawia updateNavLinks() — zależy od adresu,
  // nie od samych tekstów interfejsu
}

/* ============================================================
   HOME — poster grid
   ============================================================ */
/* Zdjęcie, od którego kafel zaczyna. Pole `thumb` ma dziś tylko część cykli,
   więc gdy go brak — bierzemy pierwsze zdjęcie z cyklu. */
function homeCellThumb(p) {
  return p.thumb || (p.images || [])[0] || "";
}

function renderHome() {
  const projs = window.PROJECTS;
  const L = state.lang;

  // POSTER GRID — jedyny układ strony głównej
  $("#homeListPoster").innerHTML = projs.map((p, i) => {
    return `
    <article class="cell c${i+1}" data-slug="${p.slug}" itemscope itemtype="https://schema.org/CreativeWork">
      <div class="title">
        <h2 class="title-text"><a href="${routeToPath("project", p.slug, L)}" itemprop="url"><span itemprop="name">${p.title[L]}</span></a></h2>
        <div class="thumb-frame" role="img" aria-label="${attr(p.title[L])} — ${tr("w.preview", L)}"${homeCellThumb(p) ? ` style="background-image:url('${thumbPath(homeCellThumb(p))}')"` : ""}></div>
      </div>
    </article>
  `;}).join("");

  // Re-randomise the poster thumbnail each time user hovers a cell
  $$(".home-poster .cell").forEach(cell => {
    cell.addEventListener("mouseenter", () => {
      const p = window.PROJECTS.find(x => x.slug === cell.dataset.slug);
      if (!p) return;
      const frame = cell.querySelector(".thumb-frame");
      if (!frame) return;

      // For projects with few images (like danie-dnia), show 3 random thumbnails
      if (p.works <= 4) {
        const shuffled = [...p.images].sort(() => Math.random() - 0.5);
        const selected = shuffled.slice(0, 3);
        frame.innerHTML = selected.map(img =>
          `<div class="thumb-item" style="background-image:url('${img}')"></div>`
        ).join("");
        frame.style.backgroundImage = "";
        const meta = cell.querySelector(".meta");
        if (meta) meta.style.opacity = "0";
        return;
      }

      // Otherwise randomise single image
      const img = p.images[Math.floor(Math.random() * p.images.length)];
      frame.innerHTML = "";
      frame.style.backgroundImage = `url('${img}')`;
    });

    // Reset styles on mouse leave
    cell.addEventListener("mouseleave", () => {
      const meta = cell.querySelector(".meta");
      if (meta) meta.style.opacity = "";
    });
  });

  // Click handlers — kliknięcie w dowolne miejsce kafelka otwiera projekt.
  // Kliknięcie w sam tytuł jest zwykłym linkiem: obsługuje je globalny
  // handler linków wewnętrznych (init), więc tutaj je pomijamy, żeby
  // nawigacja nie wykonała się dwa razy.
  $$(".home-poster .cell").forEach(el => {
    el.onclick = (e) => {
      if (e.target.closest("a")) return;
      navigateProject(el.dataset.slug);
    };
  });

  startHomeRotation();
}

/* ============================================================
   STRONA GŁÓWNA — zdjęcia w kaflach na telefonie
   Na desktopie podgląd wywołuje najechanie kursorem; dotyk najechania nie
   zna, więc kafle były na telefonie samym tekstem. Tutaj kafel pokazuje
   zdjęcia sam: co 1,5 s inne, losowo wybrane z cyklu.

   Rotacja rusza dopiero po pierwszym geście odwiedzającego (dotyk, przewinięcie).
   Powód: podmiana tła jest dla przeglądarki nowym „największym elementem"
   strony, więc rotacja chodząca od pierwszej sekundy przesuwała mierzony
   czas wyświetlenia treści z ~1 s na 3,5 s. Po pierwszym geście pomiar jest
   już zamknięty, a zdjęcia zmieniają się dokładnie tak jak dotąd.
   ============================================================ */
const HOME_ROTATE_MS = 1500;
/* Ile zdjęć z cyklu bierze udział w rotacji. Bez limitu telefon ściągnąłby
   z czasem wszystkie miniatury ze strony głównej (5,4 MB); przy sześciu na
   cykl to najwyżej ~1,7 MB, a losowanie i tak daje przy każdym wejściu
   inny zestaw. */
const HOME_ROTATE_POOL = 6;
let homeRotateTimers = [];
// Zdejmuje nasłuch pierwszego gestu, gdy rotacja jeszcze nie ruszyła.
let homeRotateDisarm = null;

function stopHomeRotation() {
  // setTimeout i setInterval dzielą pulę identyfikatorów, więc jedna lista
  // wystarczy — zbędne wywołanie po prostu nic nie robi.
  homeRotateTimers.forEach(id => { clearTimeout(id); clearInterval(id); });
  homeRotateTimers = [];
  if (homeRotateDisarm) { homeRotateDisarm(); homeRotateDisarm = null; }
  // Warstwa przenikania, która nie zdążyła się dokończyć: przepisujemy jej
  // zdjęcie do ramki i usuwamy, żeby kafel nie wrócił skokiem do starego.
  $$(".home-poster .thumb-fade").forEach(layer => {
    const frame = layer.parentElement;
    if (frame && layer.style.backgroundImage) frame.style.backgroundImage = layer.style.backgroundImage;
    layer.remove();
  });
}

/* Czy kafel jest na ekranie (z zapasem na jeden ruch kciukiem). Mierzymy
   położenie zamiast IntersectionObserver, bo widoki przewijają się we
   własnym panelu, a nie w oknie — obserwator melduje wtedy wszystkie kafle
   jako widoczne i rotacja ściąga zdjęcia dla całej strony naraz. */
function cellOnScreen(cell) {
  const r = cell.getBoundingClientRect();
  return r.bottom > -150 && r.top < window.innerHeight + 150;
}

function shuffled(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function startHomeRotation() {
  stopHomeRotation();
  // Ten sam próg co w stylach: powyżej 720 px zdjęcie pokazuje najechanie.
  if (!window.matchMedia("(max-width: 720px)").matches) return;
  const cells = $$(".home-poster .cell");
  if (!cells.length || !window.PROJECTS) return;

  // Kto prosił o mniej ruchu, dostaje jedno zdjęcie na kafel, bez zmian.
  // Kafel pokazuje już zdjęcie wpisane w kod strony, więc nie ma czego
  // podmieniać — wystarczy nie zaczynać rotacji.
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  // Zaplanowane starty rotacji; odpalamy je po pierwszym geście.
  const starts = [];

  cells.forEach((cell, ci) => {
    const p = window.PROJECTS.find(x => x.slug === cell.dataset.slug);
    const frame = cell.querySelector(".thumb-frame");
    if (!p || !frame || !(p.images || []).length) return;

    // Pierwsze zdjęcie rotacji to TO, KTÓRE KAFEL JUŻ POKAZUJE. Wcześniej
    // rotacja od razu podmieniała je na losowe: telefon ściągał dwa zdjęcia
    // zamiast jednego (siedem kafli, siedem zbędnych pobrań), a to drugie
    // stawało się największym elementem strony i psuło pomiar czasu.
    const current = homeCellThumb(p);
    const rest = shuffled((p.images || []).filter((src) => src !== current));
    const pool = [current, ...rest].filter(Boolean).slice(0, HOME_ROTATE_POOL);
    let i = 0;

    // Zdjęcie podmieniamy dopiero, gdy jest wczytane — inaczej kafel mrugałby
    // pustką na wolnym łączu. Gdyby miniatury zabrakło, zostaje oryginał.
    const setFrame = (full, fade) => {
      const thumb = thumbPath(full);
      const apply = (src) => {
        if (!fade) {
          frame.style.backgroundImage = `url('${src}')`;
          return;
        }
        // Warstwa z nowym zdjęciem przenika nad starym, a po przejściu
        // staje się tłem ramki i znika — bez migotania pustym kaflem.
        const layer = document.createElement("div");
        layer.className = "thumb-fade";
        layer.style.backgroundImage = `url('${src}')`;
        frame.appendChild(layer);
        // Odczyt offsetWidth wymusza przeliczenie stylu, więc przeglądarka
        // zapamiętuje stan wyjściowy (opacity 0) i ma co animować. Świadomie
        // nie ma tu requestAnimationFrame: w karcie w tle klatki nie tykają
        // i zdjęcie nie zmieniłoby się wcale.
        void layer.offsetWidth;
        layer.style.opacity = "1";
        homeRotateTimers.push(setTimeout(() => {
          frame.style.backgroundImage = `url('${src}')`;
          layer.remove();
        }, 460));
      };
      const pre = new Image();
      pre.onload = () => apply(thumb);
      pre.onerror = () => apply(full);
      pre.src = thumb;
    };

    if (pool.length < 2) return;

    // Kafel poza ekranem nie zmienia zdjęcia — nie ma po co ściągać danych
    // za coś, czego nikt nie widzi (i za co płaci pakietem). Zakładki w tle
    // przeglądarka dławi sama; jawne sprawdzanie document.hidden potrafiłoby
    // uciszyć rotację tam, gdzie strona żyje w ramce (webview aplikacji)
    // i cały czas melduje się jako ukryta.
    const step = () => {
      if (!cellOnScreen(cell)) return;
      i = (i + 1) % pool.length;
      setFrame(pool[i], true);
    };

    // Kafle nie przeskakują równo — każdy rusza ułamek sekundy później,
    // więc na ekranie nie ma jednego wspólnego mrugnięcia.
    starts.push(() => {
      homeRotateTimers.push(setTimeout(() => {
        step();
        homeRotateTimers.push(setInterval(step, HOME_ROTATE_MS));
      }, ci * 220));
    });
  });

  if (!starts.length) return;

  // Pierwszy gest: dotyk, przewinięcie, kółko myszy albo klawisz. Nasłuch
  // w fazie przechwytywania, bo przewijanie nie bąbelkuje z paneli w górę.
  const EVENTS = ["pointerdown", "touchstart", "scroll", "wheel", "keydown"];
  const opts = { passive: true, capture: true };
  const begin = () => {
    if (homeRotateDisarm) { homeRotateDisarm(); homeRotateDisarm = null; }
    starts.forEach((run) => run());
  };
  homeRotateDisarm = () => EVENTS.forEach((ev) => window.removeEventListener(ev, begin, opts));
  EVENTS.forEach((ev) => window.addEventListener(ev, begin, opts));
}

/* ============================================================
   PROJECT VIEW
   ============================================================ */
/* ============================================================
   DANIE DNIA — FLIPBOOK (efekt przewracania kartek 3D)
   Desktop: rozkładówka (2 strony), obrót kartki rotateY wokół grzbietu.
   Mobile:  pojedyncza strona, pomijamy puste/czarne strony.
   ============================================================ */
const DanieBook = (function () {
  let data = null;
  let pages = [];
  let mobilePages = [];
  let leaves = 0;
  let cur = 0;          // liczba przewróconych kartek (desktop)
  let mIndex = 0;       // indeks strony (mobile)
  let animating = false;
  let mobile = false;
  let wired = false;
  let mq = null;

  const $b = () => document.getElementById("bookEl");
  const $stage = () => document.querySelector("#pjBook .book-stage");

  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }

  function pageHTML(pg) {
    if (!pg) return `<div class="bpage bpage-blank"></div>`;
    switch (pg.type) {
      case "cover":
        return `<div class="bpage bpage-text">
          <div class="bp-kicker">Książka kucharska</div>
          <div class="bp-covertitle">Danie<br>Dnia</div>
          <div class="bp-author">Paweł Sypniewski</div>
          <div class="bp-year">2025</div>
        </div>`;
      case "title":
        return `<div class="bpage bpage-text">
          <div class="bp-covertitle" style="font-size:clamp(26px,5vw,56px)">Danie<br>Dnia</div>
          <div class="bp-author">Paweł Sypniewski</div>
        </div>`;
      case "colophon":
        return `<div class="bpage bpage-text">
          <div class="bp-colophon">
            <div class="bp-cl-row"><span class="bp-cl-label">Projekt okładki i zdjęcia</span>Paweł Sypniewski</div>
            <div class="bp-cl-row"><span class="bp-cl-label">Korekta</span>Magdalena Chechelska</div>
            <div class="bp-cl-row"><span class="bp-cl-label">Mentoring</span>Michał Łuczak</div>
            <div class="bp-cl-row"><span class="bp-cl-label">Copyright</span>© Paweł Sypniewski</div>
            <div class="bp-cl-row"><span class="bp-cl-label">Wydanie I</span>Nakład 5 sztuk</div>
          </div>
        </div>`;
      case "photo":
        return `<div class="bpage bpage-photo" style="background-image:url('${pg.src}')"></div>`;
      case "blank":
        return `<div class="bpage bpage-blank"></div>`;
      case "recipe":
        return recipeHTML(pg.r);
      case "closing":
        return `<div class="bpage bpage-text">
          <div class="bp-closing">Wszystkie warzywa i owoce wykorzystane w książce zostały przeznaczone przez sklep do wyrzucenia, następnie sfotografowane i zjedzone po uprzednim usunięciu zepsutych fragmentów.</div>
        </div>`;
      case "backcover":
        return `<div class="bpage bpage-text bp-backcover">
          <div class="bp-mark">Danie Dnia</div>
          <div class="bp-year">Paweł Sypniewski · 2025</div>
        </div>`;
      default:
        return `<div class="bpage bpage-blank"></div>`;
    }
  }

  function recipeHTML(r) {
    const L = state.lang;
    const ing = r.ing.map(line => {
      const sub = /:\s*$/.test(line);
      return `<li class="${sub ? "bp-ing-sub" : ""}">${esc(line)}</li>`;
    }).join("");
    return `<div class="bpage bpage-recipe"><div class="bp-fit">
      <div class="bp-section">${esc(r.section[L] || r.section.pl)}</div>
      <div class="bp-recipe-title">${esc(r.title)}</div>
      <div class="bp-rule"></div>
      <div class="bp-ing-h">${tr("book.ing", L)}</div>
      <ul class="bp-ing">${ing}</ul>
      <div class="bp-steps-h">${tr("book.steps", L)}</div>
      <p class="bp-steps">${esc(r.steps)}</p>
    </div></div>`;
  }

  /* ---------- DESKTOP (kartki) ---------- */
  function buildDesktop() {
    const book = $b();
    if (!book) return;
    book.classList.remove("book-mobile");
    const st = $stage();
    if (st) st.classList.remove("single");
    leaves = Math.ceil(pages.length / 2);
    let html = "";
    for (let i = 0; i < leaves; i++) {
      const front = pages[2 * i];
      const back = pages[2 * i + 1];
      html += `<div class="book-leaf" data-leaf="${i}">
        <div class="leaf-face leaf-front">${pageHTML(front)}</div>
        <div class="leaf-face leaf-back">${pageHTML(back)}</div>
      </div>`;
    }
    book.innerHTML = html;
    applyZ();
    setShift(false);
    updateChrome();
    fitRecipes();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitRecipes);
  }

  // Dopasuj tekst przepisu do wysokości strony (jak w PDF — wszystko na 1 stronie).
  // Wspólna skala dla wszystkich przepisów → spójna typografia.
  function fitRecipes() {
    const book = $b();
    if (!book || mobile) return;
    requestAnimationFrame(() => {
      book.querySelectorAll(".bpage-recipe").forEach(pg => {
        const inner = pg.querySelector(".bp-fit");
        if (!inner) return;
        inner.style.transform = "none";
        const avail = pg.clientHeight;
        const need = inner.scrollHeight;
        const scale = need > avail ? (avail / need) : 1;
        inner.style.transform = scale < 1 ? `scale(${scale.toFixed(4)})` : "none";
      });
    });
  }

  function applyZ() {
    const book = $b();
    if (!book) return;
    [...book.children].forEach((leaf, i) => {
      leaf.classList.toggle("turned", i < cur);
      leaf.style.zIndex = i < cur ? i : (leaves - i);
    });
  }

  function setShift(animate) {
    const book = $b();
    if (!book) return;
    if (!animate) book.style.transition = "none";
    let x = "0%";
    if (cur <= 0) x = "-25%";
    else if (cur >= leaves) x = "25%";
    book.style.transform = `translateX(${x})`;
    if (!animate) {
      // wymuś reflow i przywróć transition
      void book.offsetWidth;
      book.style.transition = "";
    }
  }

  // Czas obrotu kartki — musi zgadzać się z `transition` na .book-leaf
  // i z animacją `leaf-shade` w index.html.
  const TURN_MS = 1200;

  function goDesktop(dir) {
    if (animating) return;
    if (dir > 0 && cur >= leaves) return;
    if (dir < 0 && cur <= 0) return;
    animating = true;
    const idx = dir > 0 ? cur : cur - 1;
    const book = $b();
    const leaf = book.children[idx];
    if (leaf) { leaf.style.zIndex = 1000; leaf.classList.add("turning"); }
    if (dir > 0) { if (leaf) leaf.classList.add("turned"); cur++; }
    else { if (leaf) leaf.classList.remove("turned"); cur--; }
    setShift(true);
    updateChrome();
    setTimeout(() => {
      animating = false;
      if (leaf) leaf.classList.remove("turning");
      applyZ();
    }, TURN_MS + 40);
  }

  /* ---------- MOBILE (pojedyncza strona) ---------- */
  function buildMobile() {
    const book = $b();
    if (!book) return;
    book.classList.add("book-mobile");
    const st = $stage();
    if (st) st.classList.add("single");
    mobilePages = pages.filter(p => p.type !== "blank");
    if (mIndex >= mobilePages.length) mIndex = 0;
    book.innerHTML = `<div class="mpage">${pageHTML(mobilePages[mIndex])}</div>`;
    applyMobileSizing();
    updateChrome();
  }

  // Strony tekstowe (przepis/stopka) bywają dłuższe niż format zdjęcia —
  // na mobile pozwalamy im rosnąć w pionie, zamiast przycinać treść.
  function applyMobileSizing() {
    const st = $stage();
    if (!st) return;
    const t = mobilePages[mIndex] ? mobilePages[mIndex].type : "";
    const flowing = (t === "recipe" || t === "colophon");
    st.classList.toggle("flow", flowing);
  }

  function goMobile(dir) {
    if (animating) return;
    const ni = mIndex + dir;
    if (ni < 0 || ni >= mobilePages.length) return;
    animating = true;
    const card = $b().querySelector(".mpage");
    card.style.transition = "transform 340ms cubic-bezier(.45,.05,.25,1)";
    card.style.transform = `rotateY(${dir > 0 ? -90 : 90}deg)`;
    setTimeout(() => {
      mIndex = ni;
      card.innerHTML = pageHTML(mobilePages[mIndex]);
      card.style.transition = "none";
      card.style.transform = `rotateY(${dir > 0 ? 90 : -90}deg)`;
      void card.offsetWidth;
      applyMobileSizing();
      card.style.transition = "transform 340ms cubic-bezier(.45,.05,.25,1)";
      card.style.transform = "rotateY(0deg)";
      updateChrome();
      setTimeout(() => { animating = false; }, 360);
    }, 340);
  }

  /* ---------- wspólne ---------- */
  function go(dir) { mobile ? goMobile(dir) : goDesktop(dir); }

  function updateChrome() {
    const prev = document.getElementById("bookPrev");
    const next = document.getElementById("bookNext");
    const counter = document.getElementById("bookCounter");
    if (mobile) {
      if (prev) prev.disabled = mIndex <= 0;
      if (next) next.disabled = mIndex >= mobilePages.length - 1;
      if (counter) counter.textContent =
        `${String(mIndex + 1).padStart(2, "0")} / ${String(mobilePages.length).padStart(2, "0")}`;
    } else {
      if (prev) prev.disabled = cur <= 0;
      if (next) next.disabled = cur >= leaves;
      if (counter) counter.textContent =
        `${String(cur).padStart(2, "0")} / ${String(leaves).padStart(2, "0")}`;
    }
  }

  function rebuild() {
    mobile = !!(mq && mq.matches);
    if (mobile) buildMobile(); else buildDesktop();
  }

  function wire() {
    if (wired) return;
    wired = true;
    const prev = document.getElementById("bookPrev");
    const next = document.getElementById("bookNext");
    if (prev) prev.addEventListener("click", () => go(-1));
    if (next) next.addEventListener("click", () => go(1));
    mq = window.matchMedia("(max-width: 820px)");
    mq.addEventListener("change", () => { if (!$b()) return; rebuild(); });

    // klik w połowy rozkładówki = przewracanie
    const stage = $stage();
    if (stage) {
      stage.addEventListener("click", (e) => {
        if (e.target.closest(".book-nav")) return;
        const rect = stage.getBoundingClientRect();
        go((e.clientX - rect.left) > rect.width / 2 ? 1 : -1);
      });
      // swipe
      let sx = 0, sy = 0, moved = false;
      stage.addEventListener("touchstart", (e) => {
        const t = e.touches[0]; sx = t.clientX; sy = t.clientY; moved = false;
      }, { passive: true });
      stage.addEventListener("touchmove", (e) => {
        const t = e.touches[0];
        if (Math.abs(t.clientX - sx) > 10 || Math.abs(t.clientY - sy) > 10) moved = true;
      }, { passive: true });
      stage.addEventListener("touchend", (e) => {
        if (!moved) return;
        const t = e.changedTouches[0];
        const dx = t.clientX - sx, dy = t.clientY - sy;
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) go(dx < 0 ? 1 : -1);
      });
    }
  }

  function init(bookData) {
    data = bookData;
    pages = data.pages;
    cur = 0; mIndex = 0; animating = false;
    wire();
    rebuild();
  }

  function destroy() {
    const book = $b();
    if (book) book.innerHTML = "";
  }

  function isActive() {
    const w = document.getElementById("pjBook");
    return w && !w.hidden;
  }

  return { init, destroy, go, isActive };
})();

/* Który cykl jest już narysowany. Zamknięcie lightboxa cofa historię, a to
   przerysowuje widok projektu — bez tej pamięci powrót wyrzucałby zawsze na
   pierwsze zdjęcie i zamykał stykówkę, choć użytkownik nigdzie nie wyszedł. */
let renderedProjectSlug = null;

function renderProject() {
  const p = window.PROJECTS.find(x => x.slug === state.projectSlug);
  if (!p) return;
  const L = state.lang;
  const sameProject = renderedProjectSlug === p.slug;
  renderedProjectSlug = p.slug;

  $("#pjTitle").textContent = p.title[L];
  $("#pjSub").textContent   = `${p.no} / ${p.category[L]}`;
  $("#pjMeta").innerHTML    = `${p.year}<br>${p.place[L]}<br>${p.works} ${worksLabel(p.works, L)}`;
  $("#pjCaption").textContent = p.caption[L];

  const descEl = $("#pjDescription");
  if (p.description && p.description[L]) {
    descEl.innerHTML = p.description[L]
      .split("\n\n")
      .map(par => {
        const cls = par.length < 100 ? ' class="kw"' : "";
        return `<p${cls}>${par.replace(/\n/g, "<br>")}</p>`;
      })
      .join("");
    descEl.hidden = false;
  } else {
    descEl.innerHTML = "";
    descEl.hidden = true;
  }

  // Nawigacja między projektami — prev/next w kolejności PROJECTS
  const idx = window.PROJECTS.findIndex(x => x.slug === p.slug);
  const total = window.PROJECTS.length;
  const prev = window.PROJECTS[(idx - 1 + total) % total];
  const next = window.PROJECTS[(idx + 1) % total];
  const prevBtn = $("#pjProjPrev");
  const nextBtn = $("#pjProjNext");
  if (prevBtn && nextBtn) {
    // Mają już nazwę, więc wracają do drzewa dostępności i pod klawisz Tab.
    [prevBtn, nextBtn].forEach((el) => {
      el.removeAttribute("aria-hidden");
      el.removeAttribute("tabindex");
    });
    // Nazwa linku dla czytnika ekranu = widoczny tekst + ukryty dopisek
    // „poprzedni projekt”. Osobny aria-label („Poprzedni projekt: Labirynt”)
    // nie zawierał widocznego „05 Labirynt” — dla użytkownika sterującego
    // głosem link nazywał się inaczej, niż go widać (Lighthouse to wytyka).
    const prevWord = tr("proj.prevLabel", L).replace(/[:\s]+$/, "");
    const nextWord = tr("proj.nextLabel", L).replace(/[:\s]+$/, "");
    prevBtn.innerHTML = `<span class="pn-arrow">←</span> <span class="pn-label">${prev.no} ${prev.title[L]}</span><span class="sr-only"> — ${prevWord}</span>`;
    prevBtn.setAttribute("href", routeToPath("project", prev.slug));
    prevBtn.removeAttribute("aria-label");
    prevBtn.setAttribute("title", prevWord);
    nextBtn.innerHTML = `<span class="pn-label">${next.no} ${next.title[L]}</span> <span class="pn-arrow">→</span><span class="sr-only"> — ${nextWord}</span>`;
    nextBtn.setAttribute("href", routeToPath("project", next.slug));
    nextBtn.removeAttribute("aria-label");
    nextBtn.setAttribute("title", nextWord);
  }

  // Stykówkę budujemy zawsze — także dla trybu książki, gdzie podejrzenie
  // wszystkich stron naraz przydaje się najbardziej.
  buildSheet(p, L);

  // --- Tryb KSIĄŻKI (flipbook) dla projektów z flagą `book` ---
  const bookWrap = $("#pjBook");
  const stageEl = document.querySelector(".proj-stage");
  const mobileNav = document.querySelector(".proj-mobile-nav");
  const bottomCounter = $("#pjCounter");
  if (p.book && window.DANIE_BOOK) {
    if (stageEl) stageEl.style.display = "none";
    if (mobileNav) mobileNav.style.display = "none";
    if (bottomCounter) bottomCounter.style.visibility = "hidden";
    if (bookWrap) bookWrap.hidden = false;
    DanieBook.init(window.DANIE_BOOK);
    setSheetMode(sameProject && state.sheetOpen);
    return;
  } else {
    if (bookWrap) bookWrap.hidden = true;
    if (stageEl) stageEl.style.display = "";
    if (mobileNav) mobileNav.style.display = "";
    if (bottomCounter) bottomCounter.style.visibility = "";
    DanieBook.destroy();
  }

  // Build track — semantyczny alt + lazy loading dla wydajności / SEO.
  // Telefon dostaje wersję 1200 px (katalog m/), komputer — pełny plik.
  // <picture> z zapytaniem o szerokość ekranu wybiera plik PRZED pobraniem,
  // więc telefon nigdy nie ściąga 2000-pikselowego oryginału.
  const track = $("#pjTrack");
  track.innerHTML = p.images.map((src, i) =>
    `<div class="proj-slide"><picture><source media="${MOBILE_MQ}" srcset="${mobileSrcset(src)}" sizes="100vw"><img src="${src}"${sizeAttrs(src)} alt="${attr(projectPhotoAlt(p, i, L))}" data-index="${i}" loading="${i === 0 ? 'eager' : 'lazy'}" fetchpriority="${i === 0 ? 'high' : 'auto'}" decoding="async"></picture></div>`
  ).join("");

  // Brak wersji 1200 px (zdjęcie dodane bez przebudowy) — po usunięciu
  // <source> przeglądarka sama sięga po pełny plik z atrybutu src.
  $$("#pjTrack picture").forEach(pic => {
    pic.querySelector("img").addEventListener("error", () => {
      const source = pic.querySelector("source");
      if (source) source.remove();
    }, { once: true });
  });

  // Flash mode — wyłącz płynne przesuwanie slajdów dla projektów z lampą błyskową.
  // Slajd ma się PRZEŁĄCZYĆ natychmiast (pod białym mignięciem), nie ślizgać.
  if (p.flashEffect) {
    track.classList.add("flash-mode");
  } else {
    track.classList.remove("flash-mode");
  }

  // Lightbox click
  $$("#pjTrack img").forEach(img => {
    img.onclick = () => openLightbox(parseInt(img.dataset.index, 10));
  });

  if (!sameProject || state.slideIndex >= p.images.length) state.slideIndex = 0;
  updateSlide();
  setSheetMode(sameProject && state.sheetOpen);
}

function updateSlide() {
  const track = $("#pjTrack");
  if (!track) return;
  const total = track.children.length;
  if (!total) return;
  // Cyrkularnie: -1 → total-1, total → 0
  if (state.slideIndex < 0) state.slideIndex = total - 1;
  if (state.slideIndex >= total) state.slideIndex = 0;
  track.style.transform = `translateX(-${state.slideIndex * 100}%)`;
  fitProjectStage();
  preloadNeighbourSlides();
  const counterStr = `${String(state.slideIndex+1).padStart(2,"0")} / ${String(total).padStart(2,"0")}`;
  $("#pjCounter").textContent = counterStr;
  const cm = $("#pjCounterMobile");
  if (cm) cm.textContent = counterStr;
}

/* Sąsiednie zdjęcia ściągamy z wyprzedzeniem. Slajdy poza ekranem mają
   loading="lazy", więc kolejny kadr zaczynał się wczytywać dopiero w chwili
   kliknięcia — przez moment było widać pustą scenę, a że jej wysokość zależy
   teraz od wymiarów zdjęcia, tym bardziej nie ma na co czekać. Pobieramy
   tylko jeden w przód i jeden w tył: tyle, ile realnie zaraz zobaczy. */
function preloadNeighbourSlides() {
  const imgs = $$("#pjTrack img");
  if (imgs.length < 2) return;
  [state.slideIndex + 1, state.slideIndex - 1].forEach(n => {
    const img = imgs[(n + imgs.length) % imgs.length];
    if (!img || img.complete) return;
    // Slajd poza ekranem (loading="lazy") nie ma jeszcze currentSrc, więc
    // wybieramy plik sami — na telefonie wersję 1200 px, nie oryginał.
    const pre = new Image();
    pre.src = img.currentSrc || (window.matchMedia(MOBILE_MQ).matches ? mediumPath(img.src) : img.src);
  });
}

// Pomocnik: gdy slajd wraca do skrajnego (8→1 lub 1→8) — wykonaj instant jump
// bez animacji, żeby user nie widział brzydkiego przewijania przez wszystkie zdjęcia.
function jumpSlideInstant() {
  const track = $("#pjTrack");
  if (!track) return;
  // Projekty z flashEffect i tak mają transition: none (klasa flash-mode)
  if (track.classList.contains("flash-mode")) { updateSlide(); return; }
  const orig = track.style.transition;
  track.style.transition = "none";
  updateSlide();
  // double rAF żeby na pewno reflow się zakończył przed re-enable
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      track.style.transition = orig;
    });
  });
}

/* ============================================================
   WYSOKOŚĆ SCENY — ile miejsca dostaje zdjęcie
   Dwa różne problemy, więc dwa różne rozwiązania.

   Desktop: zdjęcie ograniczała wysokość. Opis cyklu wchodził na pierwszy
   ekran i zabierał go zdjęciu (na 900 px okna: 122 px opisu, 518 px zdjęcia).
   Teraz pierwszy ekran to tytuł + zdjęcie + podpis, a opis zaczyna się pod
   linią zgięcia — zdjęcie rośnie o jedną czwartą.

   Telefon: zdjęcie ograniczała szerokość ekranu, a scena i tak rezerwowała
   60vh, więc kadr poziomy pływał w ~220 px bieli. Teraz scena jest dokładnie
   tak wysoka jak bieżące zdjęcie — pionowe dostaje więcej miejsca, poziome
   nie zostawia pustki, a podpis i opis podchodzą od razu pod zdjęcie.
   ============================================================ */
function fitProjectStage() {
  const stage = document.querySelector(".proj-stage");
  const project = document.querySelector(".project");
  const top = document.querySelector(".proj-top");
  const bottom = document.querySelector(".proj-bottom");
  if (!stage || !project || !top || !bottom) return;
  // Ukryty widok nie ma czego mierzyć (a przeliczanie na zerach ustawiłoby
  // scenę na zero i tak by została). Zerowa szerokość mówi to pewniej niż
  // stan trasy: renderProject biegnie, zanim setRoute ustawi state.route.
  if (!stage.clientWidth) return;

  if (!window.matchMedia("(max-width: 720px)").matches) {
    stage.style.height = "";
    // Jeden piksel zapasu: offsetHeight zaokrągla w górę, więc suma potrafi
    // przekroczyć okno o ułamek i zepchnąć podpis pod krawędź ekranu.
    const free = project.clientHeight - top.offsetHeight - bottom.offsetHeight - 1;
    // Poniżej 320 px oddajemy pole arkuszowi stylów (min-height: 62dvh) —
    // na bardzo niskim oknie sztywne dopasowanie zgniotłoby zdjęcie.
    stage.style.minHeight = free > 320 ? free + "px" : "";
    return;
  }

  stage.style.minHeight = "0px";
  const img = $$("#pjTrack img")[state.slideIndex];
  if (!img) { stage.style.height = ""; return; }

  // Zanim zdjęcie się wczyta, liczymy z atrybutów width/height (wpisuje je
  // generator i renderProject z content/image-sizes.json) — scena od razu ma
  // docelową wysokość i opis pod nią nie przeskakuje. Bez atrybutów (zdjęcie
  // dodane bez przebudowy) czekamy na wczytanie, jak dawniej.
  const iw = img.naturalWidth || Number(img.getAttribute("width")) || 0;
  const ih = img.naturalHeight || Number(img.getAttribute("height")) || 0;
  if (!iw || !ih) {
    img.addEventListener("load", fitProjectStage, { once: true });
    return;
  }

  const slide = img.closest(".proj-slide");
  const cs = getComputedStyle(slide);
  const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
  const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  const availW = stage.clientWidth - padX;
  // Zdjęcie pionowe potrafi być wyższe niż ekran — przycinamy je do 78%
  // wysokości okna, żeby podpis został w zasięgu wzroku bez przewijania.
  const h = Math.min(ih * (availW / iw), window.innerHeight * 0.78);
  stage.style.height = Math.round(h + padY) + "px";
}

/* ============================================================
   STYKÓWKA — wszystkie zdjęcia cyklu naraz
   Widok pojedynczego slajdu pokazuje sekwencję po kolei; stykówka pozwala
   ogarnąć cały cykl jednym spojrzeniem — tak jak papierowa odbitka stykowa
   całej rolki. Kliknięcie klatki otwiera ją w lightboxie i zapamiętuje, na
   której stanął wzrok, więc powrót do widoku pojedynczego trafia w to zdjęcie.
   ============================================================ */
function buildSheet(p, L) {
  const sheet = $("#pjSheet");
  if (!sheet) return;
  const imgs = p.images || [];
  const photoWord = tr("w.photo", L);
  const ofWord = tr("w.of", L);

  sheet.innerHTML = imgs.map((src, i) => {
    const label = `${attr(p.title[L])} — ${photoWord} ${i + 1} ${ofWord} ${imgs.length}`;
    return `<button class="sheet-frame" type="button" data-index="${i}" aria-label="${label}">` +
             `<img src="${attr(thumbPath(src))}" data-full="${attr(src)}" alt="${attr(projectPhotoAlt(p, i, L))}" loading="lazy" decoding="async">` +
             `<span class="sheet-no" aria-hidden="true">${String(i + 1).padStart(2, "0")}</span>` +
           `</button>`;
  }).join("");

  // Brak miniatury (zdjęcie dodane bez przebudowy) — pokaż pełny plik
  $$("#pjSheet img").forEach(img => {
    img.addEventListener("error", () => {
      const full = img.dataset.full;
      img.removeAttribute("srcset");
      if (full && img.getAttribute("src") !== full) img.setAttribute("src", full);
    }, { once: true });
  });

  $$("#pjSheet .sheet-frame").forEach(el => {
    el.onclick = () => {
      const i = parseInt(el.dataset.index, 10);
      state.slideIndex = i;
      openLightbox(i);
    };
  });
}

function setSheetMode(on) {
  const p = window.PROJECTS.find(x => x.slug === state.projectSlug);
  if (!p) return;
  const L = state.lang;
  const hasImages = !!(p.images && p.images.length);
  const isBook = !!(p.book && window.DANIE_BOOK);
  state.sheetOpen = hasImages && !!on;

  const sheet = $("#pjSheet");
  if (sheet) sheet.hidden = !state.sheetOpen;

  // Stykówka zajmuje miejsce galerii: w trybie książki chowamy książkę,
  // w zwykłym — scenę ze slajdem razem z mobilnymi strzałkami.
  if (isBook) {
    const book = $("#pjBook");
    if (book) book.hidden = state.sheetOpen;
  } else {
    const stageEl = document.querySelector(".proj-stage");
    const mobileNav = document.querySelector(".proj-mobile-nav");
    if (stageEl) stageEl.style.display = state.sheetOpen ? "none" : "";
    if (mobileNav) mobileNav.style.display = state.sheetOpen ? "none" : "";
  }

  const btn = $("#pjSheetBtn");
  if (btn) {
    btn.hidden = !hasImages;
    const key = state.sheetOpen ? "proj.single" : "proj.sheet";
    btn.textContent = (window.I18N[L] && window.I18N[L][key]) || btn.textContent;
    btn.setAttribute("aria-pressed", state.sheetOpen ? "true" : "false");
  }

  // Licznik slajdów w stykówce nic nie znaczy — pokazujemy, ile jest zdjęć.
  const counter = $("#pjCounter");
  if (counter) {
    counter.style.visibility = (isBook && !state.sheetOpen) ? "hidden" : "";
    if (state.sheetOpen) counter.textContent = `${p.images.length} ${worksLabel(p.images.length, L)}`;
    else if (!isBook) updateSlide();
  }
}

/* ============================================================
   CAMERA FLASH — efekt lampy błyskowej
   ============================================================ */
function currentProjectHasFlash() {
  const p = window.PROJECTS.find(x => x.slug === state.projectSlug);
  return !!(p && p.flashEffect);
}

function triggerCameraFlash() {
  const flash = document.getElementById("cameraFlash");
  if (!flash) return;
  // Reset animacji żeby zadziałała przy kolejnym wywołaniu
  flash.classList.remove("flash-active");
  void flash.offsetWidth; // wymuszenie reflow
  flash.classList.add("flash-active");
  // Cleanup po animacji
  setTimeout(() => flash.classList.remove("flash-active"), 320);
}

function navProjectPrev() {
  if (currentProjectHasFlash()) triggerCameraFlash();
  const track = $("#pjTrack");
  const total = track ? track.children.length : 0;
  const wrapping = state.slideIndex === 0 && total > 1;
  state.slideIndex--;
  if (wrapping) jumpSlideInstant(); else updateSlide();
}
function navProjectNext() {
  if (currentProjectHasFlash()) triggerCameraFlash();
  const track = $("#pjTrack");
  const total = track ? track.children.length : 0;
  const wrapping = state.slideIndex === total - 1 && total > 1;
  state.slideIndex++;
  if (wrapping) jumpSlideInstant(); else updateSlide();
}

/* ============================================================
   LIGHTBOX — generyczny, przyjmuje dowolny zestaw obrazów
   ============================================================ */
let lbImages = [];          // aktualny zestaw obrazów w lightboxie
let lbAlts = [];            // opisy tych obrazów (alt), równolegle do lbImages
let lbIndex = 0;
let lbHistoryEntry = false; // czy dodaliśmy wpis do history przy otwarciu
let lbWithFlash = false;    // czy nawigacja w tym lightboxie ma triggerować flash

function openLightbox(images, index, opts = {}) {
  // Backward-compat: jeśli pierwszy arg to liczba, użyj projektu z state
  if (typeof images === "number") {
    const p = window.PROJECTS.find(x => x.slug === state.projectSlug);
    if (!p) return;
    const L0 = state.lang;
    opts = {
      flash: !!p.flashEffect,
      item: p.slug,
      alts: p.images.map((_, i) => projectPhotoAlt(p, i, L0)),
    };
    index = images;
    images = p.images;
  }
  if (!Array.isArray(images) || !images.length) return;
  const lb = $("#lightbox");
  const wasOpen = lb.classList.contains("active");
  lbImages = images;
  lbAlts = Array.isArray(opts.alts) ? opts.alts : [];
  lbIndex = Math.max(0, Math.min(index || 0, images.length - 1));
  lbWithFlash = !!opts.flash;
  // Które zdjęcia ludzie powiększają — jedyny sygnał zainteresowania konkretną
  // pracą, jaki strona galerii może dać (poza samym wejściem na cykl).
  if (!wasOpen) track("photo_view", { item: opts.item || "", photo_index: lbIndex + 1, photos: images.length });
  setLightboxImage();
  $("#lbCounter").textContent =
    `${String(lbIndex+1).padStart(2,"0")} / ${String(lbImages.length).padStart(2,"0")}`;
  if (!wasOpen) {
    history.pushState({ lb: true }, "", window.location.href);
    lbHistoryEntry = true;
  }
  lb.classList.add("active");
  document.body.style.overflow = "hidden";

  // Ukryj strzałki jeśli tylko jedno zdjęcie
  const singleImage = lbImages.length <= 1;
  const navPrev = document.getElementById("lbNavPrev");
  const navNext = document.getElementById("lbNavNext");
  if (navPrev) navPrev.style.display = singleImage ? "none" : "";
  if (navNext) navNext.style.display = singleImage ? "none" : "";
}

function closeLightbox() {
  $("#lightbox").classList.remove("active");
  document.body.style.overflow = "";
  if (lbHistoryEntry) {
    lbHistoryEntry = false;
    history.back();
  }
}
/* Przewijanie w lightboxie przesuwa też slajd pod spodem — po zamknięciu
   użytkownik zostaje przy zdjęciu, które ostatnio oglądał, a nie wraca
   na początek cyklu. Aktualności mają własny zestaw zdjęć, więc ich nie dotyczy. */
function syncSlideToLightbox() {
  if (state.route === "project") state.slideIndex = lbIndex;
}

function lbNext() {
  if (!lbImages.length) return;
  if (lbWithFlash) triggerCameraFlash();
  lbIndex = (lbIndex + 1) % lbImages.length;
  syncSlideToLightbox();
  setLightboxImage();
  $("#lbCounter").textContent =
    `${String(lbIndex+1).padStart(2,"0")} / ${String(lbImages.length).padStart(2,"0")}`;
}
function lbPrev() {
  if (!lbImages.length) return;
  if (lbWithFlash) triggerCameraFlash();
  lbIndex = (lbIndex - 1 + lbImages.length) % lbImages.length;
  syncSlideToLightbox();
  setLightboxImage();
  $("#lbCounter").textContent =
    `${String(lbIndex+1).padStart(2,"0")} / ${String(lbImages.length).padStart(2,"0")}`;
}

/* ============================================================
   ABOUT / CONTACT
   ============================================================ */
function renderTextPages() {
  $("#aboutBody").innerHTML   = window.ABOUT[state.lang].body;
  $("#aboutSide").innerHTML   = window.ABOUT[state.lang].side;
  $("#contactBody").innerHTML = window.CONTACT[state.lang].body;
  $("#contactSide").innerHTML = window.CONTACT[state.lang].side;
}

/* ============================================================
   ACHIEVEMENTS / AKTUALNOŚCI — render chronologicznej listy
   Auto-sort: malejąco po dateISO (najnowsze u góry)
   ============================================================ */
/* Aktualności renderujemy dopiero przy pierwszym wejściu w ten widok.
   Zdjęcia w liście są tłem CSS (background-image), a tła nie da się
   ładować leniwie — widok siedzi w DOM z opacity: 0, więc przeglądarka
   uznawała je za widoczne i ściągała komplet od razu. Efekt: samo wejście
   na stronę główną pobierało ~8,5 MB zdjęć, których nikt tam nie widzi. */
/* Ten sam widok obsługuje dwa adresy: listę (/aktualnosci/) i pojedynczy
   wpis (/aktualnosci/wpis/). Zamiast flagi „brudne” trzymamy KLUCZ ostatniego
   renderu — język + to, co ma być pokazane. Dzięki temu przejście z listy na
   wpis (i z powrotem) przerysowuje widok, a powrót na tę samą listę nie. */
let achievementsKey = null;

function achievementsWantedKey() {
  return state.lang + "|" + (state.route === "newsItem" ? state.newsSlug : "*");
}

/* Nagłówek sekcji („Aktualności”) ma w wygenerowanym pliku właściwy poziom:
   na liście jest nagłówkiem głównym (h1), na pozostałych podstronach h2.
   Przy przejściu w obrębie SPA z listy na wpis trzeba go zdegradować — inaczej
   strona miałaby dwa h1 naraz: nazwę sekcji i tytuł wpisu. Pierwotny poziom
   zapamiętujemy, żeby powrót na listę go przywrócił, a nie zgadywał. */
let homeHeadingDemoted = false;

// Zamienia znacznik elementu, zachowując atrybuty i treść.
function retag(el, tag) {
  if (el.tagName.toLowerCase() === tag) return el;
  const next = document.createElement(tag);
  for (const at of Array.from(el.attributes)) next.setAttribute(at.name, at.value);
  next.innerHTML = el.innerHTML;
  el.replaceWith(next);
  return next;
}

function syncNewsHeading(single) {
  // Ukryty nagłówek strony głównej. Wchodząc na wpis z listy prac mielibyśmy
  // go w dokumencie obok tytułu wpisu — dwa h1 naraz. Generator rozwiązuje to
  // tak samo: na podstronach zamienia ten nagłówek na <p>. Przywracamy tylko
  // to, co sami zdegradowaliśmy — na wygenerowanych plikach ma zostać <p>.
  if (single) {
    const home = document.querySelector("h1.sr-only");
    if (home) { retag(home, "p"); homeHeadingDemoted = true; }
  } else if (homeHeadingDemoted) {
    const home = document.querySelector('p.sr-only[data-i18n="home.h1"]');
    if (home) retag(home, "h1");
    homeHeadingDemoted = false;
  }

  const el = document.querySelector(".achievements-page .page-h");
  if (!el) return;
  // Wpis ma własny tytuł jako h1, więc nazwa sekcji schodzi do h2. Na liście
  // nazwa sekcji jest nagłówkiem głównym — chyba że dokument ma już inny h1.
  const innyH1 = $$("h1").some((h) => h !== el && !h.closest("#achievementsList"));
  retag(el, single || innyH1 ? "h2" : "h1");
}

/* Siatki — Aktualności i stykówka cyklu — pokazują kafelki po ok. 235 px,
   więc biorą miniaturę z podkatalogu thumbs/ (600 px, generowane przez
   tools/build-thumbs.js). Pełny plik zostaje dla lightboxa. Gdyby miniatury
   zabrakło — np. zdjęcie dodane bez przebudowy — obsługa błędu przy każdej
   siatce podmienia źródło na oryginał. */
/* Opis zdjęcia z wydarzenia. Wcześniej te obrazy miały puste alt, więc dla
   wyszukiwarki grafiki nie znaczyły nic, a przy nieudanym wczytaniu zostawało
   puste miejsce. Ten sam tekst wpisuje generator do gotowych plików. */
function newsPhotoAlt(a, i, L) {
  // Własny opis z pola `alts` wpisu (jak w cyklach — patrz projectPhotoAlt).
  const own = a.alts && a.alts[L] && a.alts[L][i];
  if (own) return own;
  const ile = (a.images || []).length;
  return `${a.title[L]}, ${a.place[L]} — ${tr("w.photo", L)} ${i + 1} ${tr("w.of", L)} ${ile}`;
}

/* Tytuł strony wpisu. Google ucina tytuły w okolicach 60–70 znaków, więc
   gdy tytuł wpisu z rodzajem wydarzenia byłby za długi, rodzaj odpada —
   ważniejsze, żeby w wyniku wyszukiwania zmieściło się nazwisko autora.
   Ta sama reguła żyje w tools/build-pages.js (newsTitle). */
function newsTitle(a, L) {
  // Własny tytuł z pola `seo` wpisu (jak w cyklach) ma pierwszeństwo.
  const own = a.seo && a.seo[L] && a.seo[L].title;
  if (own) return `${own} · Paweł Sypniewski`;
  const full = `${a.title[L]} — ${a.type[L]} · Paweł Sypniewski`;
  return full.length <= 60 ? full : `${a.title[L]} · Paweł Sypniewski`;
}

function thumbPath(src) {
  const str = String(src || "");
  const i = str.lastIndexOf("/");
  return i < 0 ? str : str.slice(0, i) + "/thumbs" + str.slice(i);
}

// Wersja 1200 px (katalog m/, robi ją tools/build-thumbs.js) — dla telefonu.
// Ten sam próg co w arkuszu stylów: poniżej 720 px strona jest jednokolumnowa.
const MOBILE_MQ = "(max-width: 720px)";
function mediumPath(src) {
  const str = String(src || "");
  const i = str.lastIndexOf("/");
  return i < 0 ? str : str.slice(0, i) + "/m" + str.slice(i);
}
// Wersja 800 px (katalog s/) — dla telefonów o podwójnej gęstości ekranu
// (Pixel, iPhone bez „Pro”): 1200 px było tam o połowę za duże. Przeglądarka
// dobiera z srcset plik najbliższy temu, ile pikseli naprawdę wyświetli.
function smallPath(src) {
  const str = String(src || "");
  const i = str.lastIndexOf("/");
  return i < 0 ? str : str.slice(0, i) + "/s" + str.slice(i);
}
function mobileSrcset(src) {
  return `${smallPath(src)} 800w, ${mediumPath(src)} 1200w`;
}
// Miniatura 320 px (katalog xs/) — kwadraty w siatce Aktualności na telefonie
// mają ~120 px, więc 600-pikselowa miniatura była tam cztery razy za ciężka.
function tinyPath(src) {
  const str = String(src || "");
  const i = str.lastIndexOf("/");
  return i < 0 ? str : str.slice(0, i) + "/xs" + str.slice(i);
}
function newsThumbSrcset(src) {
  return `${tinyPath(src)} 320w, ${thumbPath(src)} 600w`;
}
const NEWS_THUMB_SIZES = "(max-width: 720px) 30vw, 235px";

// Atrybuty width/height z wymiarów oryginału (content/image-sizes.json →
// window.IMAGE_SIZES). Przeglądarka rezerwuje z nich miejsce na zdjęcie, zanim
// je wczyta, więc nic pod spodem nie przeskakuje. Pomniejszone wersje mają te
// same proporcje, a tylko proporcje się tu liczą.
function sizeAttrs(src) {
  const key = String(src || "").replace(/^\//, "");
  const sz = window.IMAGE_SIZES && window.IMAGE_SIZES[key];
  return sz && sz.w && sz.h ? ` width="${sz.w}" height="${sz.h}"` : "";
}

/* Opis zdjęcia cyklu. Własny opis bierzemy z pola `alts` w pliku cyklu
   (content/projects/*.json): { "alts": { "pl": ["…", …], "en": […], "cs": […] } },
   po jednym wpisie na zdjęcie, w kolejności z `images`. Puste pole albo brak
   tablicy = schemat „Tytuł — zdjęcie 3 z 15, rok, kategoria”. Ten sam opis
   wpisuje generator do gotowych plików (tools/build-pages.js). */
function projectPhotoAlt(p, i, L) {
  const own = p.alts && p.alts[L] && p.alts[L][i];
  if (own) return own;
  return `${p.title[L]} — ${tr("w.photo", L)} ${i + 1} ${tr("w.of", L)} ${p.images.length}, ${p.year}, ${p.category[L]}`;
}

// Lightbox na telefonie też dostaje wersję 1200 px — ekran ma 375–430 px
// szerokości, oryginał 2000 px byłby trzykrotnie za duży. Gdy tej wersji
// brakuje (zdjęcie dodane bez przebudowy), wracamy do pełnego pliku.
function setLightboxImage() {
  const img = $("#lbImg");
  const full = lbImages[lbIndex];
  const mobile = window.matchMedia(MOBILE_MQ).matches;
  img.onerror = mobile ? () => { img.onerror = null; img.src = full; } : null;
  img.src = mobile ? mediumPath(full) : full;
  // Powiększone zdjęcie też potrzebuje opisu — bez niego czytnik ekranu
  // mówi w tym miejscu tylko „obraz”.
  img.alt = lbAlts[lbIndex] || "";
}

function ensureAchievements() {
  const key = achievementsWantedKey();
  if (achievementsKey === key) return;
  renderAchievements();
  achievementsKey = key;
}

// Aktualności posortowane od najnowszej — używane i przy liście, i przy
// szukaniu sąsiadów pojedynczego wpisu.
function sortedAchievements() {
  return [...(window.ACHIEVEMENTS || [])].sort((a, b) => {
    const aKey = a.dateISO || (a.year ? a.year + "-00-00" : "0000-00-00");
    const bKey = b.dateISO || (b.year ? b.year + "-00-00" : "0000-00-00");
    return bKey.localeCompare(aKey);
  });
}

function renderAchievements() {
  const list = $("#achievementsList");
  if (!list || !window.ACHIEVEMENTS) return;
  const L = state.lang;
  const single = state.route === "newsItem" ? findNews(state.newsSlug) : null;

  // Na podstronie wpisu pokazujemy tylko jego — inaczej każdy z ośmiu
  // adresów miałby tę samą treść i Google uznałby je za duplikaty.
  const sorted = single ? [single] : sortedAchievements();

  // Trzymaj referencję do posortowanej listy dla click handlera
  window._achievementsSorted = sorted;

  const backLink = single
    ? `<a class="achievement-back" href="${routeToPath("achievements", null, L)}" data-route="achievements">${
        (window.I18N[L] && window.I18N[L]["news.back"]) || "←"
      }</a>`
    : "";

  list.classList.toggle("single-item", !!single);
  syncNewsHeading(!!single);

  list.innerHTML = backLink + sorted.map((a, ai) => {
    const photos = (a.images || []).map((src, i) =>
      `<div class="achievement-photo" data-achievement="${ai}" data-photo="${i}" role="button" tabindex="0" aria-label="${attr(a.title[L])} — ${i+1}"><img src="${attr(thumbPath(src))}" srcset="${attr(newsThumbSrcset(src))}" sizes="${NEWS_THUMB_SIZES}" data-full="${attr(src)}" alt="${attr(newsPhotoAlt(a, i, L))}" loading="lazy" decoding="async"></div>`
    ).join("");
    // Linki — obsługa zarówno pojedynczego `url` jak i tablicy `links`
    let link = "";
    if (a.links && a.links.length) {
      const items = a.links.map(l =>
        `<a class="achievement-link" href="${l.url}" target="_blank" rel="noopener noreferrer">${l.label[L]} →</a>`
      ).join("");
      link = `<div class="achievement-links">${items}</div>`;
    } else if (a.url) {
      const fallback = tr("news.more", L);
      link = `<a class="achievement-link" href="${a.url}" target="_blank" rel="noopener noreferrer">${fallback}</a>`;
    }
    // Data wyświetlana — preferuj `date` (string PL/EN), fallback do `year`
    const displayDate = a.date ? a.date[L] : (a.year || "");
    const addressBlock = a.address ? `<div class="achievement-address">${a.address[L]}</div>` : "";

    // Na liście tytuł jest linkiem do własnej podstrony wpisu — to jedyna
    // droga, którą wyszukiwarka może do niej dojść. Na samej podstronie
    // tytuł jest nagłówkiem głównym (h1), więc linku już nie ma.
    const href = a.id ? routeToPath("newsItem", a.id, L) : null;
    const titleTag = single
      ? `<h1 class="achievement-title">${a.title[L]}</h1>`
      : `<h2 class="achievement-title">${
          href ? `<a href="${href}">${a.title[L]}</a>` : a.title[L]
        }</h2>`;

    // Bez znaczników microdata: wydarzenie opisuje komplet JSON-LD wpisany
    // w <head> przez tools/build-pages.js. Dwa opisy tego samego zdarzenia
    // Google liczy jako dwa wydarzenia i zgłasza braki w tym uboższym.
    return `
      <article class="achievement${single ? " single" : ""}">
        <div class="achievement-meta">
          <span class="date">${displayDate}</span>
          <span class="type">${a.type[L]}</span>
        </div>
        <div class="achievement-content">
          ${titleTag}
          <div class="achievement-place">${a.place[L]}</div>
          ${addressBlock}
          <p class="achievement-desc">${a.description[L]}</p>
          ${photos ? `<div class="achievement-photos">${photos}</div>` : ""}
          ${link}
        </div>
      </article>
    `;
  }).join("");

  // Brak miniatury (nowe zdjęcie bez przebudowy) — pokaż pełny plik
  $$(".achievement-photo img").forEach(img => {
    img.addEventListener("error", () => {
      const full = img.dataset.full;
      img.removeAttribute("srcset");
      if (full && img.getAttribute("src") !== full) img.setAttribute("src", full);
    }, { once: true });
  });

  // Click handlers — otwieranie lightboxa z konkretnym zestawem zdjęć
  $$(".achievement-photo").forEach(el => {
    el.onclick = () => {
      const ai = parseInt(el.dataset.achievement, 10);
      const pi = parseInt(el.dataset.photo, 10);
      const a = (window._achievementsSorted || window.ACHIEVEMENTS)[ai];
      if (!a) return;
      openLightbox(a.images, pi, {
        flash: false,
        item: a.id || "",
        alts: (a.images || []).map((_, i) => newsPhotoAlt(a, i, state.lang)),
      });
    };
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        el.click();
      }
    });
  });
}

/* ============================================================
   FORMULARZ KONTAKTOWY
   Strona jest statyczna (GitHub Pages), więc sama nie wyśle maila —
   przeglądarka tego nie potrafi. Robi to skrypt Google Apps Script na koncie
   autora: odbiera zgłoszenie i wysyła je na jego własną skrzynkę Gmail.
   Żaden nowy podmiot nie wchodzi w grę — Google i tak obsługuje tę pocztę —
   i nic nie jest przechowywane poza samą skrzynką. Kod skryptu wraz
   z instrukcją wdrożenia leży w tools/kontakt-apps-script.gs.

   Wysyłamy fetchem, a nie zwykłym submitem: piszący zostaje na stronie
   i widzi potwierdzenie tam, gdzie pisał, a reguła CSP form-action zostaje
   zawężona do 'self'.
   ============================================================ */
/* ▼▼▼ TUTAJ WKLEJ ADRES SWOJEGO SKRYPTU ▼▼▼
   Adres kończący się na /exec, ze wdrożenia Google Apps Script — instrukcja
   krok po kroku jest w pliku tools/kontakt-apps-script.gs. Dopóki stoi tu
   napis zastępczy, formularz w ogóle się nie pokazuje. */
const KONTAKT_ENDPOINT = "https://script.google.com/macros/s/AKfycby_yA-T26QhJX86XLTkw5WjKpk9dFPQ-MWm3a2iarryY4sLjKzjjwXlcquaw9Lr0m1r1Q/exec";
/* ▲▲▲ powyżej ▲▲▲ */

function initContactForm() {
  const form = $("#contactForm");
  if (!form) return;

  // Lepiej nie pokazać formularza wcale, niż pokazać taki, który nie ma dokąd
  // wysłać. Adres e-mail obok działa niezależnie od tego.
  if (!/^https:\/\/script\.google\.com\//.test(KONTAKT_ENDPOINT)) {
    form.hidden = true;
    console.warn("Formularz kontaktowy ukryty: w app.js nie ma jeszcze adresu Apps Script (KONTAKT_ENDPOINT).");
    return;
  }
  form.hidden = false;

  const status = $("#cfStatus");
  const submit = form.querySelector(".cf-submit");
  const say = (cls, key) => {
    status.className = "cf-status" + (cls ? " " + cls : "");
    status.textContent = (window.I18N[state.lang] && window.I18N[state.lang][key]) || "";
  };

  // Gdy walidacja natywna nie przechodzi, zdarzenie "submit" nie leci wcale —
  // leci "invalid", i tylko tu można zapalić czerwone ramki. Nie bąbelkuje,
  // więc słuchamy w fazie przechwytywania.
  form.addEventListener("invalid", () => form.classList.add("tried"), true);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    form.classList.add("tried");
    if (!form.reportValidity()) return;

    submit.disabled = true;
    say("", "form.sending");

    const data = Object.fromEntries(new FormData(form).entries());
    // Wiadomo, w jakim języku ktoś pisał — po polsku czy po angielsku.
    data.language = state.lang;
    // Skrypt odrzuca zgłoszenia spoza znanych adresów, gdyby ktoś podpiął
    // nasz punkt końcowy pod własny formularz.
    data.origin = window.location.origin;

    try {
      const res = await fetch(KONTAKT_ENDPOINT, {
        method: "POST",
        // Celowo text/plain, a nie application/json: przy JSON przeglądarka
        // wysyła najpierw zapytanie OPTIONS, którego Apps Script nie obsługuje
        // i wysyłka kończy się błędem CORS. Treścią i tak jest JSON.
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(data)
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok || !out.success) throw new Error(out.message || ("HTTP " + res.status));
      // Czyścimy dopiero po sukcesie — przy błędzie nikt nie traci tekstu,
      // który przed chwilą napisał.
      form.reset();
      form.classList.remove("tried");
      say("ok", "form.ok");
      track("contact_form_sent", { language: state.lang });
    } catch (err) {
      console.warn("Formularz kontaktowy:", err);
      say("err", "form.err");
    } finally {
      submit.disabled = false;
    }
  });
}

/* ============================================================
   ROUTING + DYNAMIC SEO META
   ============================================================ */
const BASE_URL = "https://pawelsypniewski.pl";

/* Komunikat „nie znaleziono strony”. GitHub Pages przy nieznanym adresie
   podaje 404.html, czyli kopię strony głównej — bez tego odwiedzający
   widział listę prac i nie wiedział, że link był zepsuty. Pasek siedzi
   w szablonie ukryty; odsłaniamy go tylko na stronie głównej, gdy adres
   w przeglądarce nie pasuje do żadnego widoku. */
function renderNotFound() {
  const show = !!(state.notFound && state.route === "home");
  let note = $("#notFoundNote");
  // Komunikat jest w kodzie wyłącznie w 404.html (wstawia go generator).
  // Zwykłe podstrony go nie mają — gdyby jednak był potrzebny, budujemy go tu.
  if (!note) {
    if (!show) return;
    const anchor = document.querySelector("#view-home .home-topline");
    if (!anchor) return;
    note = document.createElement("div");
    note.className = "home-notfound";
    note.id = "notFoundNote";
    note.setAttribute("role", "status");
    note.innerHTML = '<strong data-i18n="notfound.h"></strong> <span data-i18n="notfound.text"></span>';
    anchor.parentNode.insertBefore(note, anchor);
    applyI18n();
  }
  note.hidden = !show;
}

function updateSEO(route) {
  const L = state.lang;
  let title, desc, url;

  if (route === "project" && state.projectSlug) {
    const p = window.PROJECTS.find(x => x.slug === state.projectSlug);
    if (p) {
      // Te same teksty, co w wygenerowanym pliku (pole `seo` w treści cyklu) —
      // inaczej po przejściu między widokami tytuł strony różniłby się od tego,
      // który widzi wyszukiwarka w kodzie źródłowym.
      const seo = (p.seo && p.seo[L]) || {};
      title = seo.title
        ? `${seo.title} · Paweł Sypniewski`
        : `${p.title[L]} — ${p.year} · Paweł Sypniewski`;
      const seoSrc = seo.description
        ? seo.description
        : ((p.description && p.description[L])
            ? p.description[L].replace(/\s+/g, " ").trim()
            : p.caption[L]);
      desc  = seoSrc.length > 160 ? seoSrc.substring(0, 157).trimEnd() + "…" : seoSrc;
      url   = BASE_URL + routeToPath("project", p.slug);
    }
  } else if (route === "about") {
    title = tr("seo.about.title", L);
    desc  = tr("seo.about.desc", L);
    url   = BASE_URL + routeToPath("about");
  } else if (route === "newsItem" && state.newsSlug) {
    const a = findNews(state.newsSlug);
    if (a) {
      title = newsTitle(a, L);
      const src = String(
        (a.seo && a.seo[L] && a.seo[L].description) || (a.description && a.description[L]) || ""
      ).replace(/\s+/g, " ").trim();
      desc = src.length > 160 ? src.substring(0, 157).trimEnd() + "…" : src;
      url = BASE_URL + routeToPath("newsItem", a.id);
    }
  } else if (route === "achievements") {
    title = tr("seo.achievements.title", L);
    desc  = tr("seo.achievements.desc", L);
    url   = BASE_URL + routeToPath("achievements");
  } else if (route === "contact") {
    title = tr("seo.contact.title", L);
    desc  = tr("seo.contact.desc", L);
    url   = BASE_URL + routeToPath("contact");
  } else if (state.notFound) {
    // Strona 404: tytuł mówi, co się stało, zamiast udawać stronę główną.
    title = tr("notfound.title", L) || document.title;
    desc  = tr("notfound.desc", L);
    url   = BASE_URL + routeToPath("home");
  } else {
    title = tr("seo.home.title", L);
    desc  = tr("seo.home.desc", L);
    url   = BASE_URL + routeToPath("home");
  }

  if (title) document.title = title;
  const setMeta = (sel, val) => { const el = document.querySelector(sel); if (el && val) el.setAttribute("content", val); };
  setMeta('meta[name="description"]', desc);
  setMeta('meta[property="og:title"]', title);
  setMeta('meta[property="og:description"]', desc);
  setMeta('meta[property="og:url"]', url);
  setMeta('meta[name="twitter:title"]', title);
  setMeta('meta[name="twitter:description"]', desc);
  // canonical do bieżącego widoku
  const canonical = document.querySelector('link[rel="canonical"]');
  if (canonical && url) canonical.setAttribute("href", url);

  // Wersja językowa strony — dla Facebooka/LinkedIna i dla wyszukiwarek
  setMeta('meta[property="og:locale"]', OG_LOCALE[L]);
  // Tagi og:locale:alternate są dwa (po jednym na każdą pozostałą wersję).
  const others = LANGS.filter((l) => l !== L);
  $$('meta[property="og:locale:alternate"]').forEach((el, i) => {
    if (others[i]) el.setAttribute("content", OG_LOCALE[others[i]]);
  });
  const contentLang = document.querySelector('meta[http-equiv="content-language"]');
  if (contentLang) contentLang.setAttribute("content", L);

  // hreflang — adresy siostrzane bieżącego widoku we wszystkich językach
  const setAlt = (lang, href) => {
    const el = document.querySelector(`link[rel="alternate"][hreflang="${lang}"]`);
    if (el) el.setAttribute("href", href);
  };
  for (const l of LANGS) setAlt(l, BASE_URL + routeToPath(route, currentSlug(), l));
  setAlt("x-default", BASE_URL + routeToPath(route, currentSlug(), "pl"));

  // Google Analytics 4 — virtual page_view dla SPA. Strona 404 raportuje swój
  // prawdziwy adres (ten, którego nie było), a nie stronę główną — inaczej
  // każde wejście w zły link liczyło się jako odsłona „/”.
  const seen = state.notFound ? window.location.href : url;
  if (typeof window.gtag === "function" && seen) {
    window.gtag('event', 'page_view', {
      page_title: title,
      page_location: seen,
      page_path: seen.replace(/^https?:\/\/[^/]+/, "") || "/"
    });
  }
}

/* ============================================================
   PRZEWIJANIE PANELU WIDOKU
   Dokument stoi w miejscu — .main ma overflow: hidden, a przewija się
   panel wewnątrz aktywnego widoku. Wynikały z tego dwa braki:
   1) kółko myszy / gest trackpada nad lewą kolumną (300 px, jedna piąta
      ekranu na 13") albo nad marginesem layoutu nie miały czego
      przewijać — przekazujemy scroll do panelu;
   2) panel bez tabindex nie przyjmuje fokusu, więc Spacja i PageDown
      nic nie robiły — nadajemy tabindex, gdy panel faktycznie przewija
      (WCAG 2.1.1: obszar przewijalny musi być dostępny z klawiatury).
   ============================================================ */
const SCROLL_PANE = ".text-page, .achievements-page, .project";

function activePane() {
  const view = document.querySelector(".view.active");
  if (!view) return null;
  const pane = view.querySelector(SCROLL_PANE);
  if (!pane) return null;
  return pane.scrollHeight > pane.clientHeight + 1 ? pane : null;
}

function syncPaneFocusability() {
  $$(SCROLL_PANE).forEach(pane => {
    const view = pane.closest(".view");
    const scrolls = pane.scrollHeight > pane.clientHeight + 1;
    if (scrolls && view && view.classList.contains("active")) {
      pane.setAttribute("tabindex", "0");
    } else {
      pane.removeAttribute("tabindex");
    }
  });
}

// Panel zaczyna się przewijać dopiero, gdy dorośnie treść — opis projektu
// renderuje się po zmianie widoku, a zdjęcia dociągają się jeszcze później.
// Pojedyncze sprawdzenie po przełączeniu widoku trafiało w moment, gdy panel
// jeszcze się mieścił, więc pilnujemy tego obserwatorem rozmiaru.
let paneObserver = null;

function watchPanes() {
  if (!("ResizeObserver" in window)) return;
  if (paneObserver) paneObserver.disconnect();
  else paneObserver = new ResizeObserver(() => { syncPaneFocusability(); fitProjectStage(); });
  $$(SCROLL_PANE).forEach(pane => {
    paneObserver.observe(pane);
    Array.from(pane.children).forEach(child => paneObserver.observe(child));
  });
}

function initPaneScroll() {
  document.addEventListener("wheel", (e) => {
    if (e.ctrlKey) return;                                    // pinch-zoom
    if (e.target.closest(SCROLL_PANE)) return;                // panel radzi sobie sam
    if (e.target.closest(".nav-preview, .lightbox")) return;  // mają własny scroll
    const pane = activePane();
    if (!pane) return;
    // deltaMode 1 = jednostką są linie (część myszy poza macOS)
    pane.scrollTop += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    e.preventDefault();
  }, { passive: false });

  window.addEventListener("resize", syncPaneFocusability);
  window.addEventListener("load", syncPaneFocusability);
  watchPanes();
}

// Nazwa widoku → id sekcji w HTML. Zwykle to po prostu „view-” + nazwa;
// wyjątkiem jest pojedyncza aktualność, która mieszka w tej samej sekcji
// co lista — różni je tylko to, co renderAchievements w niej narysuje.
const VIEW_BY_ROUTE = { newsItem: "view-achievements" };

function setRoute(route, opts = {}) {
  state.route = route;
  if (route !== "newsItem") state.newsSlug = null;
  if (route === "achievements" || route === "newsItem") ensureAchievements();
  $$(".view").forEach(v => v.classList.remove("active"));
  const id = VIEW_BY_ROUTE[route] || `view-${route}`;
  const el = document.getElementById(id);
  if (el) el.classList.add("active");

  // sidebar active state
  $$(".sidenav a").forEach(a => {
    const r = a.dataset.route;
    a.classList.toggle("active",
      r === route ||
      (route === "project" && r === "home") ||
      (route === "newsItem" && r === "achievements"));
  });

  // Nawigacja z poziomu strony (klik w menu) kończy stan „nie znaleziono” —
  // pierwsze wejście i popstate (skipUrl) ustawiają go same, z adresu.
  if (!opts.skipUrl) state.notFound = false;
  renderNotFound();

  // SEO: dynamic title/description per view
  updateSEO(route);
  updateNavLinks();

  // URL sync — chyba że woła nas popstate (back/forward)
  if (!opts.skipUrl) {
    writeUrl(route, currentSlug());
  }

  // Scroll do góry przy zmianie widoku (poprawia UX na mobile po przewinięciu)
  if (!opts.skipScroll) {
    window.scrollTo({ top: 0, behavior: "instant" });
    const main = document.querySelector(".main");
    if (main) main.scrollTop = 0;
    // Widoki przewijają się wewnętrznie (opis pod galerią, długa lista
    // aktualności) — przy zmianie widoku wracamy na górę każdego panelu
    $$(SCROLL_PANE).forEach(pane => { pane.scrollTop = 0; });
  }

  // Panel przewijalny musi przyjmować fokus. Synchronicznie, nie w
  // requestAnimationFrame — rAF nie odpala się w karcie otwartej w tle
  // (Cmd+klik), więc panel zostawałby bez tabindex aż do zmiany rozmiaru.
  // Treść widoku jest już wyrenderowana, bo renderProject/ensureAchievements
  // biegną przed tym miejscem; to, co dorasta później (zdjęcia), łapie
  // obserwator rozmiaru.
  watchPanes();
  syncPaneFocusability();

  // Dopiero tutaj widok jest widoczny i ma zmierzone wysokości — wcześniej,
  // w renderProject, scena bywa jeszcze schowana i nie da się jej dopasować.
  if (route === "project") fitProjectStage();
}

function navigateProject(slug, opts = {}) {
  state.projectSlug = slug;
  renderProject();
  setRoute("project", opts);
}

function navigateNews(slug, opts = {}) {
  state.newsSlug = slug;
  setRoute("newsItem", opts);
}

// Przerysowanie całej strony w danym języku — bez ruszania adresu.
function applyLang(lang) {
  state.lang = lang;
  document.documentElement.lang = lang;
  applyI18n();
  renderHome();
  renderTextPages();
  if (state.route === "achievements" || state.route === "newsItem") ensureAchievements();
  if (state.route === "project") renderProject();
  savePref(LS.lang, lang);
}

// Zmiana języka to przejście pod adres siostrzany (/labirynt/ ↔ /en/labirynt/),
// a nie przełącznik w miejscu: każda wersja językowa ma własny, indeksowalny
// adres i własny canonical.
function setLang(lang) {
  if (!LANGS.includes(lang)) return;
  if (lang === state.lang) return;
  track("lang_switch", { from: state.lang, to: lang });
  applyLang(lang);
  setRoute(state.route, { skipScroll: true });
}

// Menu i przełącznik PL/EN to prawdziwe linki, a ich adresy zależą od tego,
// gdzie jesteśmy i w jakim języku — odświeżamy je przy każdej zmianie widoku.
// Bez tego po przełączeniu na angielski menu wciąż prowadziłoby na polskie
// adresy i jedno kliknięcie cofałoby język z powrotem.
function updateNavLinks() {
  $$("[data-lang]").forEach(el => {
    const l = el.dataset.lang;
    el.setAttribute("href", routeToPath(state.route, currentSlug(), l));
    el.setAttribute("hreflang", l);
    el.classList.toggle("active", l === state.lang);
  });
  $$("a[data-route]").forEach(el => {
    const r = el.dataset.route;
    if (PATH_BY_ROUTE[state.lang] && PATH_BY_ROUTE[state.lang][r]) {
      el.setAttribute("href", routeToPath(r, null, state.lang));
    }
  });
}

/* ============================================================
   INIT + WIRING
   ============================================================ */
function init() {
  // Linki wewnętrzne — jeden handler dla całej strony.
  // Wszystkie odnośniki (menu, kafelki projektów, linki w wygenerowanych
  // podstronach) są prawdziwymi <a href="/…">, więc Google potrafi po nich
  // wejść. Dla użytkownika przechwytujemy kliknięcie i przełączamy widok
  // bez przeładowania strony — tak jak działało to wcześniej na hashu.
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;  // otwarcie w nowej karcie
    const a = e.target.closest("a[href]");
    if (!a || a.target === "_blank" || a.hasAttribute("download")) return;

    const url = new URL(a.getAttribute("href"), window.location.href);
    if (url.origin !== window.location.origin) return;             // link na zewnątrz

    const parsed = routeFromPath(url.pathname);
    if (!parsed) return;      // nieznana ścieżka — niech przeglądarka zrobi swoje

    e.preventDefault();
    // Link może prowadzić do innej wersji językowej (przełącznik PL/EN)
    if (parsed.lang && parsed.lang !== state.lang) applyLang(parsed.lang);
    if (parsed.route === "project") navigateProject(parsed.slug);
    else if (parsed.route === "newsItem") navigateNews(parsed.slug);
    else setRoute(parsed.route);
  });

  // project nav arrows
  $("#pjPrev").addEventListener("click", navProjectPrev);
  $("#pjNext").addEventListener("click", navProjectNext);
  const prevMobile = $("#pjPrevMobile");
  const nextMobile = $("#pjNextMobile");
  if (prevMobile) prevMobile.addEventListener("click", navProjectPrev);
  if (nextMobile) nextMobile.addEventListener("click", navProjectNext);

  initContactForm();
  initContactLinkTracking();

  // przełącznik stykówki
  const sheetBtn = $("#pjSheetBtn");
  if (sheetBtn) sheetBtn.addEventListener("click", () => setSheetMode(!state.sheetOpen));

  // Obrót telefonu albo zmiana szerokości okna przełącza między podglądem
  // na najechanie a rotacją zdjęć w kaflach — trzeba ją wtedy przeliczyć.
  const homeMQ = window.matchMedia("(max-width: 720px)");
  const onBreakpoint = () => { startHomeRotation(); fitProjectStage(); };
  if (homeMQ.addEventListener) homeMQ.addEventListener("change", onBreakpoint);
  else if (homeMQ.addListener) homeMQ.addListener(onBreakpoint);

  // Zmiana rozmiaru okna albo obrót telefonu zmienia i wolne miejsce,
  // i szerokość, od której zależy wysokość zdjęcia — przeliczamy scenę.
  let fitTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(fitTimer);
    fitTimer = setTimeout(fitProjectStage, 120);
  });

  // touch swipe on project stage
  const stage = document.querySelector(".proj-stage");
  if (stage) {
    let touchStartX = 0, touchStartY = 0, touchMoved = false;
    stage.addEventListener("touchstart", (e) => {
      const t = e.touches[0];
      touchStartX = t.clientX;
      touchStartY = t.clientY;
      touchMoved = false;
    }, { passive: true });
    stage.addEventListener("touchmove", (e) => {
      const t = e.touches[0];
      const dx = t.clientX - touchStartX;
      const dy = t.clientY - touchStartY;
      if (Math.abs(dx) > 10 || Math.abs(dy) > 10) touchMoved = true;
    }, { passive: true });
    stage.addEventListener("touchend", (e) => {
      if (!touchMoved) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - touchStartX;
      const dy = t.clientY - touchStartY;
      // only horizontal swipes
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        if (dx < 0) navProjectNext();
        else navProjectPrev();
      }
    });
  }

  /* Gest dwoma palcami w bok — na trackpadzie MacBooka to najbardziej
     naturalny ruch przy galerii poziomej, a obsłużony był tylko dotyk
     (mobile). Gorzej: gestu nikt nie przechwytywał, więc przeglądarka
     traktowała go jako „wstecz" i potrafiła wyrzucić ze strony projektu.
     Pion zostawiamy w spokoju — tym przewija się opis pod galerią. */
  const projectPane = document.querySelector("#view-project .project");
  if (projectPane) {
    let swipeBusy = false;      // jedno przewinięcie = jedno zdjęcie
    let swipeAcc = 0;           // gest trackpada to seria drobnych zdarzeń
    let swipeReset = null;

    projectPane.addEventListener("wheel", (e) => {
      if (e.ctrlKey) return;                                 // pinch-zoom
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;  // pion = opis
      e.preventDefault();                                    // blokuj „wstecz"
      if (swipeBusy) return;

      swipeAcc += e.deltaX;
      clearTimeout(swipeReset);
      swipeReset = setTimeout(() => { swipeAcc = 0; }, 200);
      if (Math.abs(swipeAcc) < 60) return;                   // próg — bez drgań

      const dir = swipeAcc > 0 ? 1 : -1;
      swipeAcc = 0;
      swipeBusy = true;
      setTimeout(() => { swipeBusy = false; }, 420);

      if (DanieBook.isActive()) DanieBook.go(dir);
      else if (dir > 0) navProjectNext();
      else navProjectPrev();
    }, { passive: false });
  }

  // lightbox click — klik w ciemne tło zamyka, klik na strzałki/obrazek/close nie
  $("#lightbox").addEventListener("click", (e) => {
    // Strzałki nawigacji — obsługa osobno (z stopPropagation), tu ignorujemy
    if (e.target.classList && e.target.classList.contains("lb-nav")) return;
    // Klik na obrazek — nie zamykaj (user chce mu się przyjrzeć)
    if (e.target.id === "lbImg") return;
    // Klik na close button — zamknij
    if (e.target.classList && e.target.classList.contains("lb-close")) { closeLightbox(); return; }
    // Klik na pusty obszar (ciemne tło) — zamknij
    closeLightbox();
  });

  // Strzałki nawigacji w lightboxie
  const lbNavPrev = $("#lbNavPrev");
  const lbNavNext = $("#lbNavNext");
  if (lbNavPrev) lbNavPrev.addEventListener("click", (e) => { e.stopPropagation(); lbPrev(); });
  if (lbNavNext) lbNavNext.addEventListener("click", (e) => { e.stopPropagation(); lbNext(); });

  // lightbox touch swipe — następny/poprzedni gestem na mobile
  const lb = $("#lightbox");
  if (lb) {
    let lbStartX = 0, lbStartY = 0, lbMoved = false;
    lb.addEventListener("touchstart", (e) => {
      const t = e.touches[0];
      lbStartX = t.clientX; lbStartY = t.clientY; lbMoved = false;
    }, { passive: true });
    lb.addEventListener("touchmove", (e) => {
      const t = e.touches[0];
      if (Math.abs(t.clientX - lbStartX) > 10 || Math.abs(t.clientY - lbStartY) > 10) {
        lbMoved = true;
      }
    }, { passive: true });
    lb.addEventListener("touchend", (e) => {
      if (!lbMoved) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - lbStartX;
      const dy = t.clientY - lbStartY;
      // pionowy swipe w dół = zamknij; poziomy = nawigacja
      if (Math.abs(dy) > 80 && Math.abs(dy) > Math.abs(dx)) {
        if (dy > 0) closeLightbox();
        return;
      }
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        if (dx < 0) lbNext();
        else        lbPrev();
      }
    });
  }

  // keyboard
  document.addEventListener("keydown", (e) => {
    if ($("#lightbox").classList.contains("active")) {
      if (e.key === "Escape") closeLightbox();
      if (e.key === "ArrowRight") lbNext();
      if (e.key === "ArrowLeft") lbPrev();
      return;
    }
    if (state.route === "project") {
      // Ze stykówki Escape wraca do widoku pojedynczego, a nie od razu
      // na stronę główną — najpierw cofamy ostatni krok, nie cały widok.
      if (state.sheetOpen) {
        if (e.key === "Escape") setSheetMode(false);
        return;
      }
      if (DanieBook.isActive()) {
        if (e.key === "ArrowRight") DanieBook.go(1);
        else if (e.key === "ArrowLeft") DanieBook.go(-1);
        else if (e.key === "Escape") setRoute("home");
        return;
      }
      if (e.key === "ArrowRight") navProjectNext();
      if (e.key === "ArrowLeft") navProjectPrev();
      if (e.key === "Escape") setRoute("home");
    }
  });

  // browser back/forward (popstate) — synchronizuj stan z URL
  window.addEventListener("popstate", () => {
    // Jeśli otwarty lightbox — zamknij go (back gest. już zdjął history entry)
    if ($("#lightbox").classList.contains("active")) {
      $("#lightbox").classList.remove("active");
      document.body.style.overflow = "";
      lbHistoryEntry = false;
      return;
    }
    const parsed = parseRoute();
    state.notFound = !!parsed.notFound;
    if (parsed.lang && parsed.lang !== state.lang) applyLang(parsed.lang);
    if (parsed.route === "project" && parsed.slug) {
      state.projectSlug = parsed.slug;
      renderProject();
      setRoute("project", { skipUrl: true });
    } else if (parsed.route === "newsItem" && parsed.slug) {
      state.newsSlug = parsed.slug;
      setRoute("newsItem", { skipUrl: true });
    } else {
      setRoute(parsed.route || "home", { skipUrl: true });
    }
  });

  // 1. Sparsuj URL — co użytkownik chce zobaczyć (odświeżenie / link z zewnątrz)
  loadPrefs();
  const initial = parseRoute();
  state.notFound = !!initial.notFound;
  // Które adresy ludzie wpisują albo klikają, a strona ich nie ma — do
  // naprawienia linku albo przekierowania. Raportuje prawdziwy adres.
  if (state.notFound) track("page_not_found", { page_path: window.location.pathname + window.location.search });

  // 2. Język bierzemy z adresu i ustawiamy PRZED pierwszym rysowaniem,
  //    inaczej strona mignęłaby po polsku, zanim przełączy się na angielski.
  state.lang = initial.lang || "pl";
  document.documentElement.lang = state.lang;

  // 3. Pierwszy render we właściwym języku
  applyI18n();
  renderHome();
  renderTextPages();
  // Aktualności dorenderuje setRoute w kroku 4 — tylko jeśli to ten widok

  // 3a. Stary link z hashem (#/labirynt) — podmień adres w pasku na nowy,
  //     bez dokładania wpisu do historii (replaceState, nie pushState).
  if (initial.legacy) {
    history.replaceState(
      null, "",
      routeToPath(initial.route, initial.slug, state.lang)
    );
  }

  // 4. Skieruj do żądanego widoku
  if (initial.route === "project" && initial.slug) {
    state.projectSlug = initial.slug;
    renderProject();
    setRoute("project", { skipUrl: true });
  } else if (initial.route === "newsItem" && initial.slug) {
    state.newsSlug = initial.slug;
    setRoute("newsItem", { skipUrl: true });
  } else {
    setRoute(initial.route || "home", { skipUrl: true });
  }
}

/* ============================================================
   NAV PREVIEW — podgląd zawartości sekcji po najechaniu na link
   (tylko desktop z myszą — na dotyku hover nie ma sensu)
   ============================================================ */
function buildNavPreview(route, L) {
  if (route === "home") {
    const items = window.PROJECTS.map(p => `
      <button class="np-item" data-slug="${p.slug}" aria-label="${p.title[L]}">
        <span class="np-thumb" style="background-image:url('${p.thumb || p.images[0]}')"></span>
        <span class="np-text"><span class="np-no">${p.no}</span><span class="np-name">${p.title[L]}</span></span>
      </button>`).join("");
    return `<div class="np-head">${tr("np.works", L)}</div>
      <div class="np-works">${items}</div>`;
  }

  if (route === "achievements") {
    const sorted = [...window.ACHIEVEMENTS].sort((a, b) => {
      const ak = a.dateISO || (a.year ? a.year + "-00-00" : "0000-00-00");
      const bk = b.dateISO || (b.year ? b.year + "-00-00" : "0000-00-00");
      return bk.localeCompare(ak);
    }).slice(0, 4);
    const items = sorted.map(a => `
      <div class="np-news">
        <span class="np-date">${a.date ? a.date[L] : (a.year || "")} · ${a.type[L]}</span>
        <span class="np-news-title">${a.title[L]}</span>
        <span class="np-news-place">${a.place[L]}</span>
      </div>`).join("");
    return `<div class="np-head">${tr("np.latest", L)}</div>${items}`;
  }

  if (route === "about") {
    const tmp = document.createElement("div");
    tmp.innerHTML = window.ABOUT[L].body;
    const firstP = tmp.querySelector("p");
    const intro = firstP ? firstP.textContent : "";
    const facts = tr("np.facts", L).split("|");
    return `
      <div class="np-about">
        <span class="np-portrait" style="background-image:url('/images/about/portrait-web.webp')"></span>
        <p class="np-bio">${intro}</p>
      </div>
      <div class="np-facts">${facts.map(f => `<span class="np-fact">${f}</span>`).join("")}</div>`;
  }

  if (route === "contact") {
    return `
      <div class="np-head">${tr("np.contact", L)}</div>
      <div class="np-contact">
        <div class="np-cline">
          <span class="np-clabel">E-mail</span>
          <a href="mailto:katedranalogowa@gmail.com">katedranalogowa@gmail.com</a>
        </div>
        <div class="np-cline">
          <span class="np-clabel">Instagram</span>
          <a href="https://www.instagram.com/sypniewskistudio/" target="_blank" rel="noopener noreferrer">@sypniewskistudio</a>
        </div>
        <p class="np-cnote">${tr("np.cnote", L)}</p>
      </div>`;
  }

  return "";
}

function initNavPreview() {
  const panel = document.getElementById("navPreview");
  if (!panel) return;
  // Tylko urządzenia z myszą — pomijamy dotyk
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

  const links = $$(".sidenav a[data-route]");
  let hideTimer = null;

  function position(link) {
    const sb = document.querySelector(".sidebar").getBoundingClientRect();
    const rect = link.getBoundingClientRect();
    panel.style.left = sb.right + "px";
    // tymczasowo pokaż żeby zmierzyć wysokość
    const h = panel.offsetHeight;
    let top = rect.top;
    const maxTop = window.innerHeight - h - 16;
    if (top > maxTop) top = Math.max(16, maxTop);
    panel.style.top = top + "px";
  }

  function show(link) {
    clearTimeout(hideTimer);
    panel.innerHTML = buildNavPreview(link.dataset.route, state.lang);
    panel.querySelectorAll(".np-item[data-slug]").forEach(b => {
      b.onclick = () => { navigateProject(b.dataset.slug); hide(true); };
    });
    panel.classList.add("active");
    panel.setAttribute("aria-hidden", "false");
    position(link);
  }

  function hide(immediate) {
    clearTimeout(hideTimer);
    const doHide = () => {
      panel.classList.remove("active");
      panel.setAttribute("aria-hidden", "true");
    };
    if (immediate) doHide();
    else hideTimer = setTimeout(doHide, 160);
  }

  links.forEach(link => {
    link.addEventListener("mouseenter", () => show(link));
    link.addEventListener("mouseleave", () => hide(false));
    link.addEventListener("focus", () => show(link));
    link.addEventListener("blur", () => hide(false));
    link.addEventListener("click", () => hide(true));
  });
  panel.addEventListener("mouseenter", () => clearTimeout(hideTimer));
  panel.addEventListener("mouseleave", () => hide(false));
  window.addEventListener("scroll", () => hide(true), { passive: true });
}

/* ============================================================
   COOKIE CONSENT — RODO / GDPR banner
   ============================================================ */
const COOKIE_LS_KEY = "ps-cookie-consent"; // 'granted' | 'denied' | null

function getCookieConsent() {
  try { return localStorage.getItem(COOKIE_LS_KEY); } catch (e) { return null; }
}
function setCookieConsent(value) {
  try { localStorage.setItem(COOKIE_LS_KEY, value); } catch (e) {}
}
function applyConsentToGtag(granted) {
  if (typeof window.gtag !== "function") return;
  // Biblioteki Google nie ma na stronie, dopóki nikt nie wyrazi zgody.
  if (granted && typeof window.loadAnalytics === "function") window.loadAnalytics();
  const status = granted ? "granted" : "denied";
  // Zgody reklamowe pozostają odrzucone niezależnie od decyzji w bannerze —
  // strona ich nie używa (patrz allow_google_signals w index.html).
  window.gtag("consent", "update", {
    "analytics_storage":       status,
    "functionality_storage":   status,
    "personalization_storage": status
  });
}
function showCookieBanner() {
  const banner = $("#cookieBanner");
  if (banner) banner.hidden = false;
}
function hideCookieBanner() {
  const banner = $("#cookieBanner");
  if (banner) banner.hidden = true;
}
function initCookieBanner() {
  const banner = $("#cookieBanner");
  if (!banner) return;
  const accept = $("#cbAccept");
  const reject = $("#cbReject");
  const reopen = $("#cookieReopen");

  // Jeśli użytkownik jeszcze nie zdecydował — pokaż banner
  const current = getCookieConsent();
  if (current === null) {
    showCookieBanner();
  } else if (current === "granted") {
    // Restore poprzednią zgodę (gtag default już ją zaaplikował z localStorage)
    applyConsentToGtag(true);
  }

  if (accept) {
    accept.addEventListener("click", () => {
      setCookieConsent("granted");
      applyConsentToGtag(true);
      hideCookieBanner();
      // Wyślij od razu page_view dla aktualnego widoku
      updateSEO(state.route);
    });
  }
  if (reject) {
    reject.addEventListener("click", () => {
      setCookieConsent("denied");
      applyConsentToGtag(false);
      hideCookieBanner();
    });
  }
  if (reopen) {
    reopen.addEventListener("click", (e) => {
      e.preventDefault();
      showCookieBanner();
    });
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  // Treść (PROJECTS/ACHIEVEMENTS/ABOUT/CONTACT) jest wczytywana asynchronicznie
  // przez loader.js z plików content/*.json. Poczekaj, aż będzie gotowa.
  // Banner zgody jest już na ekranie (odsłania go wiersz w index.html), więc
  // przyciski muszą działać od razu — przed czekaniem na treść, nie po nim.
  initCookieBanner();
  if (window.__DATA_READY) {
    try { await window.__DATA_READY; } catch (e) { console.error(e); }
  }
  init();
  initNavPreview();
  initPaneScroll();
});
