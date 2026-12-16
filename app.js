const STORAGE_KEY = "myhs_matches";
const SESSION_KEY = "myhs_logged_in";

const loginScreen = document.querySelector("#login-screen");
const app = document.querySelector("#app");
const matchForm = document.querySelector("#match-form");

document.querySelectorAll('input[type="number"]').forEach(input => {
  input.setAttribute("inputmode", "numeric");
});

function getMatches() {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
}

function saveMatches(matches) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(matches));
}

function formatDate(dateString) {
  if (!dateString) return "";
  return new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "short", year: "numeric" })
    .format(new Date(`${dateString}T12:00:00`));
}

function shortDate(dateString) {
  if (!dateString) return "";
  return new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "short" })
    .format(new Date(`${dateString}T12:00:00`));
}

function showToast(message) {
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  window.setTimeout(() => toast.classList.remove("show"), 2600);
}

function setView(viewName) {
  document.querySelectorAll(".view").forEach(view => view.classList.add("hidden"));
  document.querySelector(`#${viewName}-view`).classList.remove("hidden");
  document.querySelectorAll(".nav-item").forEach(item => item.classList.toggle("active", item.dataset.view === viewName));
  document.querySelector(".sidebar").classList.remove("open");

  const titles = {
    dashboard: ["MI TEMPORADA", "Resumen"],
    matches: ["HISTORIAL", "Mis partidos"],
    "new-match": ["NUEVO REGISTRO", "Añadir partido"]
  };
  document.querySelector("#view-kicker").textContent = titles[viewName][0];
  document.querySelector("#view-title").textContent = titles[viewName][1];

  if (viewName === "dashboard") renderDashboard();
  if (viewName === "matches") renderMatches();
}

function getResult(match) {
  const forTeam = match.playedFor === "visitor"
    ? Number(match.goalsVisitor ?? match.awayGoals)
    : Number(match.goalsLocal ?? match.homeGoals);
  const against = match.playedFor === "visitor"
    ? Number(match.goalsLocal ?? match.homeGoals)
    : Number(match.goalsVisitor ?? match.awayGoals);
  if (forTeam > against) return { label: "Victoria", className: "win" };
  if (forTeam < against) return { label: "Derrota", className: "loss" };
  return { label: "Empate", className: "draw" };
}

function getTeams(match) {
  return {
    local: match.localTeam || "Equipo local",
    visitor: match.visitorTeam || "Equipo visitante"
  };
}

function getScore(match) {
  return {
    local: Number(match.goalsLocal ?? match.homeGoals ?? 0),
    visitor: Number(match.goalsVisitor ?? match.awayGoals ?? 0)
  };
}

function getOpponent(match) {
  const teams = getTeams(match);
  if (match.playedFor === "visitor") return teams.local;
  if (match.playedFor === "local") return teams.visitor;
  return match.opponent || teams.visitor;
}

function renderTrendChart(containerId, matches, getValue, formatValue, emptyMessage, fixedMaximum) {
  const container = document.querySelector(`#${containerId}`);
  const values = matches.map(match => getValue(match));
  const availableValues = values.filter(value => value !== null);

  if (!matches.length || !availableValues.length) {
    container.innerHTML = `<div class="chart-empty">${emptyMessage}</div>`;
    return;
  }

  const maximum = fixedMaximum || Math.max(...availableValues, 1);
  container.innerHTML = matches.map((match, index) => {
    const value = values[index];
    const label = value === null ? "—" : formatValue(value);
    const height = value === null ? 3 : Math.max(4, (value / maximum) * 160);
    const opponent = escapeHtml(getOpponent(match));
    return `
      <div class="chart-column${value === null ? " no-chart-data" : ""}" title="${opponent}: ${value === null ? "sin intentos" : label}">
        <span class="chart-value">${label}</span>
        <div class="chart-bar" style="height:${height}px"></div>
        <span class="chart-label">${shortDate(match.matchDate)}</span>
      </div>
    `;
  }).join("");
}

function renderDashboard() {
  const matches = getMatches();
  const totalGoals = matches.reduce((sum, match) => sum + Number(match.goals || 0), 0);
  const totalAssists = matches.reduce((sum, match) => sum + Number(match.assists || 0), 0);
  const totalShots = matches.reduce((sum, match) => sum + Number(match.shots || 0), 0);
  const accuracy = totalShots ? `${((totalGoals / totalShots) * 100).toFixed(1)}%` : "—";

  document.querySelector("#total-matches").textContent = matches.length;
  document.querySelector("#total-goals").textContent = totalGoals;
  document.querySelector("#total-assists").textContent = totalAssists;
  document.querySelector("#accuracy").textContent = accuracy;
  document.querySelector("#goals-average").textContent = `${matches.length ? (totalGoals / matches.length).toFixed(1) : "0"} por partido`;
  document.querySelector("#assists-average").textContent = `${matches.length ? (totalAssists / matches.length).toFixed(1) : "0"} por partido`;

  const recent = [...matches]
    .sort((a, b) => a.matchDate.localeCompare(b.matchDate))
    .slice(-8);
  const noMatchesMessage = "Añade partidos para ver tu evolución";
  renderTrendChart("goals-chart", recent, match => Number(match.goals || 0), value => `${value}`, noMatchesMessage);
  renderTrendChart("minutes-chart", recent, match => Number(match.minutes || 0), value => `${value} min`, noMatchesMessage);
  renderTrendChart(
    "shooting-chart",
    recent,
    match => Number(match.shots || 0) > 0 ? (Number(match.goals || 0) / Number(match.shots)) * 100 : null,
    value => `${value.toFixed(1)}%`,
    "Registra tiros para calcular la efectividad",
    100
  );
  renderTrendChart("assists-chart", recent, match => Number(match.assists || 0), value => `${value}`, noMatchesMessage);
  renderTrendChart(
    "penalties-chart",
    recent,
    match => Number(match.penaltiesAttempted || 0) > 0
      ? (Number(match.penaltiesScored || 0) / Number(match.penaltiesAttempted)) * 100
      : null,
    value => `${value.toFixed(1)}%`,
    "Registra lanzamientos de 7 m para ver su efectividad",
    100
  );
  renderTrendChart("steals-chart", recent, match => Number(match.steals || 0), value => `${value}`, noMatchesMessage);

  const recentMatches = [...matches].sort((a, b) => b.matchDate.localeCompare(a.matchDate)).slice(0, 4);
  const recentContainer = document.querySelector("#recent-matches");
  recentContainer.innerHTML = recentMatches.length ? recentMatches.map(match => {
    const result = getResult(match);
    const opponent = getOpponent(match);
    const score = getScore(match);
    return `
      <div class="recent-match">
        <div class="match-badge">${opponent.slice(0, 2).toUpperCase()}</div>
        <div class="match-info">
          <strong>${escapeHtml(opponent)}</strong>
          <small>${formatDate(match.matchDate)} · ${match.goals} goles</small>
        </div>
        <div class="score ${result.className}">
          ${score.local}-${score.visitor}
        </div>
      </div>
    `;
  }).join("") : '<div class="empty-state"><strong>Sin partidos</strong>Tu historial aparecerá aquí.</div>';
}

function renderMatches(query = "") {
  const normalizedQuery = query.trim().toLowerCase();
  function searchableMatch(match) {
    const teams = getTeams(match);
    return `${teams.local} ${teams.visitor} ${match.opponent || ""} ${match.comment || ""}`.toLowerCase();
  }
  const matches = [...getMatches()]
    .filter(match => searchableMatch(match).includes(normalizedQuery))
    .sort((a, b) => b.matchDate.localeCompare(a.matchDate));

  const container = document.querySelector("#matches-list");
  container.innerHTML = matches.length ? matches.map(match => {
    const result = getResult(match);
    const opponent = getOpponent(match);
    const score = getScore(match);
    const teams = getTeams(match);
    const playerTeam = match.playedFor === "visitor" ? teams.visitor : teams.local;
    return `
      <article class="match-row">
        <div class="match-badge">${opponent.slice(0, 2).toUpperCase()}</div>
        <div class="match-info">
          <strong>${escapeHtml(teams.local)} vs ${escapeHtml(teams.visitor)}</strong>
          <small>${formatDate(match.matchDate)} · ${escapeHtml(playerTeam)} · ${escapeHtml(match.position)} · Global ${formatStars(match.feelingGlobal ?? match.feeling)} · Ataque ${formatStars(match.feelingAttack)} · Defensa ${formatStars(match.feelingDefense)}</small>
          <button class="match-open-button" type="button" data-match-id="${escapeHtml(match.id)}">Ver estadísticas</button>
        </div>
        <div class="match-details">${match.goals} goles · ${match.assists} asistencias · ${match.minutes} min</div>
        <div class="score ${result.className}">${score.local}-${score.visitor}<br><small>${result.label}</small></div>
      </article>
    `;
  }).join("") : '<div class="empty-state"><strong>No hay partidos</strong>Prueba otra búsqueda o añade un nuevo partido.</div>';
}

function detailStat(label, value) {
  return `<div class="detail-stat"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`;
}

function renderMatchDetails(match) {
  const teams = getTeams(match);
  const score = getScore(match);
  const opponent = getOpponent(match);
  const playerTeam = match.playedFor === "visitor" ? teams.visitor : teams.local;
  const position = match.position || "Sin indicar";
  const goals = Number(match.goals || 0);
  const shots = Number(match.shots || 0);
  const shootingAccuracy = shots ? `${((goals / shots) * 100).toFixed(1)}%` : "—";
  const rating = (field, legacyField) => formatStars(match[field] ?? match[legacyField]);
  const statGroup = (title, stats) => `
    <section class="detail-group">
      <h3>${title}</h3>
      <div class="detail-stats">${stats.join("")}</div>
    </section>
  `;

  document.querySelector("#match-detail-title").textContent = `${teams.local} ${score.local}–${score.visitor} ${teams.visitor}`;
  document.querySelector("#match-detail-subtitle").textContent =
    `${formatDate(match.matchDate)} · Jugaste con ${playerTeam} · ${getResult(match).label}`;

  document.querySelector("#match-detail-content").innerHTML = `
    ${statGroup("Participación", [
      detailStat("Jugaste", match.played || "Sí"),
      detailStat("Minutos", `${Number(match.minutes || 0)} min`),
      detailStat("Posición", position),
      detailStat("Titular primera parte", match.startedFirstHalf ? "Sí" : "No"),
      detailStat("Titular segunda parte", match.startedSecondHalf ? "Sí" : "No"),
      detailStat("Sensación global", rating("feelingGlobal", "feeling"))
    ])}
    ${statGroup("Ataque", [
      detailStat("Goles totales", goals),
      detailStat("Goles en contrataque", Number(match.goalsCounterAttack || 0)),
      detailStat("Goles desde tu posición", Number(match.goalsFromPosition || 0)),
      detailStat("Goles de penalti", Number(match.goalsPenalty ?? match.penaltiesScored ?? 0)),
      detailStat("Tiros", shots),
      detailStat("Tiros fallados", Number(match.shotsMissed ?? Math.max(shots - goals, 0))),
      detailStat("Efectividad de tiro", shootingAccuracy),
      detailStat("Asistencias", Number(match.assists || 0)),
      detailStat("Pérdidas de balón", Number(match.turnovers || 0)),
      detailStat("Penaltis lanzados", Number(match.penaltiesAttempted || 0)),
      detailStat("Penaltis metidos", Number(match.penaltiesScored || 0)),
      detailStat("Penaltis fallados", Number(match.penaltiesMissed || 0)),
      detailStat("Penaltis provocados", Number(match.penaltiesProvoked || 0)),
      detailStat("Expulsiones provocadas", Number(match.expulsionsProvoked || 0)),
      detailStat("Sensación en ataque", rating("feelingAttack"))
    ])}
    ${statGroup("Defensa", [
      detailStat("Robos", Number(match.steals || 0)),
      detailStat("Penaltis cometidos", Number(match.penaltiesConceded || 0)),
      detailStat("Exclusiones propias (2 min)", Number(match.twoMinutes || 0)),
      detailStat("Tarjetas amarillas", Number(match.yellowCards || 0)),
      detailStat("Tarjetas azules", Number(match.blueCards || 0)),
      detailStat("Tarjetas rojas", Number(match.redCards || 0)),
      detailStat("Sensación en defensa", rating("feelingDefense"))
    ])}
    ${position === "Portero" ? statGroup("Portero", [
      detailStat("Tiros recibidos", Number(match.shotsFaced || 0)),
      detailStat("Paradas", Number(match.saves || 0)),
      detailStat("Goles encajados", Number(match.keeperGoalsConceded || 0)),
      detailStat("Efectividad de paradas", match.keeperSavePercentage || "0%"),
      detailStat("Penaltis recibidos", Number(match.keeperPenaltiesFaced || 0)),
      detailStat("Penaltis parados", Number(match.keeperPenaltySaves || 0)),
      detailStat("Goles de penalti encajados", Number(match.keeperPenaltiesConceded || 0)),
      detailStat("Efectividad en penaltis", match.keeperPenaltySavePercentage || "0%")
    ]) : ""}
    ${statGroup("Después del partido", [
      detailStat("Sustituido", match.substituted ? "Sí" : "No"),
      detailStat("Lesión", match.injured ? "Sí" : "No")
    ])}
    <section class="detail-group">
      <h3>Comentario</h3>
      <p class="detail-comment">${escapeHtml(match.comment || "Sin comentario.")}</p>
    </section>
  `;

  document.querySelector("#match-detail-dialog").showModal();
}

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatStars(value) {
  const rating = Math.max(0, Math.min(5, Number(value || 0)));
  return "★".repeat(rating) + "☆".repeat(5 - rating);
}

document.querySelector("#login-form").addEventListener("submit", event => {
  event.preventDefault();
  sessionStorage.setItem(SESSION_KEY, "true");
  loginScreen.classList.add("hidden");
  app.classList.remove("hidden");
  renderDashboard();
});

document.querySelector("#toggle-password").addEventListener("click", event => {
  const password = document.querySelector("#password");
  const showing = password.type === "text";
  password.type = showing ? "password" : "text";
  event.currentTarget.textContent = showing ? "Ver" : "Ocultar";
});

document.querySelector("#logout-button").addEventListener("click", () => {
  sessionStorage.removeItem(SESSION_KEY);
  app.classList.add("hidden");
  loginScreen.classList.remove("hidden");
});

document.querySelector("#menu-button").addEventListener("click", () => {
  document.querySelector(".sidebar").classList.toggle("open");
});

document.querySelectorAll("[data-view]").forEach(button => {
  button.addEventListener("click", () => setView(button.dataset.view));
});

function updateGoalkeeperStats() {
  const shotsFaced = Number(matchForm.elements.shotsFaced.value || 0);
  const saves = Number(matchForm.elements.saves.value || 0);
  const penaltiesFaced = Number(matchForm.elements.keeperPenaltiesFaced.value || 0);
  const penaltySaves = Number(matchForm.elements.keeperPenaltySaves.value || 0);

  document.querySelector("#keeper-goals-conceded").value = Math.max(shotsFaced - saves, 0);
  document.querySelector("#keeper-save-percentage").value =
    `${shotsFaced ? ((saves / shotsFaced) * 100).toFixed(1) : "0.0"}%`;
  document.querySelector("#keeper-penalties-conceded").value = Math.max(penaltiesFaced - penaltySaves, 0);
  document.querySelector("#keeper-penalty-save-percentage").value =
    `${penaltiesFaced ? ((penaltySaves / penaltiesFaced) * 100).toFixed(1) : "0.0"}%`;
}

function updateGoalkeeperSection(clearWhenHidden) {
  const section = document.querySelector("#goalkeeper-section");
  const isGoalkeeper = matchForm.elements.position.value === "Portero";
  section.classList.toggle("hidden", !isGoalkeeper);
  section.disabled = !isGoalkeeper;

  if (!isGoalkeeper && clearWhenHidden) {
    section.querySelectorAll('input[type="number"]').forEach(input => {
      input.value = input.defaultValue;
    });
  }
  updateGoalkeeperStats();
}

matchForm.elements.position.addEventListener("change", () => updateGoalkeeperSection(true));
document.querySelectorAll("#goalkeeper-section input[type='number']:not([readonly])").forEach(input => {
  input.addEventListener("input", updateGoalkeeperStats);
});
updateGoalkeeperSection(false);

function updateGoalTotal() {
  const counter = Number(document.querySelector('[name="goalsCounterAttack"]').value || 0);
  const position = Number(document.querySelector('[name="goalsFromPosition"]').value || 0);
  const penalty = Number(document.querySelector('[name="goalsPenalty"]').value || 0);
  const total = counter + position + penalty;
  document.querySelector("#goals-total").value = total;
  updateMissedShots();
}

function updateMissedShots() {
  const shots = Number(matchForm.elements.shots.value || 0);
  const goals = Number(matchForm.elements.goals.value || 0);
  document.querySelector("#shots-missed").value = Math.max(shots - goals, 0);
}

document.querySelectorAll(".goal-breakdown").forEach(input => {
  input.addEventListener("input", updateGoalTotal);
});
matchForm.elements.shots.addEventListener("input", updateMissedShots);

function updatePenaltyStats() {
  const attempted = Number(document.querySelector("#penalties-attempted").value || 0);
  const scored = Number(document.querySelector("#penalties-scored").value || 0);
  document.querySelector("#penalties-missed").value = Math.max(attempted - scored, 0);
  document.querySelector("#goals-penalty").value = scored;
  updateGoalTotal();
}

document.querySelector("#penalties-attempted").addEventListener("input", updatePenaltyStats);
document.querySelector("#penalties-scored").addEventListener("input", updatePenaltyStats);

matchForm.addEventListener("submit", event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(matchForm).entries());
  data.substituted = matchForm.elements.substituted.checked;
  data.injured = matchForm.elements.injured.checked;
  data.startedFirstHalf = matchForm.elements.startedFirstHalf.checked;
  data.startedSecondHalf = matchForm.elements.startedSecondHalf.checked;

  if (!data.localTeam.trim() || !data.visitorTeam.trim()) {
    showToast("Introduce el equipo local y el visitante");
    return;
  }
  if (data.localTeam.trim().toLowerCase() === data.visitorTeam.trim().toLowerCase()) {
    showToast("Los equipos local y visitante deben ser diferentes");
    return;
  }

  data.localTeam = data.localTeam.trim();
  data.visitorTeam = data.visitorTeam.trim();

  const numericFields = ["goalsLocal", "goalsVisitor", "minutes", "goals", "goalsCounterAttack", "goalsFromPosition", "goalsPenalty", "shots", "assists", "penaltiesAttempted", "penaltiesScored", "penaltiesMissed", "penaltiesProvoked", "penaltiesConceded", "turnovers", "steals", "twoMinutes", "yellowCards", "blueCards", "redCards", "expulsionsProvoked", "feelingGlobal", "feelingAttack", "feelingDefense", "shotsFaced", "saves", "keeperGoalsConceded", "keeperPenaltiesFaced", "keeperPenaltySaves", "keeperPenaltiesConceded"];
  numericFields.forEach(field => data[field] = Number(data[field] || 0));
  data.goalsPenalty = data.penaltiesScored;
  data.penaltiesMissed = Math.max(data.penaltiesAttempted - data.penaltiesScored, 0);
  data.goals = data.goalsCounterAttack + data.goalsFromPosition + data.goalsPenalty;
  data.shotsMissed = Math.max(data.shots - data.goals, 0);
  data.keeperGoalsConceded = Math.max(data.shotsFaced - data.saves, 0);
  data.keeperSavePercentage = `${data.shotsFaced ? ((data.saves / data.shotsFaced) * 100).toFixed(1) : "0.0"}%`;
  data.keeperPenaltiesConceded = Math.max(data.keeperPenaltiesFaced - data.keeperPenaltySaves, 0);
  data.keeperPenaltySavePercentage = `${data.keeperPenaltiesFaced ? ((data.keeperPenaltySaves / data.keeperPenaltiesFaced) * 100).toFixed(1) : "0.0"}%`;

  if (data.goals > data.shots) {
    showToast("Los goles no pueden superar los tiros");
    return;
  }
  if (data.penaltiesScored > data.penaltiesAttempted) {
    showToast("Los penaltis metidos no pueden superar los lanzados");
    return;
  }
  if (data.position === "Portero" && data.saves > data.shotsFaced) {
    showToast("Las paradas no pueden superar los tiros recibidos");
    return;
  }
  if (data.position === "Portero" && data.keeperPenaltySaves > data.keeperPenaltiesFaced) {
    showToast("Los penaltis parados no pueden superar los recibidos");
    return;
  }
  data.id = `${Date.now()}`;
  const matches = getMatches();
  matches.push(data);
  saveMatches(matches);
  matchForm.reset();
  updateGoalkeeperSection(false);
  document.querySelector("#match-date").value = new Date().toISOString().slice(0, 10);
  document.querySelector("#goals-total").value = "0";
  showToast("Partido guardado");
  setView("dashboard");
});

document.querySelector("#cancel-match").addEventListener("click", () => setView("dashboard"));
document.querySelector("#match-search").addEventListener("input", event => renderMatches(event.target.value));
document.querySelector("#matches-list").addEventListener("click", event => {
  const button = event.target.closest("[data-match-id]");
  if (!button) return;
  const match = getMatches().find(item => String(item.id) === button.dataset.matchId);
  if (match) renderMatchDetails(match);
});
document.querySelector("#close-match-detail").addEventListener("click", () => {
  document.querySelector("#match-detail-dialog").close();
});

const today = new Date();
document.querySelector("#match-date").value = today.toISOString().slice(0, 10);

if (sessionStorage.getItem(SESSION_KEY) === "true") {
  loginScreen.classList.add("hidden");
  app.classList.remove("hidden");
  renderDashboard();
}
