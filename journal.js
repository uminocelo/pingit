const journal = q("#journal");
const journalRefresh = q("#update-journal");
const tabs = Array.from(journal.querySelectorAll("[role=tab]"));
const report = q("#report");
let selectedView = 0,
  stopPortrait,
  portraitKey;
const numeric = (value) => value.toLocaleString();
const percent = (value) =>
  value > 0 && value < 0.001 ? "<0.1%" : (value * 100).toFixed(1) + "%";
const dateLabel = (value) =>
  new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

function reportLine(label, value, share) {
  const line = document.createElement("div");
  line.className = "metric";
  const key = document.createElement("span"),
    number = document.createElement("b");
  key.textContent = label;
  number.textContent = value;
  line.append(key, number);
  if (share != null) {
    const bar = document.createElement("i");
    bar.style.width = 100 * share + "%";
    line.append(bar);
  }
  report.append(line);
}
function note(text) {
  const p = document.createElement("p");
  p.textContent = text;
  report.append(p);
}
function syncChanges({ comparison, synced }) {
  if (!comparison) {
    note("XP changes will appear after two complete syncs.");
    return;
  }
  const signed = (value) => (value > 0 ? "+" : "") + numeric(value);
  note(
    "Complete syncs · " +
      dateLabel(comparison.since) +
      " → " +
      dateLabel(synced),
  );
  reportLine("Change in current XP", signed(comparison.total) + " XP");
  const labels = {
    repositories: "Repositories",
    stars: "Stars",
    commits: "Public commits",
    languages: "Languages",
    pages: "GitHub Pages",
    profile: "Profile repository",
  };
  for (const [key, value] of Object.entries(comparison.xp)) {
    if (value) reportLine(labels[key], signed(value) + " XP");
  }
  const { years, cutoffs } = comparison;
  if (years.length && cutoffs) {
    note(
      "Commit cutoff · " +
        (cutoffs.previous === cutoffs.current
          ? cutoffs.current
          : cutoffs.previous + " → " + cutoffs.current),
    );
  }
  for (const { year, delta, window } of years) {
    reportLine(year + " public commits", signed(delta));
    if (window === "same")
      note("GitHub revised the count for the same time window.");
    else if (window === "advanced")
      note(
        "The window extended. Changes can include new activity and revisions.",
      );
    else note("Earlier cutoff unavailable. This change may include revisions.");
  }
}
function renderReport() {
  const scroll = report.scrollTop;
  report.replaceChildren();
  if (!snapshot?.preview) {
    note(
      snapshot?.state === "unavailable"
        ? "GitHub data sync is unavailable. You can still play both games."
        : "Waiting for a complete GitHub sync. You can keep playing.",
    );
    return;
  }
  const { preview, traits, genetics, languages, history, earned } = snapshot;
  if (selectedView === 0) {
    const { xp } = preview;
    if (snapshot.carried) note("GitHub preview for @" + account.login);
    for (const [label, value] of [
      ["Public repositories", xp.repositories],
      ["Stars received", xp.stars],
      ["Lifetime commits", xp.commits],
      ["Languages", xp.languages],
      ["GitHub Pages", xp.pages],
      ["Profile repository", xp.profile],
    ])
      reportLine(label, numeric(value) + " XP");
    reportLine("Current total", numeric(preview.total) + " XP");
    if (earned && earned.total > preview.total)
      note(
        "Your highest total sets your stage. A lower current total never takes it away.",
      );
  } else if (selectedView === 1) {
    note(
      languages.length
        ? languages.length +
            " languages · Share of programming bytes in public, non-fork repositories."
        : "No programming languages found.",
    );
    for (const { name, share } of languages)
      reportLine(name, percent(share), share);
  } else if (selectedView === 2) {
    const body = pinmonPicture.body(snapshot.origin);
    if (body) {
      const { elements } = snapshot.origin;
      const pairs = pinmonGenes.combine(elements);
      note(
        `${snapshot.carried ? "This" : "Your"} pinmon hatched as ${/^[aeiou]/.test(body.dna) ? "an" : "a"} ${body.dna} ${body.form === "upright" || body.form === "walker" ? "creature" : body.form}. Its body stays through every stage.`,
      );
      reportLine("Elements", elements.join(" · ") || "None yet");
      if (pairs.length) reportLine("Combinations", pairs.join(" · "));
    } else if (genetics) {
      const { eyes, ears, silhouette, markings } = genetics.base;
      note(
        (snapshot.carried
          ? "This pinmon’s GitHub ID gives it "
          : "Your GitHub ID gives pinmon ") +
          eyes +
          " eyes, " +
          ears +
          " ears, a " +
          silhouette +
          " shape and " +
          markings +
          ". These stay through every stage.",
      );
    } else note("Sign in with GitHub to get permanent features.");
    for (const [pool, text] of [
      ["types", body ? "Language types." : "Language types tint the markings."],
      [
        "paradigms",
        body
          ? "Programming paradigms teach the elements."
          : "Programming paradigms color the movement trails.",
      ],
    ]) {
      note(text + " Each language divides its share among its tags.");
      for (const [name, share] of Object.entries(traits[pool]).sort(
        (a, b) => b[1] - a[1],
      ))
        reportLine(
          name === "neutral" ? "Neutral · missing tags" : name,
          percent(share),
          share,
        );
    }
  } else {
    if (!earned) note("Sign in with GitHub to save your evolution history.");
    else {
      syncChanges(snapshot);
      note("First recorded on Pingit");
      for (const stage of forms) {
        const event = history.find((h) => h.stage === stage);
        reportLine(stage, event ? dateLabel(event.earnedAt) : "Locked");
      }
    }
  }
  report.scrollTop = scroll;
}
function selectView(i) {
  selectedView = (i + tabs.length) % tabs.length;
  tabs.forEach((tab, index) => {
    tab.setAttribute("aria-selected", index === selectedView);
    tab.tabIndex = index === selectedView ? 0 : -1;
  });
  report.setAttribute("aria-labelledby", tabs[selectedView].id);
  report.scrollTop = 0;
  renderReport();
  tabs[selectedView].focus({ preventScroll: true });
}
function renderJournal(status) {
  const { earned, preview, synced, stale, refreshAt, retryAt, state } =
    snapshot;
  const { carried } = snapshot;
  const progress = earned ?? carried ?? preview;
  const index = Math.max(0, forms.indexOf(progress?.stage));
  const key = JSON.stringify([
    index,
    snapshot.genetics,
    snapshot.traits,
    snapshot.origin,
  ]);
  if (portraitKey !== key) {
    stopPortrait?.();
    portraitKey = key;
    const portrait = q("#portrait");
    portrait.innerHTML = poseArt(index);
    stopPortrait = animateForm(portrait, index, false, journal);
  }
  q("#owner").textContent =
    "@" +
    account.login +
    (account.verified
      ? ""
      : carried
        ? " · Card from @" + carried.owner
        : " · Preview");
  q("#form").textContent = progress?.stage ?? "pinmon";
  q("#earned").textContent = progress
    ? numeric(progress.total) +
      (earned || carried ? " XP earned" : " XP preview")
    : "XP pending";
  const bar = q("#journey");
  bar.hidden = !progress;
  if (progress) {
    const floor = snapshot.thresholds[index];
    bar.max = progress.remaining
      ? progress.total - floor + progress.remaining
      : 1;
    bar.value = progress.remaining ? progress.total - floor : 1;
  }
  q("#goal").textContent = !progress
    ? ""
    : carried
      ? "Evolves on @" + carried.owner + "’s GitHub account"
      : progress.remaining
        ? numeric(progress.remaining) + " XP to " + forms[index + 1]
        : "Final stage reached";
  const details = [status];
  if (synced)
    details.push(
      (stale ? "Last complete sync " : "Synced ") + dateLabel(synced),
    );
  if (state === "waiting" && retryAt)
    details.push("Retry after " + dateLabel(retryAt));
  else if (refreshAt > Date.now() && !busyStates.includes(state))
    details.push("Refresh after " + dateLabel(refreshAt));
  q("#freshness").textContent = details.join(" · ");
  journalRefresh.disabled =
    state === "unavailable" ||
    busyStates.includes(state) ||
    refreshAt > Date.now();
  renderReport();
}
function openJournal() {
  journal.showModal();
  selectView(0);
  if (snapshot) showSync();
  else q("#freshness").textContent = "Checking GitHub sync…";
  loadSync();
}
tabs.forEach((tab, i) => {
  tab.id = "journal-tab-" + i;
  tab.setAttribute("aria-controls", "report");
  tab.onclick = () => selectView(i);
});
journalRefresh.onclick = () => loadSync("manual");
q("#exit-journal").onclick = () => journal.close();
journal.addEventListener("close", () => {
  stopPortrait?.();
  portraitKey = null;
  if (active) {
    q("section [aria-current=true]").focus({ preventScroll: true });
    checkReveal();
  }
});
function journalInput(x, y, confirm, back) {
  if (back) journal.close();
  else if (x) selectView(selectedView + x);
  else if (y) report.scrollBy(0, y * Math.max(64, report.clientHeight * 0.7));
  else if (confirm && !journalRefresh.disabled) journalRefresh.click();
}
journal.addEventListener("keydown", (e) => {
  const direction = arrows[e.key];
  if (direction) {
    e.preventDefault();
    journalInput(...direction);
  }
});
