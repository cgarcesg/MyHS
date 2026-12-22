const APP_VERSION = "2026.12.22.2";
const loginScreen = document.querySelector("#login-screen");
const app = document.querySelector("#app");
const matchForm = document.querySelector("#match-form");
const authMessage = document.querySelector("#auth-message");
const config = window.MYHS_SUPABASE_CONFIG;
const hasSupabaseConfig = Boolean(
  window.supabase &&
  config &&
  typeof config.url === "string" &&
  typeof config.anonKey === "string" &&
  config.url &&
  config.anonKey &&
  !config.url.startsWith("PEGA_AQUI_") &&
  !config.anonKey.startsWith("PEGA_AQUI_")
);
let supabaseClient = null;
let supabaseInitError = "";
if (hasSupabaseConfig) {
  try {
    supabaseClient = window.supabase.createClient(config.url, config.anonKey);
  } catch (error) {
    supabaseInitError = error.message;
  }
}
const supabaseReady = Boolean(supabaseClient);
let matchesCache = [];
let currentUser = null;
let loadedUserId = null;
let myGroups = [];
let isSuperAdmin = false;

document.querySelectorAll(".app-version").forEach(element => {
  element.textContent = `Versión ${APP_VERSION}`;
});

document.querySelectorAll('input[type="number"]').forEach(input => {
  input.setAttribute("inputmode", "numeric");
});

function getMatches() {
  return matchesCache;
}

async function loadMatches() {
  if (!supabaseClient || !currentUser) return;

  const { data, error } = await supabaseClient.rpc("get_visible_matches");
  if (error) throw error;

  matchesCache = data.map(row => ({
    ...row.data,
    id: row.match_id,
    matchDate: row.match_date || row.data.matchDate,
    ownerUserId: row.owner_user_id,
    ownerName: row.owner_name
  }));
}

async function loadMyGroups() {
  const { data, error } = await supabaseClient.rpc("get_my_groups");
  if (error) throw error;
  myGroups = data.map(group => ({
    id: group.group_id,
    name: group.name,
    isDefault: group.is_default
  }));
  renderGroupCheckboxes("#match-share-groups", "match-share-group");
  renderGroupCheckboxes("#invite-group-checkboxes", "invite-group");
}

async function createMatch(match, groupIds) {
  const { data: matchId, error } = await supabaseClient.rpc("create_match_with_shares", {
    p_match_date: match.matchDate,
    p_data: match,
    p_group_ids: groupIds
  });
  if (error) throw error;
  return matchId;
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

function displayGroupName(name) {
  const upperName = String(name || "").toLocaleUpperCase("es-ES");
  if (
    upperName === "COMPAÑEROS DE EQUIPO" ||
    upperName === "COMPA\u00c3\u2018EROS DE EQUIPO" ||
    upperName === "COMPA\u00c3\u0091EROS DE EQUIPO"
  ) {
    return "COMPAÑEROS DE EQUIPO";
  }
  return name;
}

function displayGroupNames(names) {
  return (names || []).map(displayGroupName).join(", ");
}

function showToast(message) {
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  window.setTimeout(() => toast.classList.remove("show"), 2600);
}

function setAuthMessage(message, type = "") {
  authMessage.textContent = message;
  authMessage.className = `auth-message ${type}`.trim();
}

function getAuthErrorMessage(error) {
  const messages = {
    invalid_credentials: "Correo o contraseña incorrectos.",
    email_not_confirmed: "Confirma tu correo antes de iniciar sesión.",
    user_already_exists: "Ya existe una cuenta con ese correo. Prueba a iniciar sesión.",
    weak_password: "La contraseña es demasiado débil. Usa al menos 6 caracteres."
  };
  return messages[error.code] || error.message || "No se pudo completar la autenticación.";
}

function showSignedInUser(user) {
  const email = user.email || "Jugador";
  const initials = email.split("@")[0].slice(0, 2).toUpperCase();
  document.querySelector(".profile .avatar").textContent = initials;
  document.querySelector(".profile strong").textContent = email;
  document.querySelector(".profile small").textContent = "MyHS";
}

async function importLocalMatchesIfNeeded() {
  let localMatches;
  try {
    localMatches = JSON.parse(localStorage.getItem("myhs_matches") || "[]");
  } catch {
    throw new Error("No se pudieron leer los partidos guardados en este navegador.");
  }
  if (!Array.isArray(localMatches) || localMatches.length === 0) return;

  const shouldImport = window.confirm(
    `Hay ${localMatches.length} partido(s) guardado(s) en este navegador. ¿Quieres copiarlos a tu cuenta de MyHS para verlos en tus otros dispositivos?`
  );
  if (!shouldImport) {
    showToast("Los partidos antiguos siguen guardados solo en este navegador.");
    return;
  }

  const matchesToImport = localMatches.filter(match => match.matchDate);
  if (matchesToImport.length === 0) {
    showToast("No se encontraron partidos antiguos con una fecha válida para importar.");
    return;
  }

  const { data, error } = await supabaseClient.rpc("import_my_local_matches", {
    p_matches: matchesToImport
  });
  if (error) throw error;

  await loadMatches();
  showToast(`${data} partido(s) importado(s) a tu cuenta.`);
}

async function handleSignedIn(user) {
  if (loadedUserId === user.id) return;
  currentUser = user;
  loadedUserId = user.id;
  matchesCache = [];
  isSuperAdmin = false;
  loginScreen.classList.add("hidden");
  app.classList.remove("hidden");
  showSignedInUser(user);
  try {
    isSuperAdmin = await callRpc("myhs_is_superadmin");
    await loadMatches();
    await loadMyGroups();
    const ownMatches = matchesCache.filter(match => match.ownerUserId === currentUser.id);
    if (ownMatches.length === 0) await importLocalMatchesIfNeeded();
    renderDashboard();
    if (new URLSearchParams(window.location.search).has("invite")) setView("sharing");
  } catch (error) {
    loadedUserId = null;
    showToast(`No se pudieron cargar los partidos: ${error.message}`);
  }
}

function handleSignedOut() {
  currentUser = null;
  loadedUserId = null;
  isSuperAdmin = false;
  matchesCache = [];
  myGroups = [];
  app.classList.add("hidden");
  loginScreen.classList.remove("hidden");
  document.querySelector("#login-form").reset();
}

function initializeSupabaseAuth() {
  if (!supabaseReady) {
    const message = supabaseInitError
      ? `Revisa la configuración de Supabase: ${supabaseInitError}`
      : "Configura la URL y la clave pública de Supabase en supabase-config.js para activar el acceso.";
    setAuthMessage(message, "error");
    document.querySelector("#login-button").disabled = true;
    document.querySelector("#signup-button").disabled = true;
    return;
  }

  supabaseClient.auth.onAuthStateChange((event, session) => {
    window.setTimeout(() => {
      if (session?.user) {
        handleSignedIn(session.user);
        if (event === "SIGNED_IN") recordLoginActivity();
      } else if (event === "SIGNED_OUT") {
        handleSignedOut();
      }
    }, 0);
  });

  supabaseClient.auth.getSession().then(({ data, error }) => {
    if (error) {
      setAuthMessage(`No se pudo comprobar la sesión: ${error.message}`, "error");
      return;
    }
    if (data.session?.user) handleSignedIn(data.session.user);
  }).catch(error => {
    setAuthMessage(`No se pudo conectar con Supabase: ${error.message}`, "error");
  });
}

async function recordLoginActivity() {
  try {
    await callRpc("record_my_login");
  } catch (error) {
    console.error("Could not record MyHS login activity.", error);
    showToast("Sesión iniciada, pero no se pudo registrar la actividad de uso.");
  }
}

function setView(viewName) {
  document.querySelectorAll(".view").forEach(view => view.classList.add("hidden"));
  document.querySelector(`#${viewName}-view`).classList.remove("hidden");
  document.querySelectorAll(".nav-item").forEach(item => item.classList.toggle("active", item.dataset.view === viewName));
  document.querySelector(".sidebar").classList.remove("open");

  const titles = {
    dashboard: ["MI TEMPORADA", "Resumen"],
    matches: ["HISTORIAL", "Mis partidos"],
    "new-match": ["NUEVO REGISTRO", "Añadir partido"],
    sharing: ["PRIVACIDAD", "Seguidores y grupos"]
  };
  document.querySelector("#view-kicker").textContent = titles[viewName][0];
  document.querySelector("#view-title").textContent = titles[viewName][1];

  if (viewName === "dashboard") renderDashboard();
  if (viewName === "matches") renderMatches();
  if (viewName === "sharing") renderSharing();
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
    local: typeof match.localTeam === "string" && match.localTeam.trim() ? match.localTeam : "Equipo local",
    visitor: typeof match.visitorTeam === "string" && match.visitorTeam.trim() ? match.visitorTeam : "Equipo visitante"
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
  return typeof match.opponent === "string" && match.opponent ? match.opponent : teams.visitor;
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
  const allMatches = getMatches();
  const owners = new Map();
  if (currentUser) owners.set(currentUser.id, currentUser.email || "Mis estadísticas");
  allMatches.forEach(match => owners.set(match.ownerUserId, match.ownerName || "Jugador"));

  const ownerFilter = document.querySelector("#dashboard-owner-filter");
  const previousOwner = ownerFilter.value || currentUser?.id;
  ownerFilter.innerHTML = [...owners.entries()]
    .map(([id, name]) => `<option value="${escapeHtml(id)}">${id === currentUser?.id ? "Mis estadísticas" : escapeHtml(name)}</option>`)
    .join("");

  let selectedOwner = [...owners.keys()].includes(previousOwner) ? previousOwner : "";
  if (!selectedOwner) {
    selectedOwner = owners.has(currentUser?.id) ? currentUser.id : (owners.keys().next().value || "");
  }
  ownerFilter.value = selectedOwner;
  const matches = allMatches.filter(match => match.ownerUserId === selectedOwner);
  ownerFilter.onchange = () => renderDashboard();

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
        <div class="match-badge">${escapeHtml(opponent.slice(0, 2).toUpperCase())}</div>
        <div class="match-info">
          <strong>${escapeHtml(getTeams(match).local)} vs ${escapeHtml(getTeams(match).visitor)}</strong>
          <small>${formatDate(match.matchDate)} · ${Number(match.goals || 0)} goles</small>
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
  const allMatches = getMatches();
  const ownerNames = new Map();
  allMatches.forEach(match => {
    if (match.ownerUserId && !ownerNames.has(match.ownerUserId)) {
      ownerNames.set(match.ownerUserId, match.ownerName || "Jugador");
    }
  });
  const nameCounts = new Map();
  ownerNames.forEach((name, ownerId) => {
    if (ownerId !== currentUser?.id && name !== "Jugador") {
      nameCounts.set(name, (nameCounts.get(name) || 0) + 1);
    }
  });
  const ownerLabels = new Map([...ownerNames.entries()].map(([ownerId, name]) => {
    if (ownerId === currentUser?.id) return [ownerId, "Mis partidos"];
    const baseName = name === "Jugador" ? "Usuario" : name;
    const label = name === "Jugador" || nameCounts.get(name) > 1
      ? `${baseName} · ${ownerId.slice(0, 8)}`
      : baseName;
    return [ownerId, label];
  }));
  const ownerFilter = document.querySelector("#matches-owner-filter");
  const previousOwner = ownerFilter.value || "all";
  ownerFilter.innerHTML = [
    '<option value="all">TODOS</option>',
    ...[...ownerLabels.entries()]
      .sort((a, b) => a[1].localeCompare(b[1], "es", { sensitivity: "base" }))
      .map(([ownerId, label]) => `<option value="${escapeHtml(ownerId)}">${escapeHtml(label)}</option>`)
  ].join("");
  ownerFilter.value = previousOwner === "all" || ownerLabels.has(previousOwner) ? previousOwner : "all";
  const selectedOwner = ownerFilter.value;
  const sortBy = document.querySelector("#matches-sort-filter").value;

  function searchableMatch(match) {
    const teams = getTeams(match);
    return `${teams.local} ${teams.visitor} ${match.opponent || ""} ${match.comment || ""} ${ownerLabels.get(match.ownerUserId) || ""}`.toLowerCase();
  }
  const matches = [...allMatches]
    .filter(match => (selectedOwner === "all" || match.ownerUserId === selectedOwner)
      && searchableMatch(match).includes(normalizedQuery))
    .sort((a, b) => {
      const dateOrder = (b.matchDate || "").localeCompare(a.matchDate || "");
      if (sortBy !== "owner") return dateOrder;
      const ownerOrder = (ownerLabels.get(a.ownerUserId) || "").localeCompare(
        ownerLabels.get(b.ownerUserId) || "",
        "es",
        { sensitivity: "base" }
      );
      return ownerOrder || dateOrder;
    });

  const container = document.querySelector("#matches-list");
  container.innerHTML = matches.length ? matches.map(match => {
    const result = getResult(match);
    const opponent = getOpponent(match);
    const score = getScore(match);
    const teams = getTeams(match);
    const playerTeam = match.playedFor === "visitor" ? teams.visitor : teams.local;
    const ownerLabel = ownerLabels.get(match.ownerUserId) || "Usuario";
    return `
      <article class="match-row">
        <small class="match-owner">Usuario: ${escapeHtml(ownerLabel)}</small>
        <div class="match-badge">${escapeHtml(opponent.slice(0, 2).toUpperCase())}</div>
        <div class="match-info">
          <strong>${escapeHtml(teams.local)} vs ${escapeHtml(teams.visitor)}</strong>
          <small>${formatDate(match.matchDate)} · ${escapeHtml(playerTeam)} · ${escapeHtml(match.position)} · Global ${formatStars(match.feelingGlobal ?? match.feeling)} · Ataque ${formatStars(match.feelingAttack)} · Defensa ${formatStars(match.feelingDefense)}</small>
          <button class="match-open-button" type="button" data-match-id="${escapeHtml(match.id)}">Ver estadísticas</button>
        </div>
        <div class="match-details">${Number(match.goals || 0)} goles · ${Number(match.assists || 0)} asistencias · ${Number(match.minutes || 0)} min</div>
        <div class="score ${result.className}">${score.local}-${score.visitor}<br><small>${result.label}</small></div>
      </article>
    `;
  }).join("") : '<div class="empty-state"><strong>No hay partidos</strong>Prueba otra búsqueda o añade un nuevo partido.</div>';
}

function renderGroupCheckboxes(selector, inputName, selectedIds = []) {
  const container = document.querySelector(selector);
  if (!myGroups.length) {
    container.innerHTML = '<p class="muted-note">No hay grupos disponibles.</p>';
    return;
  }
  container.innerHTML = myGroups.map(group => `
    <label class="share-checkbox">
      <input type="checkbox" name="${inputName}" value="${escapeHtml(group.id)}" ${selectedIds.includes(group.id) ? "checked" : ""}>
      <span>${escapeHtml(displayGroupName(group.name))}</span>
    </label>
  `).join("");
}

async function callRpc(name, args = {}) {
  const { data, error } = await supabaseClient.rpc(name, args);
  if (error) throw error;
  return data;
}

function renderFollowerList(followers) {
  const container = document.querySelector("#follower-list");
  if (!followers.length) {
    container.innerHTML = '<div class="empty-state"><strong>Aún no hay seguidores</strong>Invita a alguien por correo para compartir partidos.</div>';
    return;
  }

  const statusLabels = {
    pending: "Pendiente de aceptación",
    accepted: "Activo",
    rejected: "Rechazado",
    revoked: "Acceso retirado"
  };
  container.innerHTML = followers.map(follower => {
    const active = follower.status === "accepted" || follower.status === "pending";
    return `
      <article class="management-row">
        <div class="management-row-heading">
          <div>
            <strong>${escapeHtml(follower.email)}</strong>
            <small>${statusLabels[follower.status] || escapeHtml(follower.status)} · Invitado ${formatDate(follower.created_at.slice(0, 10))}</small>
          </div>
          <span class="status-pill ${follower.status}">${statusLabels[follower.status] || escapeHtml(follower.status)}</span>
        </div>
        ${active ? `
          <fieldset class="share-fieldset follower-groups" data-follower-id="${escapeHtml(follower.request_id)}">
            <legend>Grupos asignados</legend>
            <div class="share-checkboxes">
              ${myGroups.map(group => `
                <label class="share-checkbox">
                  <input type="checkbox" value="${escapeHtml(group.id)}" ${follower.group_ids.includes(group.id) ? "checked" : ""}>
                  <span>${escapeHtml(displayGroupName(group.name))}</span>
                </label>
              `).join("")}
            </div>
          </fieldset>
          <div class="management-actions">
            <button class="secondary-button" type="button" data-action="save-follower-groups" data-request-id="${escapeHtml(follower.request_id)}">Guardar grupos</button>
            ${follower.status === "pending" ? `<button class="secondary-button" type="button" data-action="resend-invite" data-request-id="${escapeHtml(follower.request_id)}">Reenviar invitación</button>` : ""}
            <button class="danger-button" type="button" data-action="revoke-follower" data-request-id="${escapeHtml(follower.request_id)}">Quitar acceso</button>
          </div>
        ` : ""}
      </article>
    `;
  }).join("");
}

async function renderSharing() {
  if (!supabaseClient || !currentUser) return;

  try {
    const [groups, followers, invites, accessLogs, adminOverview] = await Promise.all([
      callRpc("get_my_groups"),
      callRpc("get_my_followers"),
      callRpc("get_incoming_follow_invites"),
      callRpc("get_my_access_logs"),
      isSuperAdmin ? callRpc("get_admin_overview") : Promise.resolve([])
    ]);

    myGroups = groups.map(group => ({
      id: group.group_id,
      name: group.name,
      isDefault: group.is_default
    }));
    renderGroupCheckboxes("#match-share-groups", "match-share-group");
    renderGroupCheckboxes("#invite-group-checkboxes", "invite-group");

    document.querySelector("#group-list").innerHTML = myGroups.map(group => `
      <div class="management-row compact-row">
        <strong>${escapeHtml(displayGroupName(group.name))}</strong>
        ${group.isDefault
          ? '<span class="status-pill">Predeterminado</span>'
          : `<button class="danger-button small-danger" type="button" data-action="delete-group" data-group-id="${escapeHtml(group.id)}">Eliminar</button>`}
      </div>
    `).join("");

    renderFollowerList(followers);

    const adminOverviewPanel = document.querySelector("#admin-overview-panel");
    adminOverviewPanel.classList.toggle("hidden", !isSuperAdmin);
    if (isSuperAdmin) {
      document.querySelector("#admin-overview-list").innerHTML = adminOverview.length
        ? adminOverview.map(record => record.record_type === "group" ? `
          <div class="management-row compact-row">
            <div>
              <strong>${escapeHtml(record.owner_email)}</strong>
              <small>Grupo: ${escapeHtml(displayGroupName(record.group_name))} · Creado ${formatDate(record.created_at.slice(0, 10))}</small>
            </div>
            <span class="status-pill">Grupo</span>
          </div>
        ` : `
          <div class="management-row compact-row">
            <div>
              <strong>${escapeHtml(record.owner_email)} → ${escapeHtml(record.follower_email)}</strong>
              <small>${escapeHtml(displayGroupNames(record.group_names)) || "Sin grupos"} · ${formatDate(record.created_at.slice(0, 10))}</small>
            </div>
            <span class="status-pill ${escapeHtml(record.status)}">${escapeHtml(record.status)}</span>
          </div>
        `).join("")
        : '<div class="empty-state"><strong>Sin datos de grupos o seguidores</strong>El resumen global aparecerá aquí.</div>';
    }

    const invitePanel = document.querySelector("#incoming-invites-panel");
    const inviteList = document.querySelector("#incoming-invites-list");
    invitePanel.classList.toggle("hidden", invites.length === 0);
    inviteList.innerHTML = invites.map(invite => `
      <article class="management-row compact-row">
        <div>
          <strong>${escapeHtml(invite.owner_email)}</strong>
          <small>Grupos: ${escapeHtml(displayGroupNames(invite.group_names))}</small>
        </div>
        <div class="management-actions">
          <button class="primary-button" type="button" data-action="accept-invite" data-request-id="${escapeHtml(invite.request_id)}">Aceptar</button>
          <button class="secondary-button" type="button" data-action="reject-invite" data-request-id="${escapeHtml(invite.request_id)}">Rechazar</button>
        </div>
      </article>
    `).join("");

    const accessLogList = document.querySelector("#access-log-list");
    document.querySelector("#access-log-title").textContent = isSuperAdmin
      ? "Accesos registrados en MyHS"
      : "Accesos a tus estadísticas";
    accessLogList.innerHTML = accessLogs.length ? accessLogs.map(log => `
      <div class="management-row compact-row">
        <div>
          <strong>${escapeHtml(log.viewer_email || "Cuenta de MyHS")}</strong>
          <small>${escapeHtml(log.local_team)} vs ${escapeHtml(log.visitor_team)} · ${formatDate(log.match_date)}</small>
        </div>
        <time>${new Intl.DateTimeFormat("es-ES", { dateStyle: "short", timeStyle: "short" }).format(new Date(log.accessed_at))}</time>
      </div>
    `).join("") : '<div class="empty-state"><strong>Aún no hay accesos registrados</strong>Aquí verás quién consulta los partidos que compartes.</div>';
  } catch (error) {
    showToast(`No se pudo cargar la gestión de grupos: ${error.message}`);
  }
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
  const ownerLabel = match.ownerUserId === currentUser?.id ? "Tus estadísticas" : `Estadísticas de ${match.ownerName || "seguidor"}`;
  const goals = Number(match.goals || 0);
  const shots = Number(match.shots || 0);
  const performanceComment = String(match.performanceComment || "").trim();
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
    `${ownerLabel} · ${formatDate(match.matchDate)} · Jugaste con ${playerTeam} · ${getResult(match).label}`;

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
      detailStat("Lesión", match.injured === undefined ? "Privado" : (match.injured ? "Sí" : "No"))
    ])}
    <section class="detail-group">
      <h3>Comentario</h3>
      <p class="detail-comment">${escapeHtml(match.comment || "Sin comentario.")}</p>
    </section>
    ${performanceComment ? `
      <section class="detail-group">
        <h3>Comentario sobre tu rendimiento</h3>
        <p class="detail-comment">${escapeHtml(performanceComment)}</p>
      </section>
    ` : ""}
  `;

  document.querySelector("#match-detail-dialog").showModal();
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatStars(value) {
  const rating = Math.max(0, Math.min(5, Number(value || 0)));
  return "★".repeat(rating) + "☆".repeat(5 - rating);
}

document.querySelector("#login-form").addEventListener("submit", async event => {
  event.preventDefault();
  if (!supabaseClient) return;

  const submitButton = document.querySelector("#login-button");
  submitButton.disabled = true;
  setAuthMessage("Iniciando sesión...");
  try {
    const { data, error } = await supabaseClient.auth.signInWithPassword({
      email: document.querySelector("#email").value.trim(),
      password: document.querySelector("#password").value
    });
    if (error) throw error;
    await recordLoginActivity();
    await handleSignedIn(data.user);
    setAuthMessage("");
  } catch (error) {
    setAuthMessage(getAuthErrorMessage(error), "error");
  } finally {
    submitButton.disabled = false;
  }
});

document.querySelector("#signup-button").addEventListener("click", async event => {
  if (!supabaseClient) return;
  if (!document.querySelector("#login-form").reportValidity()) return;

  const button = event.currentTarget;
  button.disabled = true;
  setAuthMessage("Creando cuenta...");
  try {
    const { data, error } = await supabaseClient.auth.signUp({
      email: document.querySelector("#email").value.trim(),
      password: document.querySelector("#password").value,
      options: { emailRedirectTo: window.location.href.split(/[?#]/)[0] }
    });
    if (error) throw error;

    if (data.user) {
      try {
        const { error: notificationError } = await supabaseClient.functions.invoke("notify-admin-new-user", {
          body: { userId: data.user.id }
        });
        if (notificationError) {
          showToast(`Cuenta creada, pero no se pudo avisar a los administradores: ${notificationError.message}`);
        }
      } catch (notificationError) {
        showToast(`Cuenta creada, pero falló el aviso a los administradores: ${notificationError.message}`);
      }
    }

    if (data.session && data.user) {
      await recordLoginActivity();
      await handleSignedIn(data.user);
      setAuthMessage("");
    } else {
      setAuthMessage("Cuenta creada. Revisa tu correo para confirmar la dirección y luego inicia sesión.", "success");
    }
  } catch (error) {
    setAuthMessage(getAuthErrorMessage(error), "error");
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#toggle-password").addEventListener("click", event => {
  const password = document.querySelector("#password");
  const showing = password.type === "text";
  password.type = showing ? "password" : "text";
  event.currentTarget.textContent = showing ? "Ver" : "Ocultar";
});

document.querySelector("#logout-button").addEventListener("click", async () => {
  if (!supabaseClient) return;
  try {
    const { error } = await supabaseClient.auth.signOut();
    if (error) throw error;
    handleSignedOut();
  } catch (error) {
    showToast(`No se pudo cerrar sesión: ${error.message}`);
  }
});

document.querySelector("#menu-button").addEventListener("click", () => {
  document.querySelector(".sidebar").classList.toggle("open");
});

document.querySelectorAll("[data-view]").forEach(button => {
  button.addEventListener("click", () => setView(button.dataset.view));
});

document.querySelector("#group-create-form").addEventListener("submit", async event => {
  event.preventDefault();
  const nameInput = document.querySelector("#new-group-name");
  try {
    await callRpc("create_my_group", { p_name: nameInput.value.trim() });
    nameInput.value = "";
    await loadMyGroups();
    await renderSharing();
    showToast("Grupo creado.");
  } catch (error) {
    showToast(`No se pudo crear el grupo: ${error.message}`);
  }
});

document.querySelector("#follower-invite-form").addEventListener("submit", async event => {
  event.preventDefault();
  const groupIds = [...document.querySelectorAll('#invite-group-checkboxes input:checked')].map(input => input.value);
  if (groupIds.length === 0) {
    showToast("Selecciona al menos un grupo para la invitación.");
    return;
  }

  const submitButton = event.currentTarget.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  try {
    const requestId = await callRpc("create_follow_invite", {
      p_email: document.querySelector("#follower-email").value.trim(),
      p_group_ids: groupIds
    });
    const { data: inviteResult, error } = await supabaseClient.functions.invoke("send-follower-invite", {
      body: { requestId }
    });
    document.querySelector("#follower-invite-form").reset();
    await renderSharing();
    if (error) {
      showToast(`La invitación quedó pendiente, pero falló el correo: ${error.message}`);
    } else if (inviteResult?.adminNotified === false) {
      showToast("Invitación enviada, pero no se pudo avisar a los administradores.");
    } else {
      showToast("Invitación enviada por correo.");
    }
  } catch (error) {
    showToast(`No se pudo enviar la invitación: ${error.message}`);
  } finally {
    submitButton.disabled = false;
  }
});

document.querySelector("#sharing-view").addEventListener("click", async event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const requestId = button.dataset.requestId;
  const action = button.dataset.action;

  try {
    if (action === "delete-group") {
      if (!window.confirm("¿Eliminar este grupo? Los seguidores dejarán de pertenecer a él y se retirará el acceso a los partidos compartidos con este grupo.")) return;
      await callRpc("delete_my_group", { p_group_id: button.dataset.groupId });
      await loadMyGroups();
      await loadMatches();
      await renderSharing();
      renderDashboard();
      showToast("Grupo eliminado; sus permisos de acceso también se han retirado.");
      return;
    }

    if (action === "save-follower-groups") {
      const groupSelector = button.closest(".management-row").querySelector(".follower-groups");
      const groupIds = [...groupSelector.querySelectorAll("input:checked")].map(input => input.value);
      await callRpc("set_my_follower_groups", { p_request_id: requestId, p_group_ids: groupIds });
      await loadMatches();
      await renderSharing();
      showToast("Grupos del seguidor actualizados.");
      return;
    }

    if (action === "revoke-follower") {
      if (!window.confirm("¿Retirar el acceso de este seguidor a todos tus partidos compartidos?")) return;
      await callRpc("revoke_my_follower", { p_request_id: requestId });
      await loadMatches();
      await renderSharing();
      renderDashboard();
      showToast("Acceso retirado.");
      return;
    }

    if (action === "resend-invite") {
      const { data: inviteResult, error } = await supabaseClient.functions.invoke("send-follower-invite", {
        body: { requestId }
      });
      if (error) throw error;
      showToast(inviteResult?.adminNotified === false
        ? "Invitación reenviada, pero no se pudo avisar a los administradores."
        : "Invitación reenviada.");
      return;
    }

    if (action === "accept-invite" || action === "reject-invite") {
      await callRpc("respond_to_follow_invite", {
        p_request_id: requestId,
        p_accept: action === "accept-invite"
      });
      await loadMatches();
      await renderSharing();
      renderDashboard();
      showToast(action === "accept-invite" ? "Invitación aceptada." : "Invitación rechazada.");
    }
  } catch (error) {
    showToast(`No se pudo completar la acción: ${error.message}`);
  }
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

matchForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (!currentUser) {
    showToast("Inicia sesión antes de guardar un partido.");
    return;
  }
  const data = Object.fromEntries(new FormData(matchForm).entries());
  data.performanceComment = String(data.performanceComment || "").trim();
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
  try {
    const sharedGroupIds = [...document.querySelectorAll('#match-share-groups input:checked')].map(input => input.value);
    await createMatch(data, sharedGroupIds);
    await loadMatches();
  } catch (error) {
    showToast(`No se pudo guardar el partido: ${error.message}`);
    return;
  }
  matchForm.reset();
  updateGoalkeeperSection(false);
  document.querySelector("#match-date").value = new Date().toISOString().slice(0, 10);
  document.querySelector("#goals-total").value = "0";
  showToast("Partido guardado");
  setView("dashboard");
});

document.querySelector("#cancel-match").addEventListener("click", () => setView("dashboard"));
document.querySelector("#match-search").addEventListener("input", event => renderMatches(event.target.value));
document.querySelector("#matches-owner-filter").addEventListener("change", () => renderMatches(document.querySelector("#match-search").value));
document.querySelector("#matches-sort-filter").addEventListener("change", () => renderMatches(document.querySelector("#match-search").value));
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
initializeSupabaseAuth();
