(function () {
  const C = window.SUPABASE || {};
  const BASE = (C.url || "").trim().replace(/\/(rest|auth|storage)\/v1.*$/, "").replace(/\/+$/, ""), KEY = C.publishableKey;
  const $ = (id) => document.getElementById(id);
  const TYPES = ["image/png", "image/jpeg", "image/webp"], MAX_BYTES = 10 * 1024 * 1024;
  let token = null, picked = [];

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function say(node, text, bad) { node.textContent = text; node.className = bad ? "err" : ""; }
  const pub = (path) => BASE + "/storage/v1/object/public/portfolio/" + path.split("/").map(encodeURIComponent).join("/");
  const hdr = (extra) => Object.assign({ apikey: KEY }, token ? { Authorization: "Bearer " + token } : {}, extra || {});

  async function api(path, opt) {
    const r = await fetch(BASE + path, opt);
    if (r.status === 401) { logout(); throw new Error("Session expired. Please log in again."); }
    if (!r.ok) {
      let m = r.status + " error";
      try { const j = await r.json(); m = j.message || j.error || m; } catch (_) {}
      if (/row-level security|policy/i.test(m)) m = "This account is not allowed to change the portfolio.";
      throw new Error(m);
    }
    return r;
  }

  function show() {
    const on = !!token;
    $("loginBox").hidden = on; $("dash").hidden = !on; $("logout").hidden = !on;
    if (on) loadList();
  }
  function logout() {
    token = null;
    try { sessionStorage.removeItem("pf_t"); } catch (_) {}
    show();
  }

  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!BASE || !KEY || BASE.indexOf("PASTE") === 0) return say($("loginMsg"), "Add your Supabase URL and key in config.js first.", true);
    say($("loginMsg"), "Logging in…");
    try {
      const r = await fetch(BASE + "/auth/v1/token?grant_type=password", {
        method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ email: $("email").value.trim(), password: $("password").value })
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error_description || j.msg || "Login failed.");
      token = j.access_token;
      try { sessionStorage.setItem("pf_t", JSON.stringify({ t: token, e: Date.now() + j.expires_in * 1000 - 60000 })); } catch (_) {}
      $("password").value = ""; say($("loginMsg"), ""); show();
    } catch (err) { say($("loginMsg"), err.message, true); }
  });
  $("logout").addEventListener("click", logout);

  // ----- image picking, preview, reorder -----
  $("files").addEventListener("change", (e) => {
    const bad = [];
    Array.from(e.target.files).forEach((f) => {
      if (!TYPES.includes(f.type)) bad.push(f.name + " (not PNG, JPG or WebP)");
      else if (f.size > MAX_BYTES) bad.push(f.name + " (over 10 MB)");
      else picked.push({ file: f, url: URL.createObjectURL(f) });
    });
    e.target.value = "";
    say($("status"), bad.length ? "Skipped: " + bad.join(", ") : "", !!bad.length);
    renderPicked();
  });
  function renderPicked() {
    const box = $("prevBox"); box.textContent = "";
    picked.forEach((x, i) => {
      const d = el("div", "pv"), im = new Image();
      im.src = x.url; im.alt = "Preview of page " + (i + 1);
      const bar = el("div"), n = el("span", "", "Page " + (i + 1));
      const mk = (t, label, fn, off) => { const b = el("button", "ghost", t); b.type = "button"; b.setAttribute("aria-label", label); b.disabled = off; b.onclick = fn; return b; };
      const move = (a, b) => { [picked[a], picked[b]] = [picked[b], picked[a]]; renderPicked(); };
      bar.append(n, mk("←", "Move earlier", () => move(i, i - 1), i === 0), mk("→", "Move later", () => move(i, i + 1), i === picked.length - 1),
        mk("✕", "Remove image", () => { URL.revokeObjectURL(x.url); picked.splice(i, 1); renderPicked(); }));
      d.append(im, bar); box.appendChild(d);
    });
  }

  // ----- add project -----
  $("addForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = $("title").value.trim(), description = $("desc").value.trim(), st = $("status"), btn = $("saveBtn");
    if (!title) return say(st, "Enter a project title.", true);
    if (!picked.length) return say(st, "Choose at least one image.", true);
    btn.disabled = true;
    let pid = null; const done = [];
    try {
      say(st, "Creating project…");
      const r = await api("/rest/v1/projects", { method: "POST", headers: hdr({ "Content-Type": "application/json", Prefer: "return=representation" }), body: JSON.stringify({ title, description }) });
      pid = (await r.json())[0].id;
      for (let i = 0; i < picked.length; i++) {
        const f = picked[i].file, ext = f.type === "image/png" ? "png" : f.type === "image/webp" ? "webp" : "jpg";
        const path = pid + "/" + String(i + 1).padStart(3, "0") + "-" + Math.random().toString(36).slice(2, 8) + "." + ext;
        say(st, "Uploading image " + (i + 1) + " of " + picked.length + "…");
        await api("/storage/v1/object/portfolio/" + path, { method: "POST", headers: hdr({ "Content-Type": f.type }), body: f });
        done.push(path);
      }
      await api("/rest/v1/project_pages", { method: "POST", headers: hdr({ "Content-Type": "application/json" }), body: JSON.stringify(done.map((p, i) => ({ project_id: pid, image_path: p, sort_order: i + 1 }))) });
      picked.forEach((x) => URL.revokeObjectURL(x.url)); picked = []; renderPicked();
      $("addForm").reset(); say(st, "Saved. The project is now live on the book."); loadList();
    } catch (err) {
      try { // undo a half-finished save
        if (done.length) await api("/storage/v1/object/portfolio", { method: "DELETE", headers: hdr({ "Content-Type": "application/json" }), body: JSON.stringify({ prefixes: done }) });
        if (pid) await api("/rest/v1/projects?id=eq." + pid, { method: "DELETE", headers: hdr() });
      } catch (_) {}
      say(st, "Not saved: " + err.message, true);
    } finally { btn.disabled = false; }
  });

  // ----- list and delete -----
  async function loadList() {
    const box = $("list");
    try {
      const r = await api("/rest/v1/projects?select=id,title,description,created_at,project_pages(image_path,sort_order)&order=created_at.desc", { headers: hdr() });
      const rows = await r.json(); box.textContent = "";
      if (!rows.length) { box.textContent = "No projects yet. Add your first one above."; return; }
      rows.forEach((p) => {
        const pages = (p.project_pages || []).sort((a, b) => a.sort_order - b.sort_order);
        const it = el("div", "item"), info = el("div", "info");
        let th;
        if (pages.length) { th = new Image(); th.src = pub(pages[0].image_path); th.alt = ""; th.loading = "lazy"; } else th = el("div", "ph");
        const del = el("button", "danger", "Delete"); del.type = "button";
        del.setAttribute("aria-label", "Delete project " + p.title);
        del.onclick = () => removeProject(p, pages);
        info.append(el("strong", "", p.title), el("p", "", p.description || "No description"), el("p", "", pages.length + (pages.length === 1 ? " page" : " pages")));
        it.append(th, info, del); box.appendChild(it);
      });
    } catch (err) { box.textContent = ""; box.appendChild(el("span", "err", "Could not load projects: " + err.message)); }
  }
  async function removeProject(p, pages) {
    if (!confirm('Delete "' + p.title + '" permanently? This removes the project and all its images.')) return;
    const st = $("status");
    try {
      if (pages.length) await api("/storage/v1/object/portfolio", { method: "DELETE", headers: hdr({ "Content-Type": "application/json" }), body: JSON.stringify({ prefixes: pages.map((x) => x.image_path) }) });
      await api("/rest/v1/projects?id=eq." + p.id, { method: "DELETE", headers: hdr() });
      say(st, 'Deleted "' + p.title + '".'); loadList();
    } catch (err) { say(st, "Not deleted: " + err.message, true); }
  }

  try {
    const s = JSON.parse(sessionStorage.getItem("pf_t") || "null");
    if (s && s.e > Date.now()) token = s.t;
  } catch (_) {}
  show();
})();
