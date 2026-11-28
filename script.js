const DATA = {
  name: "Ar. Rohan Bhimrao Khot",
  role: "Fresher Architect",
  email: "rohankhot01234@gmail.com",
  phone: "+91 9766094078",
  introTitle: "Ar. Rohan Bhimrao Khot",
  introText: "Fresher Architect — open the book to view the portfolio",
  total: 33,
  // Local fallback pages, used if the online portfolio is empty or unreachable.
  pages: Array.from({ length: 33 }, (_, i) => {
    const n = String(i + 1).padStart(3, "0");
    return { src: "./sheets/page-" + n + ".png", alt: "Original portfolio page " + (i + 1) + " of 33" };
  })
};

// Pages added in the admin page are loaded from Supabase (read-only, public).
async function loadRemotePages() {
  const c = window.SUPABASE || {};
  if (!c.url || !c.publishableKey || c.url.indexOf("PASTE") === 0) return null;
  const base = c.url.trim().replace(/\/(rest|auth|storage)\/v1.*$/, "").replace(/\/+$/, "");
  const r = await fetch(base + "/rest/v1/projects?select=title,created_at,project_pages(image_path,sort_order)&order=created_at.asc",
    { headers: { apikey: c.publishableKey }, signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const pages = [];
  (await r.json()).forEach((p) => {
    (p.project_pages || []).sort((a, b) => a.sort_order - b.sort_order).forEach((pg, i) => {
      pages.push({
        src: base + "/storage/v1/object/public/portfolio/" + pg.image_path.split("/").map(encodeURIComponent).join("/"),
        alt: p.title + " — page " + (i + 1)
      });
    });
  });
  return pages.length ? pages : null;
}

function startBook() {
  const $ = (id) => document.getElementById(id);
  const book = $("book"), prev = $("prev"), next = $("next"), label = $("label");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const N = DATA.pages.length;
  DATA.total = N;
  const SHEETS = Math.floor(N / 2) + 1;   // leaves needed so every page can be seen
  const MAX = SHEETS - 1;
  let f = 0, busy = false;

  document.title = DATA.name + " — " + DATA.role;
  $("brand").textContent = DATA.name;
  $("introTitle").textContent = DATA.introTitle;
  $("introText").textContent = DATA.introText;
  $("contact").href = "mailto:" + DATA.email;

  function face(page, cls) {
    const d = document.createElement("div");
    d.className = "face " + cls + (page ? "" : " blank");
    if (page) {
      const img = new Image();
      img.src = page.src; img.alt = page.alt;
      img.loading = "lazy"; img.decoding = "async"; img.draggable = false;
      d.appendChild(img);
    }
    return d;
  }

  const board = document.createElement("div");
  board.className = "board";
  book.appendChild(board);

  const sheets = [];
  for (let k = 0; k < SHEETS; k++) {
    const s = document.createElement("div");
    s.className = "sheet";
    s.appendChild(face(DATA.pages[2 * k], "front"));
    s.appendChild(face(DATA.pages[2 * k + 1], "back"));
    book.appendChild(s);
    sheets.push(s);
  }

  function render(moved) {
    sheets.forEach((s, i) => {
      const flipped = i < f;
      s.classList.toggle("flipped", flipped);
      s.style.setProperty("--z", i === moved ? 60 : flipped ? i : SHEETS - i);
    });
    if (moved !== undefined) {
      setTimeout(() => sheets.forEach((s, i) => s.style.setProperty("--z", i < f ? i : SHEETS - i)), reduce ? 20 : 1100);
    }
    book.classList.toggle("closed", f === 0);
    document.body.classList.toggle("is-closed", f === 0);
    if (f === 0) label.textContent = "Cover / " + N;
    else {
      const a = 2 * f, b = Math.min(2 * f + 1, N);
      label.textContent = (a >= b ? "Page " + a : "Pages " + a + "–" + b) + " / " + N;
    }
    prev.disabled = f === 0;
    next.disabled = f === MAX;
  }

  function go(dir) {
    if (busy) return;
    const t = f + dir;
    if (t < 0 || t > MAX) return;
    busy = true;
    const moved = dir > 0 ? f : t;
    f = t;
    render(moved);
    setTimeout(() => (busy = false), reduce ? 30 : 700);
  }

  prev.addEventListener("click", (e) => { e.stopPropagation(); go(-1); });
  next.addEventListener("click", (e) => { e.stopPropagation(); go(1); });
  book.addEventListener("click", (e) => {
    if (f === 0) return go(1);
    const r = book.getBoundingClientRect();
    go(e.clientX < r.left + r.width / 2 ? -1 : 1);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight" || e.key === "PageDown" || (e.key === " " && !e.shiftKey)) { e.preventDefault(); go(1); }
    else if (e.key === "ArrowLeft" || e.key === "PageUp" || (e.key === " " && e.shiftKey)) { e.preventDefault(); go(-1); }
  });

  let wheelLock = 0;
  window.addEventListener("wheel", (e) => {
    const now = Date.now();
    if (now - wheelLock < 800 || Math.abs(e.deltaY) < 8) return;
    wheelLock = now;
    go(e.deltaY > 0 ? 1 : -1);
  }, { passive: true });

  let sx = 0, sy = 0;
  window.addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  window.addEventListener("touchend", (e) => {
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
  }, { passive: true });

  const tilt = $("tilt");
  if (!reduce) {
    window.addEventListener("mousemove", (e) => {
      const x = e.clientX / innerWidth - 0.5, y = e.clientY / innerHeight - 0.5;
      tilt.style.setProperty("--ry", (x * 6).toFixed(2) + "deg");
      tilt.style.setProperty("--rx", (-y * 4).toFixed(2) + "deg");
    });
  }
  render();
}

loadRemotePages()
  .catch(() => null)
  .then((pages) => { if (pages) DATA.pages = pages; startBook(); });
