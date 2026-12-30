/**
 * Count Me In: My engagement section.
 * ENG.render() handles #/me (dashboard), #/me/new (post a need) and #/me/:id (project page).
 * Load order: config, api, auth, lofa, components, engagement, app.
 */
const ENG = (() => {
  const E = UI.esc;
  const MAX_ACTIVE = 3;
  const STAGES = ["Match", "Schedule", "Prepare", "Engage", "Feedback"];
  const CATS = ["Donor Pitches", "Data Analysis", "Marketing & Comms", "Research & Insights", "Process Automation", "Other"];
  const PHASE = {
    waiting: ["Waiting for applicants", ""], review: ["Reviewing applicants", "gold"],
    invited: ["Invite sent", "solid"], active: ["In progress", "green"], completed: ["Completed", ""]
  };
  const VOLSTATE = {
    active: ["In progress", "green"], invited: ["Invitation: reply within 48 hours", "solid"],
    shortlisted: ["On the shortlist", "gold"], applied: ["Applied", ""], declined: ["Declined", "red"],
    completed: ["Completed", ""], open: ["Open need", "gold"], closed: ["Closed", ""]
  };

  let current = ["me"];
  let lastId = "";
  let confirmClose = false;
  let formDraft = null;
  let formError = "";

  const pill = (cls, label) => `<span class="eng-pill ${cls}">${E(label)}</span>`;
  const phasePill = p => { const [l, c] = PHASE[p.phase] || ["", ""]; return pill(c, l); };
  const volPill = st => { const [l, c] = VOLSTATE[st] || VOLSTATE.closed; return pill(c, l); };
  const when = v => { const d = new Date(v); return v && !isNaN(d) ? d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : E(v || ""); };
  const dateOnly = v => { const d = new Date(v); return v && !isNaN(d) ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : E(v || ""); };
  const field = (id, label, control, hint = "") => `<div class="eng-field"><label for="${id}">${label}</label>${control}${hint ? `<span class="small muted">${hint}</span>` : ""}</div>`;
  const radios = (name, opts) => `<div class="eng-chips">${opts.map(o => `<label><input type="radio" name="${name}" value="${E(o)}">${E(o)}</label>`).join("")}</div>`;
  const chips = list => (list || []).map(s => `<span class="chip">${E(s)}</span>`).join("");
  const lock = t => `<p class="eng-locked">${t}</p>`;
  const empty = t => `<p class="eng-empty">${t}</p>`;
  const backLink = (hash, label) => `<a class="eng-back" href="${hash}">&larr; ${label}</a>`;
  const note = (title, text) => `<section class="eng-card"><b>${E(title)}</b>${text ? `<p class="small muted" style="margin-top:6px">${text}</p>` : ""}</section>`;

  async function call(action, extra = {}) {
    const u = AUTH.getUser();
    if (!u) return { status: "error", message: "Please log in again." };
    return API.post({ action, email: u.email, token: u.token, ...extra });
  }
  async function act(action, extra, okMsg) {
    const res = await call(action, extra);
    if (res.status !== "success") { UI.toast(res.message || "Something went wrong."); return null; }
    if (okMsg) UI.toast(okMsg);
    return res;
  }
  const refresh = () => render(current);
  const go = hash => { if (location.hash === hash) refresh(); else location.hash = hash; };

  async function render(parts) {
    current = parts && parts.length ? parts : ["me"];
    const id = current[1];
    if (id !== lastId) { confirmClose = false; lastId = id; }
    const view = $("view");
    const u = AUTH.getUser();
    if (!u) { view.innerHTML = VIEWS.login(); return; }
    view.innerHTML = UI.loading();
    if (id === "new") { view.innerHTML = postForm(u); return; }
    if (id) return projectPage(id, u);
    return dashboard(u);
  }

  /* ---------- Dashboards ---------- */
  async function dashboard(u) {
    const isNgo = u.role === "NGO";
    const res = await call("eng_dashboard", { view: isNgo ? "ngo" : "vol" });
    if (res.status !== "success") { $("view").innerHTML = UI.banner(E(res.message), "err"); return; }
    $("view").innerHTML = isNgo ? ngoDashboard(res.projects || [], res.running || 0) : volDashboard(res.projects || []);
  }

  function ngoDashboard(list, running) {
    const full = running >= MAX_ACTIVE;
    const slots = Array.from({ length: MAX_ACTIVE }, (_, i) => `<span class="eng-slot ${i < running ? "used" : ""}"></span>`).join("");
    const live = list.filter(p => p.phase !== "completed");
    const past = list.filter(p => p.phase === "completed");
    const action = p => p.phase === "active"
      ? `<a class="btn btn-primary btn-sm" href="#/me/${E(p.id)}">Open engagement</a>`
      : `<a class="btn btn-outline btn-sm" href="#/me/${E(p.id)}">${p.phase === "review" ? `Review applicants (${p.applicants})` : "View"}</a>`;
    return `<div class="page-head"><div class="eyebrow">My engagement</div>
        <div class="row" style="align-items:flex-end"><div><h1>Your projects</h1>
        <p>Each nonprofit can run up to ${MAX_ACTIVE} projects at the same time.</p></div>
        ${full ? `<button class="btn btn-primary" disabled>Post a need</button>` : `<a class="btn btn-primary" href="#/me/new">Post a need</a>`}</div></div>
      <section class="eng-card">
        <div class="row"><b>Running projects</b><span class="small muted">Waiting and in-progress both count</span></div>
        <div class="eng-slots">${slots}</div>
        <p class="small ${full ? "eng-warn-text" : ""}" style="margin-top:8px">${full
          ? `You have ${MAX_ACTIVE} projects running. Close or complete one to post another.`
          : `${running} of ${MAX_ACTIVE} running. You can post ${MAX_ACTIVE - running} more.`}</p>
      </section>
      <div class="eng-list" style="margin-top:14px">${live.length ? live.map(p => `<div class="eng-li" style="padding:16px 0">
          <div style="min-width:0"><div class="eng-row" style="justify-content:flex-start">${phasePill(p)}<span class="small muted">${E(p.id)}</span></div>
          <h3 style="margin-top:6px;font-size:16px">${E(p.title)}</h3>
          <div class="small muted">${p.volName ? `Volunteer: ${E(p.volName)} · Week ${p.week} of ${p.weeks}` : `${p.applicants} applicant(s) · ${p.weeks} weeks`}</div></div>
          ${action(p)}</div>`).join("") : empty("No running projects. Post a need to get started.")}</div>
      ${pastList(past)}`;
  }

  function volDashboard(list) {
    const by = s => list.filter(p => p.volState === s);
    const invites = by("invited"), active = by("active"), pending = [...by("applied"), ...by("shortlisted")], past = by("completed");
    const inviteCards = invites.map(p => `<section class="eng-warn">
        <h2 class="eng-h">You're invited: ${E(p.title)}</h2>
        <p class="small" style="margin-top:6px">${E(p.ngo)} wants you for a ${p.weeks}-week engagement. Deadline ${dateOnly(p.deadline)}.</p>
        <div class="eng-row" style="justify-content:flex-start;margin-top:12px">
          <button class="btn btn-primary" data-eng="respond" data-id="${E(p.id)}" data-response="accept">Accept</button>
          <button class="btn btn-outline" data-eng="respond" data-id="${E(p.id)}" data-response="decline">Decline</button>
          <a class="btn btn-ghost" href="#/me/${E(p.id)}">See the full brief</a></div>
        ${p.inviteDeadline ? `<p class="small" style="margin-top:10px;font-weight:600;color:#8C5A14">Reply by ${when(p.inviteDeadline)}, or the invite passes to the next person.</p>` : ""}
      </section>`).join("");
    const card = (p, btn) => `<article class="eng-card"><div class="eng-row" style="justify-content:flex-start">${volPill(p.volState)}<span class="small muted">${E(p.id)}</span></div>
      <h3 style="font-size:16px;margin-top:6px">${E(p.title)}</h3><div class="small muted">${E(p.ngo)} · ${p.weeks} weeks</div>
      <div class="eng-row" style="margin-top:10px">${btn}</div></article>`;
    const none = !invites.length && !active.length && !pending.length;
    return `<div class="page-head"><div class="eyebrow">My engagement</div><h1>My engagements</h1>
        <p>Your invites, shortlists and live projects in one place.</p></div>
      <div class="eng-stack">${inviteCards}
        ${active.length ? `<h2 class="eng-h">In progress</h2>${active.map(p => card(p, `<a class="btn btn-primary btn-sm" href="#/me/${E(p.id)}">Open engagement</a>`)).join("")}` : ""}
        ${pending.length ? `<h2 class="eng-h">Applications</h2>${pending.map(p => card(p, `<a class="btn btn-outline btn-sm" href="#/me/${E(p.id)}">View status</a>`)).join("")}` : ""}
        ${none ? `<div class="eng-card"><p>No engagements yet. Browse open needs to find one that fits your skills.</p><a class="btn btn-primary" href="#/projects" style="margin-top:12px">Browse open needs</a></div>` : ""}
      </div>
      ${pastList(past)}`;
  }

  function pastList(list) {
    return `<section class="eng-prev" style="margin-top:30px"><h2 class="eng-h">Previous projects</h2>
      ${list.length ? list.map(p => `<a href="#/me/${E(p.id)}"><div><b>${E(p.title)}</b><div class="small muted">${E(p.id)}${p.volName || p.ngo ? " · " + E(p.volName || p.ngo) : ""}${p.weeks ? " · " + p.weeks + " weeks" : ""}</div></div><span class="small" style="color:var(--primary);font-weight:600">View summary</span></a>`).join("")
        : empty("Completed projects will appear here.")}</section>`;
  }

  /* ---------- Project page ---------- */
  async function projectPage(id, u) {
    const res = await call("eng_project", { project_id: id });
    if (res.status !== "success") {
      $("view").innerHTML = `${backLink("#/me", "My engagement")}<h1>Project not found</h1><p class="lede">${E(res.message || "")}</p>`;
      return;
    }
    const p = res.project;
    $("view").innerHTML = p.isOwner ? ngoProject(p) : volProject(p, u);
  }

  function ngoProject(p) {
    const back = backLink("#/me", "Back to my engagement");
    if (p.phase === "active" || p.phase === "completed") return back + engagement(p, "ngo", p.phase === "completed");
    return back + pipeline(p);
  }

  function pipeline(p) {
    const byVid = Object.fromEntries((p.applicants || []).map(a => [a.vid, a]));
    const shortlist = p.shortlist || [];
    const shortlisted = shortlist.map(v => byVid[v]).filter(Boolean);
    const inv = p.invite ? byVid[p.invite.vid] : null;
    const brief = `<section class="eng-card"><b>The brief</b><p style="margin-top:8px">${E(p.problem)}</p>
      <div style="margin-top:10px">${chips(p.skills)}</div>
      <p class="small muted" style="margin-top:12px">${E(p.category)} · ${p.weeks} weeks · ${p.totalHours} hours · ${E(p.location)} · Deadline ${dateOnly(p.deadline)}</p></section>`;
    let body;
    if (p.phase === "waiting") {
      body = `<section class="eng-card"><b>Applicants</b>${empty("No one has applied yet. Applicants appear here as they apply. Open needs are visible to all verified volunteers.")}</section>`;
    } else if (p.phase === "invited") {
      body = `<section class="eng-warn"><b style="font-size:16px">Waiting for ${E(inv ? inv.name : "the volunteer")} to reply</b>
        <p class="small" style="margin-top:6px">If they decline, or don't reply by ${p.invite ? when(p.invite.deadline) : ""}, the invite moves to the next person on the shortlist.</p></section>`
        + applicantList(p, true);
    } else {
      body = applicantList(p, false) + shortlistBox(p, shortlisted);
    }
    return `<div class="eng-stack">
      <div class="eng-row" style="justify-content:flex-start">${phasePill(p)}<span class="small muted">${E(p.id)}</span></div>
      <h1 style="margin-top:6px">${E(p.title)}</h1>
      ${brief}${body}</div>`;
  }

  function applicantList(p, locked) {
    const list = p.applicants || [];
    if (!list.length) return "";
    const sl = p.shortlist || [];
    return `<section class="eng-card"><div class="row"><b>Applicants (${list.length})</b><span class="small muted">${locked ? "Shortlist is set" : "Shortlist up to 3 people"}</span></div>
      ${list.map(a => {
        const on = sl.includes(a.vid);
        const rank = sl.indexOf(a.vid) + 1;
        const btn = locked
          ? (on ? `<span class="eng-pill green">Shortlisted</span>` : "")
          : `<button class="btn ${on ? "btn-primary" : "btn-outline"} btn-sm" data-eng="shortlist" data-id="${E(p.id)}" data-vid="${E(a.vid)}" ${!on && sl.length >= 3 ? "disabled" : ""}>${on ? `<span class="eng-rank">${rank}</span>Remove` : "Add to shortlist"}</button>`;
        return `<div class="eng-applicant ${on ? "in" : ""}"><div class="row"><div><b>${E(a.name)}</b><div class="small muted">${E(a.role)}${a.avail ? " · " + E(a.avail) : ""}</div></div>${btn}</div>
          <div style="margin-top:8px">${chips(a.skills)}</div></div>`;
      }).join("")}</section>`;
  }

  function shortlistBox(p, shortlisted) {
    if (!shortlisted.length) return note("Shortlist", "Pick up to 3 applicants above. Your first choice gets the invite first.");
    const first = shortlisted[0];
    return `<section class="eng-card hi"><b>Shortlist (${shortlisted.length} of 3)</b>
      <p class="small muted" style="margin-top:4px">Invite your first choice. If they decline or don't reply in 48 hours, the next person is invited automatically.</p>
      <div class="eng-list" style="margin-top:8px">${shortlisted.map((a, i) => `<div class="eng-li"><div><span class="eng-rank">${i + 1}</span><b>${E(a.name)}</b></div>
        ${i === 0 ? `<button class="btn btn-accent btn-sm" data-eng="invite" data-id="${E(p.id)}" data-vid="${E(a.vid)}">Invite ${E(first.name.split(" ")[0])}</button>` : `<span class="small muted">Next in line</span>`}</div>`).join("")}</div></section>`;
  }

  function volState(p, me) {
    if (p.vol && p.vol === me) return p.phase === "completed" ? "completed" : "active";
    const s = p.myStatus || "";
    if (s === "Invited") return "invited";
    if (s === "Shortlisted") return "shortlisted";
    if (s === "Applied") return "applied";
    if (s === "Declined") return "declined";
    if (p.phase === "waiting" || p.phase === "review") return "open";
    return "closed";
  }

  function volProject(p, u) {
    const st = volState(p, u.email);
    const back = backLink("#/me", "Back to my engagement");
    if (st === "active" || st === "completed") return back + engagement(p, "vol", st === "completed");
    let action = "";
    if (st === "invited") action = `<section class="eng-warn"><b style="font-size:16px">You're invited</b>
        <p class="small" style="margin-top:6px">Accept to start. Calendar invites go out to both sides straight away.</p>
        <div class="eng-row" style="justify-content:flex-start;margin-top:12px"><button class="btn btn-primary" data-eng="respond" data-id="${E(p.id)}" data-response="accept">Accept</button><button class="btn btn-outline" data-eng="respond" data-id="${E(p.id)}" data-response="decline">Decline</button></div></section>`;
    else if (st === "shortlisted") action = note("You're on the shortlist", `${E(p.ngo)} is choosing who to invite. You'll get an invite by email and here. You don't need to do anything yet.`);
    else if (st === "applied") action = note("Application received", `${E(p.ngo)} reviews applications and shortlists a few people.`);
    else if (st === "open") action = `<section class="eng-card"><div class="row"><div><b>Interested?</b><p class="small muted">Applying doesn't commit you. The nonprofit decides who to invite.</p></div><button class="btn btn-primary" data-eng="apply" data-id="${E(p.id)}">Apply</button></div></section>`;
    else if (st === "declined") action = note("You declined this invite", "The nonprofit has moved on.");
    else action = note("This need has closed", "");
    const [label, cls] = VOLSTATE[st] || VOLSTATE.closed;
    return `${back}
      <div class="eng-row" style="justify-content:flex-start">${pill(cls, label)}<span class="small muted">${E(p.id)}</span></div>
      <h1 style="margin-top:6px">${E(p.title)}</h1>
      <p class="small muted">${E(p.ngo)} · ${E(p.category)} · ${p.weeks} weeks · ${p.totalHours} hours · Deadline ${dateOnly(p.deadline)}</p>
      <section class="eng-card" style="margin-top:14px"><b>About this need</b><p style="margin-top:8px">${E(p.problem)}</p><div style="margin-top:10px">${chips(p.skills)}</div></section>
      <div style="margin-top:14px" class="eng-stack">${action}</div>`;
  }

  /* ---------- Live engagement page (shared by NGO and volunteer) ---------- */
  function engagement(p, role, ro) {
    const isNgo = role === "ngo";
    const week = Math.max(1, Number(p.week) || 1);
    const meetings = p.meetings || [];
    const next = meetings.find(m => !m.held && !m.cancelled);
    const heldCount = meetings.filter(m => m.held).length;
    const checks = p.checkins || [];
    const mid = checks.find(c => c.type === "mid");
    const end = checks.find(c => c.type === "end");
    const midWeek = Math.ceil(p.weeks / 2);
    const h = p.hours || { planned: p.totalHours, vol: 0, confirmed: 0 };
    const stage = ro ? 5 : 3;
    const pct = ro ? 100 : Math.round((week - 1) / p.weeks * 100);
    const pid = E(p.id);

    const stageHtml = STAGES.map((s, i) => `<li class="${i < stage ? "done" : i === stage ? "now" : ""}">${s}</li>`).join("");

    const sessions = meetings.map(m => {
      const label = m.cancelled ? "Cancelled" : m.held ? "Held" : (next && next.w === m.w ? "Next" : "Upcoming");
      const cls = m.cancelled ? "red" : m.held ? "green" : (label === "Next" ? "solid" : "");
      const moved = m.moved ? `<span class="eng-pill gold">Moved from ${E(m.planned)}</span>` : "";
      const btn = ro || m.cancelled ? "" : `<button class="btn btn-outline btn-sm" data-eng="held" data-id="${pid}" data-week="${m.w}">${m.held ? "Undo" : "Mark held"}</button>`;
      return `<div class="eng-li"><div><b>Week ${m.w}</b> <span class="small muted">${E(m.date)} IST</span> ${moved}</div><div class="eng-row">${pill(cls, label)}${btn}</div></div>`;
    }).join("");

    const invitesHtml = (p.invites || []).length ? `<section class="eng-card"><div class="row"><b>Calendar invites</b>${isNgo && !ro ? `<button class="btn btn-outline btn-sm" data-eng="resend" data-id="${pid}">Resend</button>` : ""}</div>
      <div class="eng-list" style="margin-top:6px">${p.invites.map(i => `<div class="eng-li"><div><b>${E(i.label)}</b> <span class="small muted">${E(i.to)}</span></div>${pill(i.status === "Accepted" ? "green" : "", i.status)}</div>`).join("")}</div>
      <p class="small muted" style="margin-top:8px">Invites come from the shared calendar and include the meeting link.</p></section>` : "";

    const shared = ro ? "" : `<section class="eng-card"><div class="row"><div><b>Shared space</b><p class="small muted">The meeting link and folder are the same for every session.</p></div>
      <div class="eng-row">${p.meet ? `<a class="btn btn-primary btn-sm" href="${E(p.meet)}" target="_blank" rel="noopener">Join meeting</a>` : ""}${p.drive ? `<a class="btn btn-outline btn-sm" href="${E(p.drive)}" target="_blank" rel="noopener">Open shared folder</a>` : ""}</div></div>
      ${next ? `<p class="small" style="margin-top:10px">Next session: <b>Week ${next.w}, ${E(next.date)} IST</b></p>` : ""}</section>`;
    
    const delivs = (p.deliverables || []).map(d => `<div class="eng-li"><b style="font-weight:500">${E(d.t)}</b>${ro
      ? pill(d.done ? "green" : "", d.done ? "Done" : "Open")
      : `<button class="btn btn-outline btn-sm" data-eng="deliv" data-id="${pid}" data-deliv="${E(d.id)}">${d.done ? "Done" : "Mark done"}</button>`}</div>`).join("");

    const hoursHtml = isNgo
      ? `<div class="row"><div><div class="eng-lbl">Volunteer hours</div><div class="eng-big">${h.confirmed} of ${h.planned}</div><div class="small muted">${h.vol} logged by the volunteer</div></div>
         ${ro ? "" : `<button class="btn btn-outline btn-sm" data-eng="confirm-hours" data-id="${pid}" ${h.vol === h.confirmed ? "disabled" : ""}>Confirm ${h.vol} hours</button>`}</div>`
      : `<div class="row"><div><div class="eng-lbl">Your hours</div><div class="eng-big">${h.vol} of ${h.planned}</div><div class="small muted">${h.confirmed} confirmed by the nonprofit</div></div>
         ${ro ? "" : `<div class="eng-row"><input id="eng-hours" type="number" min="0" max="40" step="0.5" value="${E(h.vol)}" style="width:90px"><button class="btn btn-outline btn-sm" data-eng="hours" data-id="${pid}">Save hours</button></div>`}</div>`;

    const sumFields = c => {
      const f = c.fields || {};
      const rows = [["Progress", f.progress], ["Working well", f.working], ["Blockers", f.blocking], ["Support needed", f.support],
        ["Delivered", f.outcome], ["Result and next steps", f.result], ["Testimonial", f.consent ? "Consent given" : ""]];
      return `<div class="eng-summary">${rows.filter(r => r[1]).map(r => `<p><b>${r[0]}:</b> ${E(r[1])}</p>`).join("")}
        <p class="small muted">Submitted by the ${c.by === "ngo" ? "nonprofit" : "volunteer"} on ${E(c.submittedAt)}. Locked.</p></div>`;
    };
    const midForm = `<div id="eng-mid">
      <div class="eng-field"><span class="eng-lbl">How is the work going?</span>${radios("progress", ["Ahead", "On track", "Behind"])}</div>
      <div class="eng-field"><label for="eng-mw">What is working well?</label><textarea id="eng-mw" name="working"></textarea></div>
      <div class="eng-field"><label for="eng-mb">What is getting in the way?</label><textarea id="eng-mb" name="blocking"></textarea></div>
      <div class="eng-field"><label for="eng-ms">What support is needed?</label><textarea id="eng-ms" name="support"></textarea></div>
      <div class="eng-row" style="margin-top:14px"><span class="small muted">Each side fills this in separately.</span><button class="btn btn-primary" data-eng="checkin" data-id="${pid}" data-type="mid">Submit mid check-in</button></div></div>`;
    const endForm = `<div id="eng-end">
      <div class="eng-field"><span class="eng-lbl">What was delivered?</span>${radios("outcome", ["All of it", "Most of it", "Some of it"])}</div>
      <div class="eng-field"><label for="eng-er">What is the result, and what should happen next?</label><textarea id="eng-er" name="result"></textarea></div>
      <label class="small" style="display:flex;gap:8px;margin-top:12px"><input type="checkbox" name="consent"> We are happy for TSI to share a short quote about this project.</label>
      <div class="eng-row" style="margin-top:14px"><span class="small muted">Locked once submitted.</span><button class="btn btn-primary" data-eng="checkin" data-id="${pid}" data-type="end">Submit final check-in</button></div></div>`;
    const checkSlot = (title, c, gate, form) => `<section class="eng-card"><div class="row"><b>${title}</b><span class="small muted">Opens in week ${gate}</span></div>
      ${c ? sumFields(c) : (!ro && week >= gate ? form : lock(ro ? "Not submitted." : `Opens in week ${gate}. Both sides fill it in separately.`))}</section>`;

    const notes = (p.notes || []).map(n => `<div class="eng-note ${E(n.type)}"><div><b>${E(n.name)}</b> <span class="small muted">${E(n.when)}</span></div>
      <div class="small muted">${({ note: "Note", blocker: "Blocker", decision: "Decision", question: "Question" })[n.type] || "Note"}</div><p>${E(n.text)}</p></div>`).join("")
      || empty("No notes yet. Use this space for updates both sides should see.");
    const notesBox = ro ? "" : `<div class="eng-field" style="margin-top:0"><label for="eng-note">Write a note</label>
      <textarea id="eng-note" placeholder="Write an update, question or blocker"></textarea>
      <div class="eng-row"><select id="eng-note-type" style="width:auto"><option value="note">Note</option><option value="question">Question</option><option value="blocker">Blocker</option><option value="decision">Decision</option></select>
      <button class="btn btn-primary btn-sm" data-eng="note" data-id="${pid}">Post note</button></div></div>`;

    const foot = `<div class="eng-foot"><a class="btn btn-ghost" href="mailto:projects@tsicollective.org?subject=${encodeURIComponent(p.id + " help needed")}">Need help? Email the TSI coordinator</a>
      ${ro ? "" : confirmClose
        ? `<div class="eng-confirm"><span>Close this engagement? It will be marked complete for both sides, and the shared folder becomes view-only.</span>
           <div class="eng-row" style="justify-content:flex-start"><button class="btn btn-accent btn-sm" data-eng="close" data-id="${pid}">Yes, close it</button><button class="btn btn-ghost" data-eng="keep-open">Keep it open</button></div></div>`
        : `<button class="btn btn-ghost" data-eng="ask-close">Request to close</button>`}</div>`;

    const counterpart = isNgo
      ? `Volunteer: <b>${E(p.volName)}</b>`
      : `Nonprofit: <b>${E(p.ngo)}</b>${p.ngoContact ? " · Contact: " + E(p.ngoContact) : ""}`;

    return `<div class="eng-stack">
      <div class="eng-row" style="justify-content:flex-start">${ro ? pill("", "Previous project") : phasePill(p)}<span class="small muted">${pid} · ${E(p.category)}</span></div>
      <h1 style="margin-top:6px">${E(p.title)}</h1>
      <p class="small muted">${counterpart}</p>

      <section class="eng-card"><div class="row"><b>Where this project is</b><span class="small muted">${ro ? "Finished" : `Week ${week} of ${p.weeks}`}</span></div>
        <ol class="eng-stages">${stageHtml}</ol>
        <div class="eng-bar"><span style="width:${pct}%"></span></div>
        <p class="small muted" style="margin-top:8px">${heldCount} of ${p.weeks} sessions held.</p></section>

      ${shared}
      <section class="eng-card"><b>Sessions</b><div class="eng-list" style="margin-top:6px">${sessions || empty("Sessions appear once the project starts.")}</div></section>
      ${invitesHtml}
      <section class="eng-card"><b>Deliverables</b><div class="eng-list" style="margin-top:6px">${delivs || empty("Agreed in the first session.")}</div></section>
      <section class="eng-card"><b>Hours</b><div style="margin-top:8px">${hoursHtml}</div></section>
      ${checkSlot("Mid check-in", mid, midWeek, midForm)}
      ${checkSlot("Final check-in", end, p.weeks, endForm)}
      <section class="eng-card"><b>Notes</b>
        <p class="small muted" style="margin:4px 0 12px">Shared between the nonprofit and the volunteer. Notes can't be edited once posted. Add a follow-up instead.</p>
        <div style="margin-bottom:14px">${notes}</div>${notesBox}</section>
      ${foot}</div>`;
  }

  /* ---------- Post a need ---------- */
  function postForm(u) {
    if (u.role !== "NGO") return `${backLink("#/me", "My engagement")}<h1>Post a need</h1><p class="lede">Only nonprofit accounts can post needs.</p>`;
    const d = formDraft || { title: "", category: "Data Analysis", problem: "", skills: "", location: "Remote", weeks: 4, hours: "", deadline: "" };
    return `${backLink("#/me", "Back to my engagement")}
      <div class="page-head" style="padding-top:8px"><div class="eyebrow">Post a need</div><h1>What do you need help with?</h1>
        <p>Describe it in plain language. One need, one volunteer. Fields marked * are required.</p></div>
      ${formError ? UI.banner(E(formError), "err") : ""}
      <section class="eng-card eng-stack">
        ${field("eng-n-title", "Short title *", `<input id="eng-n-title" type="text" value="${E(d.title)}" placeholder="For example: Excel training for our team">`)}
        ${field("eng-n-category", "Type of help *", `<select id="eng-n-category">${CATS.map(c => `<option ${c === d.category ? "selected" : ""}>${E(c)}</option>`).join("")}</select>`)}
        ${field("eng-n-problem", "Describe the need *", `<textarea id="eng-n-problem" placeholder="What is the problem, and what would a good outcome look like?">${E(d.problem)}</textarea>`)}
        ${field("eng-n-skills", "Skills that would help", `<input id="eng-n-skills" type="text" value="${E(d.skills)}" placeholder="Comma separated, for example: Excel, Data Analysis">`)}
        <div class="eng-two">
          ${field("eng-n-location", "Location", `<input id="eng-n-location" type="text" value="${E(d.location)}">`)}
          ${field("eng-n-weeks", "Duration in weeks *", `<input id="eng-n-weeks" type="number" min="1" max="12" value="${E(d.weeks)}">`)}
        </div>
        <div class="eng-two">
          ${field("eng-n-hours", "Total volunteer hours *", `<input id="eng-n-hours" type="number" min="1" max="60" value="${E(d.hours)}">`, "Across all sessions, including prep.")}
          ${field("eng-n-deadline", "Completion deadline *", `<input id="eng-n-deadline" type="date" value="${E(d.deadline)}">`, "When the work needs to be finished.")}
        </div>
        <div class="eng-foot" style="border-top:0;margin-top:4px"><span class="small muted">Your organisation and contact are added automatically.</span>
          <button class="btn btn-accent" data-eng="post-need">Post this need</button></div>
      </section>`;
  }

  const val = id => { const el = document.getElementById(id); return el ? el.value.trim() : ""; };
  function readDraft() {
    return { title: val("eng-n-title"), category: val("eng-n-category"), problem: val("eng-n-problem"), skills: val("eng-n-skills"),
      location: val("eng-n-location"), weeks: val("eng-n-weeks"), hours: val("eng-n-hours"), deadline: val("eng-n-deadline") };
  }
  function readFields(box) {
    const f = {};
    if (!box) return f;
    box.querySelectorAll("[name]").forEach(el => {
      if (el.type === "radio") { if (el.checked) f[el.name] = el.value; }
      else if (el.type === "checkbox") f[el.name] = el.checked;
      else f[el.name] = el.value.trim();
    });
    return f;
  }

  /* ---------- Actions ---------- */
  const HANDLERS = {
    async apply(d) {
      if (await act("eng_apply", { project_id: d.id }, "Applied. The nonprofit will review applications.")) {
        if (typeof S !== "undefined") S.applied.add(d.id);
        refresh();
      }
    },
    async shortlist(d) { if (await act("eng_shortlist", { project_id: d.id, vol_email: d.vid })) refresh(); },
    async invite(d) { if (await act("eng_invite", { project_id: d.id, vol_email: d.vid }, "Invite sent. They have 48 hours to reply.")) refresh(); },
    async respond(d) {
      const accept = d.response === "accept";
      const res = await act("eng_respond_invite", { project_id: d.id, response: d.response },
        accept ? "Accepted. Calendar invites are going out." : "Invite declined.");
      if (!res) return;
      if (accept) go("#/me/" + d.id); else go("#/me");
    },
    async held(d) { if (await act("eng_session_held", { project_id: d.id, week: d.week })) refresh(); },
    async deliv(d) { if (await act("eng_deliverable", { project_id: d.id, deliverable_id: d.deliv })) refresh(); },
    async hours(d) {
      const v = document.getElementById("eng-hours").value;
      if (await act("eng_log_hours", { project_id: d.id, hours: v }, "Hours saved. The nonprofit will confirm them.")) refresh();
    },
    async "confirm-hours"(d) { if (await act("eng_confirm_hours", { project_id: d.id }, "Hours confirmed.")) refresh(); },
    async checkin(d) {
      const fields = readFields(document.getElementById("eng-" + d.type));
      const required = d.type === "mid" ? "progress" : "outcome";
      if (!fields[required]) { UI.toast("Please pick one of the options first."); return; }
      if (await act("eng_checkin", { project_id: d.id, type: d.type, fields }, "Check-in submitted. It is now locked.")) refresh();
    },
    async note(d) {
      const text = document.getElementById("eng-note").value.trim();
      if (!text) { UI.toast("Write something before posting."); return; }
      const type = document.getElementById("eng-note-type").value;
      if (await act("eng_note", { project_id: d.id, text, type }, "Note posted.")) refresh();
    },
    async resend(d) { if (await act("eng_resend_invites", { project_id: d.id }, "Invites resent.")) refresh(); },
    "ask-close"() { confirmClose = true; refresh(); },
    "keep-open"() { confirmClose = false; refresh(); },
    async close(d) {
      if (await act("eng_close", { project_id: d.id }, "Engagement closed. The shared folder is now view-only.")) { confirmClose = false; refresh(); }
    },
    async "post-need"() {
      const d = readDraft();
      formDraft = d; formError = "";
      if (!d.title || !d.problem || !d.hours || !d.deadline) {
        formError = "Title, description, total hours and a completion deadline are required.";
        return refresh();
      }
      const res = await call("eng_post_need", { title: d.title, category: d.category, problem: d.problem, skills: d.skills,
        location: d.location, weeks: d.weeks, hours: d.hours, deadline: d.deadline });
      if (res.status !== "success") { formError = res.message || "Could not post the need."; return refresh(); }
      formDraft = null; formError = "";
      UI.toast("Need posted. Volunteers can now apply.");
      go("#/me/" + res.project_id);
    }
  };

  document.addEventListener("click", async e => {
    const el = e.target.closest("[data-eng]");
    if (!el) return;
    const fn = HANDLERS[el.dataset.eng];
    if (!fn) return;
    e.preventDefault();
    el.disabled = true;
    try { await fn(el.dataset); } finally { el.disabled = false; }
  });

  return { render };
})();
