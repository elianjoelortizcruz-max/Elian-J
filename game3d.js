import * as THREE from "./three.module.js";

const canvas = document.getElementById("game");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

const scene = new THREE.Scene();
scene.background = new THREE.Color("#071522");
scene.fog = new THREE.Fog("#071522", 650, 1550);

const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 2500);
const cameraTarget = new THREE.Vector3(0, 0, 0);
let cameraZoom = 1;
let pinchStartDistance = 0;
let pinchStartZoom = cameraZoom;

const hemi = new THREE.HemisphereLight(0xa6dbff, 0x102032, 2.1);
scene.add(hemi);
const keyLight = new THREE.DirectionalLight(0xe4f6ff, 3.2);
keyLight.position.set(-180, 370, 130);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.left = -520;
keyLight.shadow.camera.right = 520;
keyLight.shadow.camera.top = 430;
keyLight.shadow.camera.bottom = -430;
keyLight.shadow.bias = -0.00015;
scene.add(keyLight);

const blueLight = new THREE.PointLight(0x169bff, 550, 530, 2);
blueLight.position.set(0, 100, -310);
scene.add(blueLight);
const orangeLight = new THREE.PointLight(0xff851f, 600, 540, 2);
orangeLight.position.set(0, 100, 310);
scene.add(orangeLight);

const arena = new THREE.Group();
arena.rotation.y = Math.PI / 2;
scene.add(arena);
const carRoot = new THREE.Group();
scene.add(carRoot);
const opponentRoot = new THREE.Group();
scene.add(opponentRoot);
const ballRoot = new THREE.Group();
scene.add(ballRoot);
const particles = [];

const DEFAULT_CAR_STATS = { speed: 60, strength: 60, agility: 60, boost: 60 };
const MARKET_PREVIEW = [
  {
    code: "starter", name: "Streetline", description: "A balanced starter car, included with every account.",
    body_name: "Octane", token_price: 0, speed: 60, strength: 60, agility: 60, boost: 60,
    owned: true, equipped: true, token_balance: 0
  },
  {
    code: "aero", name: "Aero", description: "Light chassis tuned for top speed and quick turns.",
    body_name: "Breakout", token_price: 1200, speed: 88, strength: 52, agility: 84, boost: 66,
    owned: false, equipped: false, token_balance: 0
  },
  {
    code: "bulwark", name: "Bulwark", description: "Heavy build with extra power when striking the ball.",
    body_name: "Dominus", token_price: 1800, speed: 62, strength: 92, agility: 48, boost: 74,
    owned: false, equipped: false, token_balance: 0
  },
  {
    code: "driftline", name: "Driftline", description: "Responsive handling for sharp changes of direction.",
    body_name: "Emerald", token_price: 2200, speed: 76, strength: 54, agility: 94, boost: 58,
    owned: false, equipped: false, token_balance: 0
  },
  {
    code: "pulse", name: "Pulse", description: "A boosted all-rounder with a larger boost reserve.",
    body_name: "Octane", token_price: 3000, speed: 84, strength: 72, agility: 70, boost: 94,
    owned: false, equipped: false, token_balance: 0
  }
];

const state = {
  running: false,
  activeScreen: "mainMenu",
  matchTime: 300,
  matchSetup: { teamSize: 1, mode: "Soccar", duration: 300 },
  blueScore: 0,
  orangeScore: 0,
  goalPause: 0,
  cameraZoom,
  garageCategory: "body",
  selected: {
    body: "Octane",
    engine: "Octane Stock",
    decals: "Clean",
    wheels: "Stock",
    explosions: "Classic",
    toppers: "None"
  },
  profile: loadJSON("rl3d-profile-v1", {
    xp: 0,
    completed: {},
    drops: []
  }),
  challengeStats: { goals: 0, flips: 0, aerialTouches: 0 },
  keys: {},
  touch: { x: 0, y: 0, throttle: 0, steer: 0, brake: false, boost: false, jump: false },
  touchPointer: null,
  jumpPresses: 0,
  bindings: loadJSON("rl3d-bindings", {
    accelerate: "KeyW", brake: "KeyS", left: "KeyA", right: "KeyD",
    jump: "Space", boost: "ShiftLeft"
  }),
  waitingForBinding: null,
  gamepadIndex: null,
  previousGamepadButtons: [],
  gamepadInput: { throttle: 0, steer: 0, braking: false, boost: false, jump: false },
  car: {
    x: 0, z: 170, vx: 0, vz: 0, yaw: 0, boost: 100,
    jumpVelocity: 0, airborne: false, jumpCount: 0, jumpHeld: false, airPitch: 0,
    flipAxis: "", flipSign: 0, flipElapsed: 0, flipDuration: .56,
    lastFlipReset: 0, lastBallTouch: 0, airDribbleTouches: 0, lastAerialTouch: 0, airDribbleAwarded: false
  },
  opponent: {
    x: 0, z: -210, vx: 0, vz: 0, yaw: 0, y: 0, jumpVelocity: 0,
    airborne: false, jumpCooldown: 0, lastBallTouch: 0
  },
  ball: { x: 0, y: 25, z: 0, vx: 0, vy: 0, vz: 0, radius: 25 },
  engineSound: null,
  lastFrame: performance.now(),
  menuTime: 0,
  supabase: null,
  supabaseSession: null,
  accountMode: "signup",
  playerId: null,
  friends: [],
  friendRequests: [],
  partyInvitations: [],
  partyMembers: [],
  presenceTimer: null,
  marketUserId: null,
  marketCars: MARKET_PREVIEW,
  marketBalance: 0,
  vehicleStats: { ...DEFAULT_CAR_STATS }
};
let toastTimer = 0;
let lastToastMessage = "";
let lastToastTime = 0;

function announceMove(message) {
  const now = performance.now();
  if (message === "AIR DRIBBLE" && lastToastMessage === message && now - lastToastTime < 700) return;
  const toast = document.getElementById("actionToast");
  toast.textContent = message;
  toast.classList.add("visible");
  lastToastMessage = message;
  lastToastTime = now;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 850);
}

function loadJSON(key, fallback) {
  try {
    const saved = localStorage.getItem(key);
    return saved ? { ...fallback, ...JSON.parse(saved) } : fallback;
  } catch {
    return fallback;
  }
}

function saveSettings() {
  localStorage.setItem("rl3d-bindings", JSON.stringify(state.bindings));
  localStorage.setItem("rl3d-selected-v2", JSON.stringify(state.selected));
}

const challenges = [
  { id: "first-goal", title: "First Goal", description: "Score for the blue team.", stat: "goals", target: 1, xp: 150 },
  { id: "air-control", title: "Air Control", description: "Complete three air-dribble sequences (three aerial touches each).", stat: "aerialTouches", target: 3, xp: 250 },
  { id: "freestyle", title: "Freestyle Starter", description: "Perform three aerial flips.", stat: "flips", target: 3, xp: 150 }
];

function saveProfile() {
  localStorage.setItem("rl3d-profile-v1", JSON.stringify(state.profile));
}

function initCreatorGrants() {
  const config = window.RL_SUPABASE_CONFIG || {};
  if (!config.url || !config.anonKey || !window.supabase) {
    document.getElementById("creatorGrantStatus").textContent =
      "Supabase is not configured. Add the public project URL and anon key, then apply the SQL migrations.";
    document.getElementById("creatorSignIn").disabled = true;
    document.getElementById("submitCreatorGrant").disabled = true;
    document.getElementById("accountSubmit").disabled = true;
    document.getElementById("accountModeToggle").disabled = true;
    document.getElementById("accountGoogleSignIn").disabled = true;
    document.getElementById("accountStatus").textContent =
      "Account sign-in is unavailable until Supabase is configured in supabase-config.js.";
    return;
  }

  if (window.location.protocol === "file:") {
    setCreatorGrantStatus("Epic sign-in requires HTTPS. Deploy the game to GitHub Pages or another HTTPS host.");
  }

  state.supabase = window.supabase.createClient(config.url, config.anonKey);
  document.getElementById("creatorSignIn").addEventListener("click", async () => {
    if (window.location.protocol === "file:") {
      setCreatorGrantStatus("Epic sign-in is blocked on file://. Open the deployed HTTPS app.");
      return;
    }
    const redirectTo = config.appUrl || window.location.href.split("#")[0].split("?")[0];
    const { error } = await state.supabase.auth.signInWithOAuth({
      provider: config.epicProviderName || "epic",
      options: {
        redirectTo,
        queryParams: {
          prompt: "login"
        }
      }
    });
    if (error) setCreatorGrantStatus(`Sign-in failed: ${error.message}`);
  });

  document.getElementById("submitCreatorGrant").addEventListener("click", submitCreatorGrant);
  state.supabase.auth.getSession().then(({ data }) => {
    handleAuthSession(data.session);
  });
  state.supabase.auth.onAuthStateChange((_event, session) => {
    handleAuthSession(session);
  });
}

function handleAuthSession(session) {
  state.supabaseSession = session;
  updateCreatorGrantSession();
  updateAccountSession();
  if (session) {
    if (state.marketUserId !== session.user.id) {
      state.marketUserId = session.user.id;
      refreshMarketData().then((error) => {
        if (error) {
          state.marketCars = MARKET_PREVIEW;
          state.marketBalance = 0;
          document.getElementById("marketStatus").textContent = `Market unavailable: ${error.message}`;
        }
      });
    }
    startSocialPresence();
  } else {
    state.marketUserId = null;
    state.vehicleStats = { ...DEFAULT_CAR_STATS };
    state.marketCars = MARKET_PREVIEW;
    state.marketBalance = 0;
    window.clearInterval(state.presenceTimer);
    state.presenceTimer = null;
    state.playerId = null;
    state.friends = [];
    state.friendRequests = [];
    state.partyInvitations = [];
    state.partyMembers = [];
    document.getElementById("friendsStatus").textContent = "Sign in to find and add friends.";
    renderSocialLists();
    renderPartyPanel();
  }
}

function initAccountControls() {
  const usernameRow = document.getElementById("accountUsernameRow");
  const submit = document.getElementById("accountSubmit");
  const toggle = document.getElementById("accountModeToggle");
  const status = document.getElementById("accountStatus");

  function setAccountMode(mode) {
    state.accountMode = mode;
    const signingUp = mode === "signup";
    usernameRow.style.display = signingUp ? "grid" : "none";
    document.getElementById("accountFormHeading").textContent = signingUp ? "CREATE PLAYER ACCOUNT" : "SIGN IN";
    submit.innerHTML = signingUp ? "CREATE ACCOUNT <span>→</span>" : "SIGN IN <span>→</span>";
    document.getElementById("accountPassword").autocomplete = signingUp ? "new-password" : "current-password";
    toggle.textContent = signingUp ? "I ALREADY HAVE AN ACCOUNT" : "CREATE A NEW ACCOUNT";
  }

  toggle.addEventListener("click", () => {
    setAccountMode(state.accountMode === "signup" ? "signin" : "signup");
    status.textContent = state.accountMode === "signup"
      ? "Choose an email, password, and private username."
      : "Enter the email and password for your account.";
  });
  submit.addEventListener("click", submitAccountForm);
  document.getElementById("accountGoogleSignIn").addEventListener("click", signInWithGoogle);
  document.getElementById("accountSignOut").addEventListener("click", async () => {
    if (!state.supabase) return;
    const { error: presenceError } = await state.supabase.rpc("update_my_presence", { is_online: false });
    const { error } = await state.supabase.auth.signOut();
    if (error) status.textContent = `Sign out failed: ${error.message}`;
    else if (presenceError) status.textContent = `Signed out, but presence will expire automatically: ${presenceError.message}`;
  });
  document.getElementById("copyPlayerId").addEventListener("click", async () => {
    if (!state.playerId) return;
    try {
      await navigator.clipboard.writeText(state.playerId);
      status.textContent = "Player ID copied.";
    } catch (error) {
      status.textContent = `Could not copy Player ID: ${error.message}`;
    }
  });
  setAccountMode(state.accountMode);
}

async function signInWithGoogle() {
  const status = document.getElementById("accountStatus");
  if (!state.supabase) {
    status.textContent = "Account sign-in is unavailable until Supabase is configured.";
    return;
  }
  if (window.location.protocol === "file:") {
    status.textContent = "Google sign-in requires the deployed HTTPS game URL.";
    return;
  }

  const button = document.getElementById("accountGoogleSignIn");
  const config = window.RL_SUPABASE_CONFIG || {};
  button.disabled = true;
  status.textContent = "Connecting to Google...";
  try {
    const redirectTo = config.appUrl || window.location.href.split("#")[0].split("?")[0];
    const { error } = await state.supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo }
    });
    if (error) status.textContent = `Google sign-in failed: ${error.message}`;
  } catch (error) {
    status.textContent = `Google sign-in failed: ${error.message}`;
  } finally {
    button.disabled = false;
  }
}

async function submitAccountForm() {
  const status = document.getElementById("accountStatus");
  const email = document.getElementById("accountEmail").value.trim();
  const emailInput = document.getElementById("accountEmail");
  const password = document.getElementById("accountPassword").value;
  const username = document.getElementById("accountUsername").value.trim();
  if (!state.supabase) {
    status.textContent = "Account sign-in is unavailable until Supabase is configured.";
    return;
  }
  if (state.accountMode === "signup") {
    if (!/^[A-Za-z0-9_]{3,16}$/.test(username)) {
      status.textContent = "Username must be 3–16 characters using letters, numbers, or underscores.";
      return;
    }
    if (/^(admin|administrator|moderator|support|system|official)$/i.test(username)) {
      status.textContent = "That username is reserved. Please choose another.";
      return;
    }
    if (password.length < 8) {
      status.textContent = "Password must be at least 8 characters.";
      return;
    }
  }
  if (!email || !emailInput.checkValidity() || !password) {
    status.textContent = "Enter a valid email address and password.";
    return;
  }

  const submit = document.getElementById("accountSubmit");
  submit.disabled = true;
  status.textContent = state.accountMode === "signup" ? "Creating account..." : "Signing in...";
  try {
    const result = state.accountMode === "signup"
      ? await state.supabase.auth.signUp({ email, password, options: { data: { username } } })
      : await state.supabase.auth.signInWithPassword({ email, password });
    if (result.error) {
      status.textContent = `${state.accountMode === "signup" ? "Account creation" : "Sign-in"} failed: ${result.error.message}`;
    } else if (state.accountMode === "signup" && !result.data.session) {
      status.textContent = "Check your email to confirm the account, then return here to sign in.";
    } else {
      state.supabaseSession = result.data.session;
      await updateAccountSession();
    }
  } catch (error) {
    status.textContent = `Account request failed: ${error.message}`;
  } finally {
    submit.disabled = false;
  }
}

async function updateAccountSession() {
  const status = document.getElementById("accountStatus");
  const identity = document.getElementById("accountIdentity");
  const signOut = document.getElementById("accountSignOut");
  if (!state.supabaseSession || !state.supabase) {
    identity.classList.add("hidden");
    signOut.classList.add("hidden");
    document.getElementById("accountGoogleSignIn").style.display = "";
    document.getElementById("accountSubmit").style.display = "";
    document.getElementById("accountModeToggle").style.display = "";
    return;
  }
  document.getElementById("accountGoogleSignIn").style.display = "none";
  document.getElementById("accountSubmit").style.display = "none";
  document.getElementById("accountModeToggle").style.display = "none";
  signOut.classList.remove("hidden");
  const { data, error } = await state.supabase.rpc("get_my_player_id");
  if (error) {
    status.textContent = `Signed in, but Player ID could not be loaded: ${error.message}`;
    identity.classList.add("hidden");
    return;
  }
  if (!data) {
    status.textContent = "Account is active, but its Player ID profile is not ready. Apply the player account migration.";
    identity.classList.add("hidden");
    return;
  }
  state.playerId = data;
  document.getElementById("accountPlayerId").textContent = state.playerId;
  identity.classList.remove("hidden");
  status.textContent = "Signed in. Share your Player ID with other players; your login details and username stay private.";
  renderPartyPanel();
}

function initPartyControls() {
  document.getElementById("openFriends").addEventListener("click", openFriendsPanel);
  document.getElementById("closeFriends").addEventListener("click", closeFriendsPanel);
  document.getElementById("partyOverlay").addEventListener("click", (event) => {
    if (event.target === event.currentTarget) closeFriendsPanel();
  });
  document.getElementById("addFriendForm").addEventListener("submit", sendFriendRequest);
  document.getElementById("leaveParty").addEventListener("click", leaveParty);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeFriendsPanel();
  });
  renderSocialLists();
  renderPartyPanel();
}

function openFriendsPanel() {
  document.getElementById("partyOverlay").classList.remove("hidden");
  if (!state.supabaseSession) {
    document.getElementById("friendsStatus").textContent =
      "Sign in to add friends by Player ID and view online status.";
    return;
  }
  refreshSocialData();
}

function closeFriendsPanel() {
  document.getElementById("partyOverlay").classList.add("hidden");
}

function startSocialPresence() {
  window.clearInterval(state.presenceTimer);
  refreshSocialData();
  state.presenceTimer = window.setInterval(refreshSocialData, 25000);
}

async function refreshSocialData() {
  if (!state.supabase || !state.supabaseSession) {
    renderSocialLists();
    renderPartyPanel();
    return;
  }

  const results = await Promise.all([
    state.supabase.rpc("update_my_presence", { is_online: true }),
    state.supabase.rpc("list_my_friends"),
    state.supabase.rpc("list_my_friend_requests"),
    state.supabase.rpc("list_my_party_invites"),
    state.supabase.rpc("list_my_party")
  ]);
  const failed = results.find((result) => result.error);
  if (failed) {
    document.getElementById("friendsStatus").textContent =
      `Could not load friends or party data: ${failed.error.message}`;
    return;
  }

  state.friends = results[1].data || [];
  state.friendRequests = results[2].data || [];
  state.partyInvitations = results[3].data || [];
  state.partyMembers = results[4].data || [];
  document.getElementById("friendsStatus").textContent = state.friends.length
    ? `${state.friends.length} friend${state.friends.length === 1 ? "" : "s"} · Online status updates automatically.`
    : "No players found. Add a friend by their Player ID.";
  renderSocialLists();
  renderPartyPanel();
}

function renderPartyPanel() {
  const slots = document.getElementById("partySlots");
  const signedIn = Boolean(state.supabaseSession && state.playerId);
  const party = state.partyMembers.length
    ? state.partyMembers
    : signedIn ? [{ player_id: state.playerId, is_me: true, is_leader: true }] : [];
  const roster = party.slice(0, 6);
  document.getElementById("partyCount").textContent = `${roster.length} / 6`;
  document.getElementById("leaveParty").classList.toggle("hidden", !state.partyMembers.length);

  slots.replaceChildren();
  for (const member of roster) {
    const slot = document.createElement("div");
    slot.className = `party-slot${member.is_me ? " me" : ""}`;
    slot.textContent = member.is_me ? `YOU · ${member.player_id}` : member.player_id;
    slots.append(slot);
  }
  for (let index = roster.length; index < 6; index++) {
    const add = document.createElement("button");
    add.type = "button";
    add.className = "party-slot";
    add.textContent = "+";
    add.setAttribute("aria-label", "Add a friend to the party");
    add.disabled = roster.length >= 6;
    add.addEventListener("click", openFriendsPanel);
    slots.append(add);
  }

  const partyStatus = document.getElementById("partyStatus");
  if (!state.supabaseSession) {
    partyStatus.textContent = "Sign in to add friends to your party.";
  } else if (state.partyMembers.length > 1) {
    partyStatus.textContent = "Party formed. Online and local matchmaking are not connected yet.";
  } else {
    partyStatus.textContent = "Up to 6 players. Use + to find friends.";
  }
}

function makePartyEmpty(message) {
  const empty = document.createElement("p");
  empty.className = "party-empty";
  empty.textContent = message;
  return empty;
}

function makePartyRow(playerId) {
  const row = document.createElement("div");
  row.className = "party-friend-row";
  const label = document.createElement("span");
  label.className = "party-friend-id";
  label.textContent = playerId;
  row.append(label);
  return row;
}

function makePartyAction(label, action) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", action);
  return button;
}

function renderSocialLists() {
  const requests = document.getElementById("friendRequests");
  const invitations = document.getElementById("partyInvitations");
  const friends = document.getElementById("friendsList");
  requests.replaceChildren();
  invitations.replaceChildren();
  friends.replaceChildren();

  if (!state.friendRequests.length) requests.append(makePartyEmpty("No pending friend requests."));
  for (const request of state.friendRequests) {
    const row = makePartyRow(request.player_id);
    row.className = "party-request-row";
    const actions = document.createElement("div");
    actions.className = "party-row-actions";
    actions.append(
      makePartyAction("ACCEPT", () => respondToFriendRequest(request.request_id, true)),
      makePartyAction("DECLINE", () => respondToFriendRequest(request.request_id, false))
    );
    row.append(actions);
    requests.append(row);
  }

  if (!state.partyInvitations.length) invitations.append(makePartyEmpty("No pending party invitations."));
  for (const invite of state.partyInvitations) {
    const row = makePartyRow(invite.inviter_player_id);
    row.className = "party-request-row";
    const detail = document.createElement("span");
    detail.className = "friend-presence";
    detail.textContent = `${invite.member_count} / 6 players`;
    const actions = document.createElement("div");
    actions.className = "party-row-actions";
    actions.append(
      makePartyAction("JOIN", () => respondToPartyInvite(invite.invite_id, true)),
      makePartyAction("DECLINE", () => respondToPartyInvite(invite.invite_id, false))
    );
    row.append(detail, actions);
    invitations.append(row);
  }

  if (!state.friends.length) friends.append(makePartyEmpty("No players found."));
  for (const friend of state.friends) {
    const row = makePartyRow(friend.player_id);
    const presence = document.createElement("span");
    presence.className = `friend-presence${friend.is_online ? " online" : ""}`;
    presence.textContent = friend.is_online ? "Online" : "Offline";
    const status = document.createElement("span");
    status.append(presence);
    const inviteButton = makePartyAction("INVITE", () => sendPartyInvite(friend.player_id));
    inviteButton.disabled = state.partyMembers.length >= 6 ||
      state.partyMembers.some((member) => member.player_id === friend.player_id);
    row.append(status, inviteButton);
    friends.append(row);
  }
}

async function sendFriendRequest(event) {
  event.preventDefault();
  const input = document.getElementById("friendPlayerId");
  const playerId = input.value.trim().toUpperCase();
  const status = document.getElementById("friendsStatus");
  if (!state.supabaseSession) {
    status.textContent = "Sign in before adding friends.";
    return;
  }
  if (!/^RL-[0-9A-F]{12}$/.test(playerId)) {
    status.textContent = "Enter a valid Player ID: RL- followed by 12 letters or numbers.";
    return;
  }
  status.textContent = "Sending friend request...";
  const { error } = await state.supabase.rpc("send_friend_request", { target_player_id: playerId });
  if (error) {
    status.textContent = `Friend request failed: ${error.message}`;
    return;
  }
  input.value = "";
  status.textContent = "Friend request sent. They must accept before appearing in your friends list.";
  await refreshSocialData();
}

async function respondToFriendRequest(requestId, accept) {
  const { error } = await state.supabase.rpc("respond_to_friend_request", {
    request_id: requestId,
    accept
  });
  if (error) {
    document.getElementById("friendsStatus").textContent = `Friend request failed: ${error.message}`;
    return;
  }
  await refreshSocialData();
}

async function sendPartyInvite(playerId) {
  const status = document.getElementById("friendsStatus");
  const { error: createError } = await state.supabase.rpc("create_or_get_my_party");
  if (createError) {
    status.textContent = `Could not create party: ${createError.message}`;
    return;
  }
  const { error } = await state.supabase.rpc("send_party_invite", { target_player_id: playerId });
  if (error) {
    status.textContent = `Party invite failed: ${error.message}`;
    return;
  }
  status.textContent = `Party invitation sent to ${playerId}.`;
  await refreshSocialData();
}

async function respondToPartyInvite(inviteId, accept) {
  const { error } = await state.supabase.rpc("respond_to_party_invite", {
    invite_id: inviteId,
    accept
  });
  if (error) {
    document.getElementById("friendsStatus").textContent = `Party invitation failed: ${error.message}`;
    return;
  }
  await refreshSocialData();
}

async function leaveParty() {
  const { error } = await state.supabase.rpc("leave_my_party");
  if (error) {
    document.getElementById("friendsStatus").textContent = `Could not leave party: ${error.message}`;
    return;
  }
  await refreshSocialData();
}

async function openMarket() {
  setScreen("marketScreen");
  if (!state.supabase) {
    state.marketCars = MARKET_PREVIEW;
    state.marketBalance = 0;
    document.getElementById("marketStatus").textContent =
      "Market preview. Connect Supabase and apply the market migration before purchases are available.";
    renderMarket();
    return;
  }

  document.getElementById("marketStatus").textContent = "Loading market...";
  const error = await refreshMarketData();
  if (error) {
    state.marketCars = MARKET_PREVIEW;
    state.marketBalance = 0;
    document.getElementById("marketStatus").textContent = `Market unavailable: ${error.message}`;
    renderMarket();
    return;
  }
  document.getElementById("marketStatus").textContent = state.supabaseSession
    ? "Token rewards are creator-granted until secure online match results are available."
    : "Sign in to buy and equip cars. Every new player starts with 0 tokens.";
  renderMarket();
}

async function refreshMarketData() {
  const expectedUserId = state.supabaseSession?.user.id || null;
  const { data, error } = await state.supabase.rpc("market_list_cars");
  if (error) return error;
  if ((state.supabaseSession?.user.id || null) !== expectedUserId) return null;
  state.marketCars = data || [];
  state.marketBalance = state.marketCars[0]?.token_balance || 0;
  const equipped = state.marketCars.find((car) => car.equipped);
  if (equipped) applyMarketCar(equipped);
  return null;
}

function renderMarket() {
  document.getElementById("marketTokens").textContent = state.marketBalance.toLocaleString();
  const grid = document.getElementById("marketCarGrid");
  grid.replaceChildren();
  for (const car of state.marketCars) {
    const card = document.createElement("article");
    card.className = `market-car-card${car.equipped ? " equipped" : ""}`;
    const heading = document.createElement("div");
    heading.className = "market-car-heading";
    const title = document.createElement("h3");
    title.textContent = car.name;
    const price = document.createElement("span");
    price.className = "market-car-price";
    price.textContent = Number(car.token_price) === 0 ? "STARTER" : `${Number(car.token_price).toLocaleString()} TOKENS`;
    heading.append(title, price);

    const description = document.createElement("p");
    description.textContent = car.description;
    const stats = document.createElement("div");
    stats.className = "market-stats";
    for (const [label, value] of [
      ["SPEED", car.speed],
      ["STRENGTH", car.strength],
      ["AGILITY", car.agility],
      ["BOOST", car.boost]
    ]) {
      const row = document.createElement("div");
      row.className = "market-stat";
      const name = document.createElement("span");
      name.textContent = label;
      const track = document.createElement("span");
      track.className = "market-stat-track";
      const fill = document.createElement("span");
      fill.style.width = `${clamp(Number(value), 0, 100)}%`;
      track.append(fill);
      const number = document.createElement("span");
      number.className = "market-stat-value";
      number.textContent = String(value);
      row.append(name, track, number);
      stats.append(row);
    }

    let action;
    if (car.equipped) {
      action = makePartyAction("CURRENT CAR", () => {});
      action.disabled = true;
      action.className = "menu-button";
    } else if (car.owned) {
      action = makePartyAction("EQUIP CAR", () => equipMarketCar(car.code));
      action.className = "menu-button";
    } else {
      const enoughTokens = state.marketBalance >= Number(car.token_price);
      action = makePartyAction(
        enoughTokens ? `BUY · ${Number(car.token_price).toLocaleString()} TOKENS` : "NOT ENOUGH TOKENS",
        () => buyMarketCar(car.code)
      );
      action.className = "primary-button";
      action.disabled = !state.supabaseSession || !enoughTokens;
    }
    card.append(heading, description, stats, action);
    grid.append(card);
  }
}

function applyMarketCar(car) {
  state.vehicleStats = {
    speed: Number(car.speed),
    strength: Number(car.strength),
    agility: Number(car.agility),
    boost: Number(car.boost)
  };
  if (car.body_name && state.selected.body !== car.body_name) {
    state.selected.body = car.body_name;
    applyCustomization();
    saveSettings();
  }
  state.car.boost = Math.min(state.car.boost, getMaxBoost());
}

async function buyMarketCar(carCode) {
  const status = document.getElementById("marketStatus");
  if (!state.supabaseSession) {
    status.textContent = "Sign in to purchase cars.";
    return;
  }
  const { data, error } = await state.supabase.rpc("market_buy_car", { requested_car_code: carCode });
  if (error) {
    status.textContent = `Purchase failed: ${error.message}`;
    return;
  }
  state.marketBalance = data.balance;
  status.textContent = "Purchase complete. The car is now in your garage.";
  await openMarket();
}

async function equipMarketCar(carCode) {
  if (!state.supabaseSession) {
    document.getElementById("marketStatus").textContent = "Sign in to equip cars.";
    return;
  }
  const { error } = await state.supabase.rpc("market_equip_car", { requested_car_code: carCode });
  if (error) {
    document.getElementById("marketStatus").textContent = `Could not equip car: ${error.message}`;
    return;
  }
  await openMarket();
}

function setCreatorGrantStatus(message) {
  document.getElementById("creatorGrantStatus").textContent = message;
}

function updateCreatorGrantSession() {
  if (!state.supabaseSession) {
    setCreatorGrantStatus("Not signed in.");
    document.getElementById("creatorSignIn").disabled = false;
    document.getElementById("submitCreatorGrant").disabled = true;
    return;
  }
  const email = state.supabaseSession.user.email || "Epic-linked account";
  setCreatorGrantStatus(`Signed in: ${email}. Grants require creator allowlist authorization.`);
  document.getElementById("creatorSignIn").disabled = true;
  document.getElementById("submitCreatorGrant").disabled = false;
  loadSignedInPlayerProfile();
}

async function loadSignedInPlayerProfile() {
  const userId = state.supabaseSession.user.id;
  const [{ data: progress, error: progressError },
         { data: tokens, error: tokenError },
         { data: rewards, error: rewardError }] = await Promise.all([
    state.supabase.from("player_progress").select("xp,level").eq("user_id", userId).maybeSingle(),
    state.supabase.from("player_game_tokens").select("balance").eq("user_id", userId).maybeSingle(),
    state.supabase.from("player_rewards").select("reward_code,created_at").eq("recipient_id", userId).order("created_at", { ascending: false })
  ]);

  if (progressError || tokenError || rewardError) {
    setCreatorGrantStatus("Signed in, but one or more player profile queries were denied.");
    return;
  }
  if (progress) state.profile.xp = progress.xp;
  state.profile.drops = (rewards || []).map((reward) => ({
    type: reward.reward_code,
    item: reward.reward_code
  }));
  saveProfile();
  if (state.activeScreen === "challengesScreen") renderChallenges();
}

async function submitCreatorGrant() {
  if (!state.supabaseSession) {
    setCreatorGrantStatus("Sign in before sending a grant.");
    return;
  }
  const targetUserId = document.getElementById("grantUserId").value.trim();
  const rewardCode = document.getElementById("grantReward").value || null;
  const xpAmount = Number(document.getElementById("grantXp").value);
  const tokenAmount = Number(document.getElementById("grantTokens").value);
  if (!/^RL-[0-9A-F]{12}$/i.test(targetUserId)) {
    setCreatorGrantStatus("Enter the player's public ID (RL- followed by 12 letters or numbers).");
    return;
  }
  if (!Number.isInteger(xpAmount) || xpAmount < 0 || xpAmount > 1000000 ||
      !Number.isInteger(tokenAmount) || tokenAmount < 0 || tokenAmount > 1000000) {
    setCreatorGrantStatus("EXP and game tokens must be whole numbers from 0 to 1,000,000.");
    return;
  }
  if (!rewardCode && xpAmount === 0 && tokenAmount === 0) {
    setCreatorGrantStatus("Choose a reward, EXP, or game tokens to grant.");
    return;
  }

  document.getElementById("submitCreatorGrant").disabled = true;
  setCreatorGrantStatus("Sending creator grant...");
  const { data, error } = await state.supabase.rpc("creator_grant_by_player_id", {
    target_player_id: targetUserId,
    reward_code: rewardCode,
    xp_amount: xpAmount,
    token_amount: tokenAmount
  });
  document.getElementById("submitCreatorGrant").disabled = false;
  if (error) {
    setCreatorGrantStatus(`Grant denied: ${error.message}`);
    return;
  }
  setCreatorGrantStatus(
    `Grant sent${rewardCode ? ` · ${document.getElementById("grantReward").selectedOptions[0].text}` : ""}` +
    `${xpAmount ? ` · +${xpAmount} EXP` : ""}${tokenAmount ? ` · +${tokenAmount} tokens` : ""}.`
  );
  document.getElementById("grantXp").value = "0";
  document.getElementById("grantTokens").value = "0";
  document.getElementById("grantReward").value = "";
  console.log("Creator grant result:", data);
}

function updateChallengeProgress(stat, amount = 1) {
  state.challengeStats[stat] = (state.challengeStats[stat] || 0) + amount;
  for (const challenge of challenges) {
    if (challenge.stat !== stat || state.profile.completed[challenge.id]) continue;
    if (state.challengeStats[stat] >= challenge.target) completeChallenge(challenge);
  }
  if (state.activeScreen === "challengesScreen") renderChallenges();
}

function completeChallenge(challenge) {
  state.profile.completed[challenge.id] = true;
  state.profile.xp += challenge.xp;
  announceMove(`${challenge.title.toUpperCase()} · +${challenge.xp} XP`);
  saveProfile();
}

function renderChallenges() {
  const xpPerLevel = 500;
  const level = Math.floor(state.profile.xp / xpPerLevel) + 1;
  const levelXp = state.profile.xp % xpPerLevel;
  const unclaimedDrops = state.profile.drops.filter((drop) => !drop.item).length;
  document.getElementById("profileLevel").textContent = String(level);
  document.getElementById("profileXp").textContent = `${state.profile.xp} XP`;
  document.getElementById("profileNextLevel").textContent = `${levelXp} / ${xpPerLevel} XP`;
  document.getElementById("xpFill").style.width = `${levelXp / xpPerLevel * 100}%`;
  document.getElementById("dropCount").textContent = String(unclaimedDrops);

  const list = document.getElementById("challengeList");
  list.replaceChildren();
  for (const challenge of challenges) {
    const progress = Math.min(state.challengeStats[challenge.stat] || 0, challenge.target);
    const complete = Boolean(state.profile.completed[challenge.id]);
    const card = document.createElement("article");
    card.className = `challenge-card${complete ? " complete" : ""}`;
    const heading = document.createElement("div");
    heading.className = "challenge-heading";
    const title = document.createElement("strong");
    title.textContent = challenge.title;
    const reward = document.createElement("span");
    reward.textContent = `+${challenge.xp} XP`;
    heading.append(title, reward);
    const description = document.createElement("p");
    description.textContent = challenge.description;
    const progressRow = document.createElement("div");
    progressRow.className = "challenge-progress";
    const track = document.createElement("div");
    track.className = "challenge-track";
    const fill = document.createElement("span");
    fill.style.width = `${complete ? 100 : progress / challenge.target * 100}%`;
    track.append(fill);
    const count = document.createElement("span");
    count.textContent = complete ? "COMPLETE" : `${progress} / ${challenge.target}`;
    progressRow.append(track, count);
    card.append(heading, description, progressRow);
    list.append(card);
  }

  const inventory = document.getElementById("dropInventory");
  inventory.replaceChildren();
  if (!state.profile.drops.length) {
    const empty = document.createElement("span");
    empty.className = "empty-drops";
    empty.textContent = "Creator-granted rewards appear here after online accounts are connected.";
    inventory.append(empty);
  }
  for (const drop of [...state.profile.drops].reverse()) {
    const entry = document.createElement("div");
    entry.className = "drop-entry";
    const label = document.createElement("strong");
    label.textContent = drop.type;
    entry.append(label);
    if (drop.item) {
      const item = document.createElement("span");
      item.textContent = drop.item;
      entry.append(item);
    } else {
      const status = document.createElement("span");
      status.textContent = "Creator grant required";
      entry.append(status);
    }
    inventory.append(entry);
  }
}

function material(color, roughness = .55, metalness = .12, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function makeBox(parent, size, position, mat, cast = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
  mesh.position.set(...position);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function makeLine(x1, z1, x2, z2, color = 0xc7ebff, opacity = .72, height = .16) {
  const length = Math.hypot(x2 - x1, z2 - z1);
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(length, .06, height),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity })
  );
  mesh.position.set((x1 + x2) / 2, .055, (z1 + z2) / 2);
  mesh.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
  arena.add(mesh);
}

function buildGoal(z, color) {
  const frame = material(color, .24, .45, { emissive: color, emissiveIntensity: .55 });
  const net = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .14, wireframe: true });
  const goal = new THREE.Group();
  const half = 105;
  const depth = 55;
  const frontZ = z;
  const backZ = z + (z > 0 ? 1 : -1) * depth;
  const postHeight = 75;
  makeBox(goal, [8, postHeight, 8], [-half, postHeight / 2, frontZ], frame);
  makeBox(goal, [8, postHeight, 8], [half, postHeight / 2, frontZ], frame);
  makeBox(goal, [half * 2 + 8, 8, 8], [0, postHeight, frontZ], frame);
  makeBox(goal, [8, postHeight, 8], [-half, postHeight / 2, backZ], frame);
  makeBox(goal, [8, postHeight, 8], [half, postHeight / 2, backZ], frame);
  makeBox(goal, [8, 8, depth], [-half, postHeight, (frontZ + backZ) / 2], frame);
  makeBox(goal, [8, 8, depth], [half, postHeight, (frontZ + backZ) / 2], frame);
  makeBox(goal, [half * 2, 1.5, depth], [0, 2, (frontZ + backZ) / 2], net, false);
  makeBox(goal, [1.5, postHeight, depth], [-half / 2, postHeight / 2, (frontZ + backZ) / 2], net, false);
  makeBox(goal, [1.5, postHeight, depth], [half / 2, postHeight / 2, (frontZ + backZ) / 2], net, false);
  arena.add(goal);
}

function buildStadiumCrowd() {
  const standMaterials = [
    material("#10283a", .82, .18),
    material("#15334a", .78, .2)
  ];
  for (const side of [-1, 1]) {
    for (let row = 0; row < 5; row++) {
      makeBox(
        arena,
        [100, 18, 690],
        [side * (490 + row * 17), 27 + row * 18, 0],
        standMaterials[row % standMaterials.length]
      );
    }
  }

  const positions = [];
  const colors = [];
  const crowdCount = window.innerWidth < 700 ? 700 : 1500;
  const blue = new THREE.Color("#48baff");
  const orange = new THREE.Color("#ff9b48");
  const white = new THREE.Color("#b5d4e5");
  for (let i = 0; i < crowdCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    positions.push(
      side * (475 + Math.random() * 112),
      37 + Math.random() * 88,
      (Math.random() - .5) * 680
    );
    const color = Math.random() < .43 ? (side < 0 ? blue : orange) : white;
    colors.push(color.r, color.g, color.b);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  const crowd = new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      size: 3.2,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: .88,
      depthWrite: false
    })
  );
  arena.add(crowd);
}

function buildArena() {
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(900, 600),
    material("#237ba7", .72, .12)
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  arena.add(floor);

  const checker = material("#318bb5", .9, 0);
  for (let z = -270; z <= 270; z += 60) {
    for (let x = -420; x <= 420; x += 120) {
      if ((Math.round((z + 270) / 60) + Math.round((x + 420) / 120)) % 2 === 0) {
        makeBox(arena, [120, .025, 60], [x + 60, .018, z + 30], checker, false);
      }
    }
  }

  const border = material("#153249", .47, .24, { emissive: "#09263c", emissiveIntensity: .2 });
  makeBox(arena, [920, 38, 12], [0, 18, -306], border);
  makeBox(arena, [920, 38, 12], [0, 18, 306], border);
  makeBox(arena, [12, 38, 600], [-456, 18, 0], border);
  makeBox(arena, [12, 38, 600], [456, 18, 0], border);

  const line = material("#d6f1ff", .32, .12, { emissive: "#73b5d4", emissiveIntensity: .18 });
  makeBox(arena, [2.4, .08, 600], [-450, .08, 0], line, false);
  makeBox(arena, [2.4, .08, 600], [450, .08, 0], line, false);
  makeBox(arena, [900, .08, 2.4], [0, .08, -300], line, false);
  makeBox(arena, [900, .08, 2.4], [0, .08, 300], line, false);
  makeLine(-450, 0, 450, 0, 0xccefff, .85, 2);
  const centerCircle = new THREE.Mesh(
    new THREE.TorusGeometry(50, 1.5, 8, 96),
    new THREE.MeshBasicMaterial({ color: 0xc9eaff, transparent: true, opacity: .78 })
  );
  centerCircle.rotation.x = Math.PI / 2;
  centerCircle.position.y = .16;
  arena.add(centerCircle);
  buildGoal(-300, "#199dff");
  buildGoal(300, "#ff8b21");

  const stands = material("#081927", .88, .05);
  makeBox(arena, [1100, 130, 180], [0, 55, -440], stands);
  makeBox(arena, [1100, 130, 180], [0, 55, 440], stands);
  buildStadiumCrowd();
  const railBlue = material("#169bff", .3, .15, { emissive: "#087fcf", emissiveIntensity: 1.4 });
  const railOrange = material("#ff8a23", .3, .15, { emissive: "#ef6410", emissiveIntensity: 1.3 });
  makeBox(arena, [920, 2, 2], [0, 30, -347], railBlue, false);
  makeBox(arena, [920, 2, 2], [0, 30, 347], railOrange, false);
  makeBox(arena, [2, 2, 600], [-497, 30, 0], railBlue, false);
  makeBox(arena, [2, 2, 600], [497, 30, 0], railOrange, false);

  const pillar = material("#172b3b", .55, .28);
  const lightBlue = material("#70d8ff", .25, .1, { emissive: "#2ea8ff", emissiveIntensity: 2.2 });
  const lightOrange = material("#ffd18a", .25, .1, { emissive: "#ff761a", emissiveIntensity: 2.1 });
  const beamBlue = new THREE.MeshBasicMaterial({
    color: "#3db5ff", transparent: true, opacity: .055, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide
  });
  const beamOrange = new THREE.MeshBasicMaterial({
    color: "#ff9b43", transparent: true, opacity: .05, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide
  });
  for (const x of [-430, -215, 0, 215, 430]) {
    for (const z of [-388, 388]) {
      makeBox(arena, [5, 98, 5], [x, 49, z], pillar);
      makeBox(arena, [14, 3, 10], [x, 98, z], z < 0 ? lightBlue : lightOrange, false);
      if (x !== 0) {
        const beam = new THREE.Mesh(new THREE.ConeGeometry(58, 96, 16, 1, true), z < 0 ? beamBlue : beamOrange);
        beam.position.set(x, 48, z);
        beam.renderOrder = 1;
        arena.add(beam);
      }
    }
  }

  for (let z = -290; z <= 290; z += 18) makeLine(-450, z, 450, z, 0x96cce2, .12, .5);
  scene.add(arena);
}

const garageOptions = {
  body: {
    title: "CAR DESIGN",
    description: "Choose your car body and paint finish.",
    options: [
      { name: "Octane", detail: "Balanced all-rounder", color: "#168fe8" },
      { name: "Dominus", detail: "Long and low profile", color: "#e75842" },
      { name: "Breakout", detail: "Sleek street racer", color: "#b65be8" },
      { name: "Emerald", detail: "A vivid green finish", color: "#20c68b" }
    ]
  },
  engine: {
    title: "ENGINE AUDIO",
    description: "Select a motor tone. Choose an option to preview its sound.",
    options: [
      { name: "Octane Stock", detail: "The standard Octane motor" },
      { name: "Ion", detail: "Smooth electric whine" },
      { name: "Vortex", detail: "Deep performance growl" },
      { name: "Pulse", detail: "Bright, high-pitched boost" }
    ]
  },
  decals: {
    title: "DECALS",
    description: "Add some personality to your bodywork.",
    options: [
      { name: "Lightning", detail: "Electric blue racing stripes" },
      { name: "Camo", detail: "Tactical angular pattern" },
      { name: "Flames", detail: "Hot orange speed lines" },
      { name: "Clean", detail: "No decal" }
    ]
  },
  wheels: {
    title: "WHEELS",
    description: "Pick the rims for your ride.",
    options: [
      { name: "Stock", detail: "Standard Octane wheels" },
      { name: "Turbine", detail: "Silver turbine rims" },
      { name: "Neon", detail: "Cyan-lit alloy rims" },
      { name: "Rally", detail: "Dark rally wheels" }
    ]
  },
  explosions: {
    title: "GOAL EXPLOSIONS",
    description: "Choose the celebration when you score.",
    options: [
      { name: "Classic", detail: "Basic goal celebration" },
      { name: "Solar Flare", detail: "Golden burst of light" },
      { name: "Blue Nova", detail: "Cool blue energy pop" },
      { name: "Confetti", detail: "Colorful party burst" }
    ]
  },
  toppers: {
    title: "TOPPERS",
    description: "Top off your car with a little flair.",
    options: [
      { name: "None", detail: "Keep it classic" },
      { name: "Crown", detail: "A golden champion crown" },
      { name: "Antenna", detail: "A flexible blue antenna" }
    ]
  }
};

const carMaterials = {
  body: new THREE.MeshPhysicalMaterial({ color: "#168fe8", roughness: .28, metalness: .5, clearcoat: .8, clearcoatRoughness: .18 }),
  trim: material("#09243a", .24, .38),
  glass: material("#071723", .2, .35, { metalness: .25 }),
  wheel: material("#17202a", .55, .55),
  rim: material("#b9d1df", .26, .78),
  decal: material("#a5eaff", .25, .35, { emissive: "#147ec6", emissiveIntensity: .35 }),
  topper: material("#ffd64c", .25, .5, { emissive: "#cc8b0e", emissiveIntensity: .25 })
};

const wheelMeshes = [];
let topperGroup;
let decalGroup;
let boostFlame;
let opponentCar;
let playerPose;

function clearGroup(group) {
  while (group.children.length) {
    const child = group.children.pop();
    child.parent = null;
  }
}

function makeCar(parent, color, player = false) {
  const root = new THREE.Group();
  root.scale.setScalar(18);
  parent.add(root);
  const pose = new THREE.Group();
  pose.position.y = .8;
  root.add(pose);
  const visual = new THREE.Group();
  visual.position.y = -.8;
  pose.add(visual);
  const shell = new THREE.Group();
  visual.add(shell);
  const paint = player
    ? carMaterials.body
    : new THREE.MeshPhysicalMaterial({ color, roughness: .3, metalness: .45, clearcoat: .65 });
  if (player) paint.color.set(color);

  if (player) playerPose = pose;
  makeBox(shell, [2.05, .42, 3.65], [0, .68, 0], paint);
  makeBox(shell, [1.66, .64, 1.58], [0, 1.11, .38], paint);
  makeBox(shell, [1.5, .47, 1.13], [0, 1.18, -.86], paint);
  makeBox(shell, [1.54, .1, .95], [0, 1.48, .4], carMaterials.glass, false);
  makeBox(shell, [1.37, .1, .68], [0, 1.47, -.79], carMaterials.glass, false);
  makeBox(shell, [1.94, .08, .54], [0, .89, -1.55], player ? carMaterials.trim : paint);
  makeBox(shell, [1.9, .09, .43], [0, .9, 1.63], player ? carMaterials.trim : paint);

  const headlightMat = material("#d9f6ff", .22, .1, { emissive: "#8edfff", emissiveIntensity: 1.8 });
  const tailMat = material("#ff413a", .28, .1, { emissive: "#ff1e15", emissiveIntensity: 1.3 });
  for (const side of [-1, 1]) {
    const headlight = new THREE.Mesh(new THREE.BoxGeometry(.38, .13, .06), headlightMat);
    headlight.position.set(side * .68, .68, -1.85);
    shell.add(headlight);
    const taillight = new THREE.Mesh(new THREE.BoxGeometry(.4, .12, .06), tailMat);
    taillight.position.set(side * .64, .69, 1.85);
    shell.add(taillight);
  }

  const wheels = new THREE.Group();
  visual.add(wheels);
  wheelMeshes.length = 0;
  for (const x of [-1.04, 1.04]) {
    for (const z of [-1.12, 1.12]) {
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(.42, .42, .25, 16), carMaterials.wheel);
      tire.rotation.z = Math.PI / 2;
      tire.position.set(x, .46, z);
      tire.castShadow = true;
      wheels.add(tire);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(.23, .23, .27, 12), carMaterials.rim);
      rim.rotation.z = Math.PI / 2;
      rim.position.set(x * 1.06, .46, z);
      wheels.add(rim);
      wheelMeshes.push({ tire, rim });
    }
  }

  decalGroup = new THREE.Group();
  shell.add(decalGroup);
  topperGroup = new THREE.Group();
  shell.add(topperGroup);

  const underglow = new THREE.PointLight(player ? 0x168fff : 0xff7622, player ? 28 : 18, 8);
  underglow.position.set(0, .25, 0);
  root.add(underglow);

  if (player) {
    boostFlame = new THREE.Mesh(
      new THREE.ConeGeometry(.29, 1.5, 12),
      new THREE.MeshBasicMaterial({ color: 0xffa52f, transparent: true, opacity: .85 })
    );
    boostFlame.rotation.x = Math.PI / 2;
    boostFlame.position.set(0, .58, 2.25);
    boostFlame.visible = false;
    root.add(boostFlame);
  }
  return root;
}

function createCarModels() {
  carMaterials.body.color.set("#168fe8");
  opponentCar = makeCar(opponentRoot, "#ed7c25", false);
  makeCar(carRoot, "#168fe8", true);
  carRoot.position.set(170, 0, 0);
  carRoot.rotation.y = Math.PI / 2;
  opponentRoot.position.set(-210, 0, 0);
  opponentRoot.rotation.y = Math.PI / 2;
  applyCustomization();
}

function applyCustomization() {
  if (!carRoot.children.length) return;
  const shell = carRoot.children[0].children[0].children[0];
  if (!shell) return;
  const bodyChoice = garageOptions.body.options.find(item => item.name === state.selected.body) || garageOptions.body.options[0];
  carMaterials.body.color.set(bodyChoice.color);

  const bodyBase = shell.children.find((mesh) => mesh.geometry?.type === "BoxGeometry");
  const sizeByBody = { Octane: [2.05, .42, 3.65], Dominus: [2.05, .35, 4.25], Breakout: [1.9, .4, 3.95], Emerald: [2.05, .42, 3.65] };
  if (bodyBase) {
    const dims = sizeByBody[state.selected.body] || sizeByBody.Octane;
    bodyBase.scale.set(dims[0] / 2.05, dims[1] / .42, dims[2] / 3.65);
  }

  const decal = state.selected.decals;
  clearGroup(decalGroup);
  const stripeColor = decal === "Flames" ? "#ff741e" : decal === "Camo" ? "#5b9c68" : "#b9edff";
  carMaterials.decal.color.set(stripeColor);
  if (decal !== "Clean") {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(decal === "Camo" ? .55 : .18, .025, 2.4), carMaterials.decal);
    stripe.position.set(0, 1.4, -.4);
    decalGroup.add(stripe);
    if (decal === "Lightning" || decal === "Flames") {
      for (const x of [-.57, .57]) {
        const sideStripe = new THREE.Mesh(new THREE.BoxGeometry(.11, .024, 2.1), carMaterials.decal);
        sideStripe.position.set(x, 1.0, -.26);
        decalGroup.add(sideStripe);
      }
    }
  }

  const wheelChoice = state.selected.wheels;
  const rimColor = wheelChoice === "Neon" ? "#48dfff" : wheelChoice === "Rally" ? "#68727b" : "#d8e6ed";
  for (const wheel of wheelMeshes) wheel.rim.material.color.set(rimColor);
  clearGroup(topperGroup);
  if (state.selected.toppers === "Crown") {
    const crown = new THREE.Mesh(new THREE.ConeGeometry(.38, .42, 5), carMaterials.topper);
    crown.position.set(0, 1.82, .25);
    crown.rotation.y = Math.PI / 5;
    topperGroup.add(crown);
    const band = makeBox(topperGroup, [.64, .09, .5], [0, 1.7, .25], carMaterials.topper);
    band.rotation.y = Math.PI / 5;
  } else if (state.selected.toppers === "Antenna") {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(.025, .04, .85, 8), material("#6ecfff", .3, .5));
    rod.position.set(.62, 1.75, .3);
    rod.rotation.z = -.2;
    topperGroup.add(rod);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(.12, 12, 10), material("#baf1ff", .2, .2, { emissive: "#45baff", emissiveIntensity: 1 }));
    orb.position.set(.7, 2.18, .3);
    topperGroup.add(orb);
  }
}

function buildBall() {
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(25, 32, 24),
    material("#f1f3f5", .33, .08)
  );
  ball.castShadow = true;
  ball.receiveShadow = true;
  ballRoot.add(ball);
  const panelMat = material("#192a34", .38, .16, { emissive: "#08131a", emissiveIntensity: .12 });
  for (let i = 0; i < 6; i++) {
    const panel = new THREE.Mesh(new THREE.DodecahedronGeometry(10, 0), panelMat);
    panel.position.set(Math.cos(i * Math.PI / 3) * 16, Math.sin(i * Math.PI / 3) * 16, 17);
    panel.scale.set(.62, .62, .3);
    ballRoot.add(panel);
  }
  ballRoot.position.set(0, state.ball.radius, 0);
}

function buildBoostPads() {
  const padMaterial = material("#ffc43d", .24, .22, { emissive: "#ff8c17", emissiveIntensity: .55 });
  for (const z of [-220, -110, 110, 220]) {
    for (const x of [-300, -150, 150, 300]) {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 1.5, 24), padMaterial);
      pad.position.set(x, 1.2, z);
      pad.castShadow = true;
      arena.add(pad);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(12, .7, 6, 24), material("#ffe79b", .3, .3, { emissive: "#ffbd30", emissiveIntensity: .75 }));
      ring.rotation.x = Math.PI / 2;
      ring.position.set(x, 2, z);
      arena.add(ring);
    }
  }
}

buildArena();
buildBoostPads();
createCarModels();
buildBall();

function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
const orientationHint = document.getElementById("orientationHint");
function updateOrientationHint() {
  const portrait = window.matchMedia("(orientation: portrait)").matches;
  orientationHint.classList.toggle("visible", state.running && portrait);
}
window.addEventListener("resize", updateOrientationHint);
updateOrientationHint();

function setScreen(screenId) {
  document.querySelectorAll(".screen").forEach((screen) => {
    screen.classList.toggle("active", screen.id === screenId);
  });
  state.activeScreen = screenId;
  state.running = screenId === "gameView";
  if (!state.running) state.jumpPresses = 0;
  document.getElementById("gameHud").classList.toggle("hidden", !state.running);
  updateOrientationHint();
}

function startMatch() {
  state.blueScore = 0;
  state.orangeScore = 0;
  state.matchTime = state.matchSetup.duration;
  state.jumpPresses = 0;
  state.challengeStats = { goals: 0, flips: 0, aerialTouches: 0 };
  resetTouchControls();
  resetPositions();
  setScreen("gameView");
  updateHud();
}

function returnToMenu() {
  stopEngineAudio();
  setScreen("mainMenu");
}

function openMatchSetup() {
  setScreen("matchSetupScreen");
  updateMatchSetup();
}

function updateMatchSetup() {
  document.querySelectorAll("[data-team-size]").forEach((button) => {
    button.classList.toggle("selected", Number(button.dataset.teamSize) === state.matchSetup.teamSize);
  });
  document.querySelectorAll("[data-game-mode]").forEach((button) => {
    button.classList.toggle("selected", button.dataset.gameMode === state.matchSetup.mode);
  });
  const canStartLocally = state.matchSetup.teamSize === 1 && state.matchSetup.mode === "Soccar";
  const status = document.getElementById("matchSetupStatus");
  const launch = document.getElementById("launchMatch");
  launch.disabled = !canStartLocally;
  if (canStartLocally) {
    status.textContent = "Ready: local 1v1 Standard Soccar against a bot.";
  } else if (state.matchSetup.mode !== "Soccar") {
    status.textContent = `${state.matchSetup.mode} is selected, but its game rules and arena are not implemented yet.`;
  } else {
    status.textContent = `${state.matchSetup.teamSize}v${state.matchSetup.teamSize} is selected, but multi-car teams are not implemented yet.`;
  }
}

document.querySelectorAll("[data-team-size]").forEach((button) => {
  button.addEventListener("click", () => {
    state.matchSetup.teamSize = Number(button.dataset.teamSize);
    updateMatchSetup();
  });
});
document.querySelectorAll("[data-game-mode]").forEach((button) => {
  button.addEventListener("click", () => {
    state.matchSetup.mode = button.dataset.gameMode;
    updateMatchSetup();
  });
});
document.getElementById("matchDuration").addEventListener("change", (event) => {
  state.matchSetup.duration = Number(event.currentTarget.value);
});
document.getElementById("launchMatch").addEventListener("click", () => {
  if (state.matchSetup.teamSize === 1 && state.matchSetup.mode === "Soccar") startMatch();
});
document.getElementById("startButton").addEventListener("click", openMatchSetup);
document.getElementById("openGarage").addEventListener("click", () => {
  renderGarageCategory(state.garageCategory);
  setScreen("garageScreen");
});
document.getElementById("openMarket").addEventListener("click", openMarket);
document.getElementById("openChallenges").addEventListener("click", () => {
  renderChallenges();
  setScreen("challengesScreen");
});
document.getElementById("openAccount").addEventListener("click", () => {
  document.querySelector(".account-content").scrollTop = 0;
  setScreen("accountScreen");
  updateAccountSession();
});
document.getElementById("openSettings").addEventListener("click", () => setScreen("settingsScreen"));
document.getElementById("pauseButton").addEventListener("click", returnToMenu);
document.querySelectorAll(".back-button").forEach((button) => {
  button.addEventListener("click", () => setScreen(button.dataset.screen));
});

function renderGarageCategory(category) {
  state.garageCategory = category;
  const config = garageOptions[category];
  document.getElementById("garageHeading").textContent = config.title;
  document.getElementById("garageDescription").textContent = config.description;
  document.querySelectorAll(".garage-tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.category === category));
  const container = document.getElementById("garageOptions");
  container.replaceChildren();
  config.options.forEach((option) => {
    const button = document.createElement("button");
    button.className = "option-card";
    button.classList.toggle("selected", state.selected[category] === option.name);
    button.innerHTML = `${option.color ? `<span class="swatch" style="background:${option.color}"></span>` : ""}<strong>${option.name}</strong><small>${option.detail}</small>`;
    button.addEventListener("click", () => {
      state.selected[category] = option.name;
      if (category === "engine") previewEngine(option.name);
      if (category === "explosions") triggerGoalEffect();
      applyCustomization();
      saveSettings();
      renderGarageCategory(category);
    });
    container.append(button);
  });
}

document.querySelectorAll(".garage-tab").forEach((tab) => {
  tab.addEventListener("click", () => renderGarageCategory(tab.dataset.category));
});
state.selected = loadJSON("rl3d-selected-v2", state.selected);
applyCustomization();
renderGarageCategory(state.garageCategory);

const blurSlider = document.getElementById("blurSlider");
const savedBlur = Number(localStorage.getItem("rl3d-blur") || 0);
blurSlider.value = String(clamp(savedBlur, 0, 8));
applyBlur();
blurSlider.addEventListener("input", () => {
  localStorage.setItem("rl3d-blur", blurSlider.value);
  applyBlur();
});

function applyBlur() {
  const value = Number(blurSlider.value);
  document.getElementById("blurValue").textContent = `${value} px`;
  canvas.style.filter = value ? `blur(${value}px)` : "none";
}

function keyLabel(code) {
  if (code === "Space") return "SPACE";
  if (code.startsWith("Key")) return code.slice(3).toUpperCase();
  if (code.startsWith("Arrow")) return code.slice(5).toUpperCase();
  if (code === "ShiftLeft" || code === "ShiftRight") return "SHIFT";
  return code.replace("Digit", "");
}

function updateBindingButtons() {
  document.querySelectorAll(".binding-button").forEach((button) => {
    button.textContent = keyLabel(state.bindings[button.dataset.bind]);
    button.classList.toggle("listening", state.waitingForBinding === button.dataset.bind);
  });
}

document.querySelectorAll(".binding-button").forEach((button) => {
  button.addEventListener("click", () => {
    state.waitingForBinding = button.dataset.bind;
    document.getElementById("bindingPrompt").textContent = `Press a key for ${button.previousElementSibling.textContent}. Press Escape to cancel.`;
    updateBindingButtons();
  });
});
updateBindingButtons();

function isBound(action, event) {
  return state.bindings[action] === event.code;
}

window.addEventListener("keydown", (event) => {
  if (state.waitingForBinding) {
    event.preventDefault();
    if (event.code === "Escape") {
      state.waitingForBinding = null;
      document.getElementById("bindingPrompt").textContent = "Binding cancelled.";
    } else {
      state.bindings[state.waitingForBinding] = event.code;
      state.waitingForBinding = null;
      saveSettings();
      document.getElementById("bindingPrompt").textContent = "Keyboard bindings are saved on this device.";
    }
    updateBindingButtons();
    return;
  }
  state.keys[event.code] = true;
  if (event.code === "KeyR" && state.running) resetPositions();
  if (!event.repeat && event.code === state.bindings.jump) {
    state.jumpPresses = Math.min(2, state.jumpPresses + 1);
  }
  if (event.code === "Escape" && state.running) returnToMenu();
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) event.preventDefault();
});

window.addEventListener("keyup", (event) => { state.keys[event.code] = false; });
window.addEventListener("blur", () => {
  state.keys = {};
  resetTouchControls();
});

const touchStick = document.getElementById("touchStick");
const stickKnob = document.getElementById("stickKnob");
touchStick.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  state.touchPointer = event.pointerId;
  touchStick.setPointerCapture(event.pointerId);
  moveTouchStick(event);
});
touchStick.addEventListener("pointermove", (event) => {
  if (state.touchPointer === event.pointerId) moveTouchStick(event);
});
touchStick.addEventListener("pointerup", releaseTouchStick);
touchStick.addEventListener("pointercancel", releaseTouchStick);
touchStick.addEventListener("lostpointercapture", releaseTouchStick);

function moveTouchStick(event) {
  const rect = touchStick.getBoundingClientRect();
  const maxTravel = rect.width * .34;
  let dx = event.clientX - (rect.left + rect.width / 2);
  let dy = event.clientY - (rect.top + rect.height / 2);
  const distance = Math.hypot(dx, dy);
  if (distance > maxTravel) {
    dx *= maxTravel / distance;
    dy *= maxTravel / distance;
  }
  const normalizedX = dx / maxTravel;
  const normalizedY = dy / maxTravel;
  state.touch.steer = Math.abs(normalizedX) > .06 ? clamp(normalizedX * 1.35, -1, 1) : 0;
  state.touch.throttle = Math.abs(normalizedY) > .16 ? -normalizedY : 0;
  stickKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
}

function releaseTouchStick(event) {
  if (state.touchPointer !== event.pointerId) return;
  state.touchPointer = null;
  state.touch.steer = 0;
  state.touch.throttle = 0;
  stickKnob.style.transform = "translate(-50%, -50%)";
}

function bindTouchButton(id, property) {
  const button = document.getElementById(id);
  const press = (event) => {
    event.preventDefault();
    state.touch[property] = true;
    if (property === "jump") state.jumpPresses = Math.min(2, state.jumpPresses + 1);
    button.classList.add("pressed");
    button.setPointerCapture(event.pointerId);
  };
  const release = () => {
    state.touch[property] = false;
    button.classList.remove("pressed");
  };
  button.addEventListener("pointerdown", press);
  button.addEventListener("pointerup", release);
  button.addEventListener("pointercancel", release);
  button.addEventListener("lostpointercapture", release);
}

function resetTouchControls() {
  state.touchPointer = null;
  Object.assign(state.touch, { steer: 0, throttle: 0, brake: false, boost: false, jump: false });
  if (stickKnob) stickKnob.style.transform = "translate(-50%, -50%)";
  document.querySelectorAll(".touch-action").forEach((button) => button.classList.remove("pressed"));
}

bindTouchButton("touchJump", "jump");
bindTouchButton("touchBoost", "boost");
bindTouchButton("touchBrake", "brake");

window.addEventListener("gamepadconnected", (event) => {
  state.gamepadIndex = event.gamepad.index;
  updateGamepadStatus(event.gamepad);
});
window.addEventListener("gamepaddisconnected", (event) => {
  if (state.gamepadIndex === event.gamepad.index) state.gamepadIndex = null;
  updateGamepadStatus(null);
});

function updateGamepadStatus(gamepad) {
  const status = document.getElementById("gamepadStatus");
  if (!gamepad) {
    const message = "No controller detected. Pair your DualSense over Bluetooth, then press any button.";
    if (status.textContent !== message) status.textContent = message;
    status.classList.remove("connected");
    return;
  }
  const message = `Connected: ${gamepad.id}`;
  if (status.textContent !== message) status.textContent = message;
  status.classList.add("connected");
}

function readGamepad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  let pad = state.gamepadIndex === null ? null : pads[state.gamepadIndex];
  if (!pad) pad = Array.from(pads).find(Boolean) || null;
  if (!pad) return { throttle: 0, steer: 0, braking: false, boost: false, jump: false };
  state.gamepadIndex = pad.index;
  updateGamepadStatus(pad);
  const buttons = pad.buttons;
  const previous = state.previousGamepadButtons;
  const justPressed = (index) => Boolean(buttons[index]?.pressed && !previous[index]);
  if (state.running && justPressed(9)) returnToMenu();
  if (state.activeScreen === "mainMenu" && justPressed(0)) openMatchSetup();
  state.previousGamepadButtons = buttons.map((button) => button.pressed);
  return {
    throttle: Math.max(buttons[7]?.value || 0, 0),
    braking: (buttons[6]?.value || 0) > .3,
    steer: Math.abs(pad.axes[0] || 0) > .12 ? pad.axes[0] : 0,
    jump: Boolean(buttons[0]?.pressed),
    boost: Boolean(buttons[1]?.pressed)
  };
}

function keyboardInput() {
  return {
    throttle: (state.keys[state.bindings.accelerate] ? 1 : 0) - (state.keys[state.bindings.brake] ? 1 : 0),
    steer: (state.keys[state.bindings.right] ? 1 : 0) - (state.keys[state.bindings.left] ? 1 : 0),
    braking: state.keys[state.bindings.brake],
    boost: state.keys[state.bindings.boost],
    jump: state.keys[state.bindings.jump]
  };
}

function currentInput() {
  const keyboard = keyboardInput();
  const gamepad = state.gamepadInput;
  const touch = state.touch;
  const gamepadActive = Math.abs(gamepad.steer) > .08 || gamepad.throttle > 0 || gamepad.braking || gamepad.boost || gamepad.jump;
  const touchActive = Math.abs(touch.steer) > .08 || Math.abs(touch.throttle) > .08 || touch.brake || touch.boost || touch.jump;
  const preferred = gamepadActive ? gamepad : touchActive ? {
    throttle: touch.brake ? Math.min(touch.throttle, -.7) : touch.throttle,
    steer: touch.steer,
    braking: touch.brake,
    boost: touch.boost,
    jump: touch.jump
  } : keyboard;
  return {
    throttle: preferred.throttle,
    steer: preferred.steer,
    braking: preferred.braking,
    boost: preferred.boost,
    jump: preferred.jump
  };
}

function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
function getMaxBoost() { return 70 + state.vehicleStats.boost / 2; }

function resetPositions() {
  state.jumpPresses = 0;
  Object.assign(state.car, {
    x: 0, z: 170, vx: 0, vz: 0, yaw: 0, boost: getMaxBoost(),
    jumpVelocity: 0, airborne: false, jumpCount: 0, jumpHeld: false, airPitch: 0,
    flipAxis: "", flipSign: 0, flipElapsed: 0, lastFlipReset: 0, lastBallTouch: 0,
    airDribbleTouches: 0, lastAerialTouch: 0, airDribbleAwarded: false
  });
  Object.assign(state.opponent, {
    x: 0, z: -210, vx: 0, vz: 0, yaw: 0, y: 0, jumpVelocity: 0,
    airborne: false, jumpCooldown: 0, lastBallTouch: 0
  });
  Object.assign(state.ball, { x: 0, y: state.ball.radius, z: 0, vx: 0, vy: 0, vz: 0 });
  carRoot.position.set(170, 0, 0);
  carRoot.rotation.set(0, Math.PI / 2, 0);
  playerPose.rotation.set(0, 0, 0);
  opponentRoot.position.set(-210, 0, 0);
  opponentRoot.rotation.y = Math.PI / 2;
  ballRoot.position.set(0, state.ball.radius, 0);
}

function updateCar(dt, input) {
  const car = state.car;
  const throttle = input.throttle;
  const jumpPressed = input.jumpPressed || (input.jump && !car.jumpHeld);
  car.jumpHeld = input.jump;
  const speed = Math.hypot(car.vx, car.vz);
  car.yaw -= input.steer * (2.9 + Math.min(speed / 170, 1) * 1.05) *
    (.75 + state.vehicleStats.agility / 240) * dt;
  if (throttle) {
    const acceleratingAgainstMotion = speed > 8 && Math.sign(throttle) !== Math.sign(car.vx * -Math.sin(car.yaw) + car.vz * -Math.cos(car.yaw));
    const accel = input.boost && car.boost > 0 && throttle > 0 ? 310 : (acceleratingAgainstMotion ? 370 : 225);
    car.vx += -Math.sin(car.yaw) * throttle * accel * dt;
    car.vz += -Math.cos(car.yaw) * throttle * accel * dt;
  }
  if (input.boost && car.boost > 0 && throttle >= 0) {
    car.boost = Math.max(0, car.boost - 32 * dt);
  } else {
    car.boost = Math.min(getMaxBoost(), car.boost + 8 * dt);
  }
  const forwardX = -Math.sin(car.yaw);
  const forwardZ = -Math.cos(car.yaw);
  let forwardSpeed = car.vx * forwardX + car.vz * forwardZ;
  let lateralSpeed = car.vx * -forwardZ + car.vz * forwardX;
  const braking = input.braking || (throttle && Math.sign(throttle) !== Math.sign(forwardSpeed) && Math.abs(forwardSpeed) > 10);
  forwardSpeed *= Math.exp(-(braking ? 7.5 : throttle ? .75 : 3.2) * dt);
  lateralSpeed *= Math.exp(-11 * dt);
  car.vx = forwardX * forwardSpeed - forwardZ * lateralSpeed;
  car.vz = forwardZ * forwardSpeed + forwardX * lateralSpeed;
  const normalSpeed = 250 + state.vehicleStats.speed * (5 / 6);
  const maxSpeed = input.boost ? normalSpeed + 80 : normalSpeed;
  const newSpeed = Math.hypot(car.vx, car.vz);
  if (newSpeed > maxSpeed) {
    car.vx *= maxSpeed / newSpeed;
    car.vz *= maxSpeed / newSpeed;
  }
  car.x += car.vx * dt;
  car.z += car.vz * dt;
  car.x = clamp(car.x, -435, 435);
  car.z = clamp(car.z, -284, 284);

  if (jumpPressed && !car.airborne) {
    car.airborne = true;
    car.jumpCount = 1;
    car.jumpVelocity = 210;
    announceMove("JUMP");
  } else if (jumpPressed && car.airborne && car.jumpCount === 1) {
    startAerialFlip(car, input);
  }
  if (car.airborne) {
    car.jumpVelocity -= 480 * dt;
    carRoot.position.y += car.jumpVelocity * dt;
    car.airPitch += (clamp(input.throttle, -1, 1) * .72 - car.airPitch) * (1 - Math.exp(-dt * 3.2));
    if (carRoot.position.y <= 0) {
      carRoot.position.y = 0;
      car.airborne = false;
      car.jumpVelocity = 0;
      car.jumpCount = 0;
      car.flipAxis = "";
      car.flipSign = 0;
      car.flipElapsed = 0;
      car.airPitch = 0;
      car.airDribbleTouches = 0;
      car.airDribbleAwarded = false;
    }
  } else {
    car.airPitch *= Math.exp(-dt * 7);
  }
  carRoot.position.x = car.z;
  carRoot.position.z = -car.x;
  carRoot.rotation.set(0, car.yaw + Math.PI / 2, 0);
  if (car.flipElapsed < car.flipDuration && car.flipAxis) {
    car.flipElapsed = Math.min(car.flipDuration, car.flipElapsed + dt);
    const progress = car.flipElapsed / car.flipDuration;
    const rotation = car.flipSign * Math.PI * 2 * progress;
    playerPose.rotation.set(
      car.flipAxis === "x" ? car.airPitch + rotation : car.airPitch,
      0,
      car.flipAxis === "z" ? rotation : 0
    );
    if (car.flipElapsed >= car.flipDuration) {
      car.flipAxis = "";
      car.flipSign = 0;
      playerPose.rotation.set(car.airPitch, 0, 0);
    }
  } else {
    playerPose.rotation.set(car.airPitch, 0, 0);
  }
  for (const wheel of wheelMeshes) {
    wheel.tire.rotation.x += speed * dt * .025;
    wheel.rim.rotation.x = wheel.tire.rotation.x;
  }
  if (boostFlame) {
    boostFlame.visible = input.boost && car.boost > 0 && throttle >= 0;
    boostFlame.scale.setScalar(.7 + Math.random() * .45);
  }
}

function startAerialFlip(car, input) {
  const forwardX = -Math.sin(car.yaw);
  const forwardZ = -Math.cos(car.yaw);
  const forwardSpeed = car.vx * forwardX + car.vz * forwardZ;
  const direction = Math.abs(input.throttle) > .2
    ? Math.sign(input.throttle)
    : Math.abs(forwardSpeed) > 24 ? Math.sign(forwardSpeed) : 1;

  car.flipElapsed = 0;
  car.jumpCount = 2;
  car.jumpVelocity = Math.max(car.jumpVelocity, 30);
  updateChallengeProgress("flips");
  if (Math.abs(input.steer) > .18 && Math.abs(input.steer) > Math.abs(input.throttle)) {
    car.flipAxis = "z";
    car.flipSign = Math.sign(input.steer);
    const rightX = Math.cos(car.yaw);
    const rightZ = -Math.sin(car.yaw);
    car.vx += rightX * car.flipSign * 210;
    car.vz += rightZ * car.flipSign * 210;
    announceMove(car.flipSign > 0 ? "SIDE FLIP →" : "SIDE FLIP ←");
  } else {
    car.flipAxis = "x";
    car.flipSign = -direction;
    car.vx += forwardX * direction * 250;
    car.vz += forwardZ * direction * 250;
    announceMove(direction > 0 ? "FORWARD FLIP" : "BACK FLIP");
  }
}

function updateOpponent(dt) {
  const opponent = state.opponent;
  const ball = state.ball;
  opponent.jumpCooldown = Math.max(0, opponent.jumpCooldown - dt);

  const ownGoalZ = -300;
  const timeToGoal = ball.vz < -18 ? (ownGoalZ - ball.z) / ball.vz : -1;
  const goalThreat = timeToGoal > 0 && timeToGoal < 3.2;
  const safeGoalTime = goalThreat ? timeToGoal : 0;
  const goalX = clamp(ball.x + ball.vx * safeGoalTime, -430, 430);
  const goalY = Math.max(ball.radius, ball.y + ball.vy * safeGoalTime - 240 * safeGoalTime * safeGoalTime);
  const defending = goalThreat && Math.abs(goalX) < 145 && goalY < 105;
  const interceptTime = .45;
  const predictedX = clamp(ball.x + ball.vx * interceptTime, -390, 390);
  const predictedZ = clamp(ball.z + ball.vz * interceptTime, -270, 270);
  let targetX;
  let targetZ;

  if (defending) {
    const blockTime = ball.vz < -18 ? clamp((-255 - ball.z) / ball.vz, 0, 1.4) : 0;
    targetX = clamp(ball.x + ball.vx * blockTime, -105, 105);
    targetZ = ball.z < -245 ? -282 : -250;
  } else {
    const fromGoalX = predictedX;
    const fromGoalZ = predictedZ - ownGoalZ;
    const length = Math.hypot(fromGoalX, fromGoalZ) || 1;
    targetX = predictedX - fromGoalX / length * 48;
    targetZ = predictedZ - fromGoalZ / length * 48;
  }

  const targetDeltaX = targetX - opponent.x;
  const targetDeltaZ = targetZ - opponent.z;
  const targetDistance = Math.hypot(targetDeltaX, targetDeltaZ);
  const desiredYaw = Math.atan2(-targetDeltaX, -targetDeltaZ);
  let angleDiff = desiredYaw - opponent.yaw;
  while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
  while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
  opponent.yaw += clamp(angleDiff, -4.4 * dt, 4.4 * dt);
  const facing = Math.max(0, Math.cos(angleDiff));
  const accelerate = targetDistance > 24 && facing > .3;
  const acceleration = defending ? 410 : 315;
  if (accelerate) {
    opponent.vx += -Math.sin(opponent.yaw) * acceleration * facing * dt;
    opponent.vz += -Math.cos(opponent.yaw) * acceleration * facing * dt;
  }
  opponent.vx *= Math.exp(-(targetDistance < 45 ? 3.8 : 1.05) * dt);
  opponent.vz *= Math.exp(-(targetDistance < 45 ? 3.8 : 1.05) * dt);
  const speed = Math.hypot(opponent.vx, opponent.vz);
  const maxSpeed = defending ? 310 : 265;
  if (speed > maxSpeed) {
    opponent.vx *= maxSpeed / speed;
    opponent.vz *= maxSpeed / speed;
  }
  opponent.x = clamp(opponent.x + opponent.vx * dt, -430, 430);
  opponent.z = clamp(opponent.z + opponent.vz * dt, -280, 280);

  const ballDistance = Math.hypot(ball.x + ball.vx * .25 - opponent.x, ball.z + ball.vz * .25 - opponent.z);
  if (!opponent.airborne && opponent.jumpCooldown <= 0 && ballDistance < 100 && ball.y > 48 && ball.y < 155) {
    opponent.airborne = true;
    opponent.jumpVelocity = 205;
    opponent.jumpCooldown = 1.8;
  }
  if (opponent.airborne) {
    opponent.jumpVelocity -= 480 * dt;
    opponent.y = Math.max(0, opponent.y + opponent.jumpVelocity * dt);
    if (opponent.y <= 0) {
      opponent.airborne = false;
      opponent.jumpVelocity = 0;
    }
  }

  opponentCar.position.set(opponent.z, opponent.y, -opponent.x);
  opponentCar.rotation.y = opponent.yaw + Math.PI / 2;
}

function tryFlipReset() {
  const car = state.car;
  const ball = state.ball;
  const now = performance.now();
  if (!car.airborne || car.jumpCount < 2 || ball.y < carRoot.position.y + 20 || now - car.lastFlipReset < 450) return;

  const wheelX = 18.72;
  const wheelZ = 20.16;
  const wheelY = carRoot.position.y + 8.28;
  const contactDistance = ball.radius + 12;
  let contacts = 0;
  for (const side of [-1, 1]) {
    for (const length of [-1, 1]) {
      const localX = side * wheelX;
      const localZ = length * wheelZ;
      const pointX = car.x + localX * Math.cos(car.yaw) + localZ * Math.sin(car.yaw);
      const pointZ = car.z - localX * Math.sin(car.yaw) + localZ * Math.cos(car.yaw);
      const dx = ball.x - pointX;
      const dy = ball.y - wheelY;
      const dz = ball.z - pointZ;
      if (dx * dx + dy * dy + dz * dz <= contactDistance * contactDistance) contacts++;
    }
  }
  if (contacts >= 3) {
    car.jumpCount = 1;
    car.lastFlipReset = now;
    announceMove("FLIP RESET!");
  }
}

function collideCarBall(car, carY = 0, isPlayer = false) {
  const ball = state.ball;
  const dx = ball.x - car.x;
  const dz = ball.z - car.z;
  const distance = Math.hypot(dx, dz) || .001;
  const minimum = 45;
  const verticalOverlap = ball.y + ball.radius > carY && ball.y - ball.radius < carY + 40;
  if (distance < minimum && verticalOverlap) {
    const nx = dx / distance;
    const nz = dz / distance;
    ball.x = car.x + nx * minimum;
    ball.z = car.z + nz * minimum;
    const now = performance.now();
    if (now - car.lastBallTouch > 120) {
      const speed = Math.hypot(car.vx, car.vz);
      const impactMultiplier = isPlayer ? .7 + state.vehicleStats.strength / 200 : 1;
      ball.vx += (nx * 90 + car.vx * .38) * impactMultiplier;
      ball.vz += (nz * 90 + car.vz * .38) * impactMultiplier;
      const roofTouch = ball.y > carY + 22;
      ball.vy = Math.max(ball.vy, roofTouch ? 75 + Math.min(speed * .24, 95) : 18);
      car.lastBallTouch = now;
      if (isPlayer && roofTouch && car.airborne) {
        if (now - car.lastAerialTouch > 2000) {
          car.airDribbleTouches = 0;
          car.airDribbleAwarded = false;
        }
        car.airDribbleTouches++;
        car.lastAerialTouch = now;
        if (car.airDribbleTouches >= 3 && !car.airDribbleAwarded) {
          car.airDribbleAwarded = true;
          announceMove("AIR DRIBBLE!");
          updateChallengeProgress("aerialTouches");
        } else if (car.airDribbleTouches < 3) {
          announceMove(`AERIAL TOUCH ${car.airDribbleTouches}/3`);
        }
      }
    }
  }
}

function updateBall(dt) {
  const ball = state.ball;
  ball.vy -= 480 * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;
  ball.vx *= Math.exp(-.4 * dt);
  ball.vz *= Math.exp(-.4 * dt);
  if (ball.y < ball.radius) {
    ball.y = ball.radius;
    ball.vy = Math.abs(ball.vy) > 25 ? Math.abs(ball.vy) * .63 : 0;
  }

  const halfX = 450 - ball.radius;
  if (ball.x < -halfX || ball.x > halfX) {
    ball.x = clamp(ball.x, -halfX, halfX);
    ball.vx *= -.72;
  }
  const goalMouth = Math.abs(ball.x) < 105 - ball.radius && ball.y < 75 - ball.radius;
  if (ball.z < -300 && goalMouth) {
    scoreGoal("orange");
  } else if (ball.z > 300 && goalMouth) {
    scoreGoal("blue");
  } else if (ball.z < -294 || ball.z > 294) {
    ball.z = clamp(ball.z, -294, 294);
    ball.vz *= -.72;
  }
  if (ball.y > 170) {
    ball.y = 170;
    ball.vy *= -.35;
  }
  tryFlipReset();
  collideCarBall(state.car, carRoot.position.y, true);
  collideCarBall(state.opponent, state.opponent.y);
  ballRoot.position.set(ball.z, ball.y, -ball.x);
  ballRoot.rotation.x += ball.vz * dt * .018;
  ballRoot.rotation.z -= ball.vx * dt * .018;
}

function triggerGoalEffect() {
  const styles = {
    Classic: [0xdaf3ff, 0x7dc7ff],
    "Solar Flare": [0xffaa32, 0xffed91],
    "Blue Nova": [0x38caff, 0xd8f7ff],
    "Confetti": [0xff3d72, 0x38dca4]
  };
  const colors = styles[state.selected.explosions] || styles["Solar Flare"];
  for (let i = 0; i < 60; i++) {
    const geometry = new THREE.SphereGeometry(.9 + Math.random() * 1.4, 6, 5);
    const particle = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: colors[i % 2] }));
    particle.position.set((Math.random() - .5) * 26, 20 + Math.random() * 30, (Math.random() - .5) * 24);
    particle.userData.velocity = new THREE.Vector3((Math.random() - .5) * 230, Math.random() * 190, (Math.random() - .5) * 230);
    particle.userData.life = 1.6;
    scene.add(particle);
    particles.push(particle);
  }
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const particle = particles[i];
    particle.userData.life -= dt;
    particle.position.addScaledVector(particle.userData.velocity, dt);
    particle.userData.velocity.y -= 180 * dt;
    particle.rotation.x += dt * 3;
    particle.rotation.y += dt * 4;
    if (particle.userData.life <= 0) {
      scene.remove(particle);
      particle.geometry.dispose();
      particle.material.dispose();
      particles.splice(i, 1);
    }
  }
}

function scoreGoal(team) {
  if (state.goalPause > 0) return;
  if (team === "blue") {
    state.blueScore++;
    updateChallengeProgress("goals");
  }
  else state.orangeScore++;
  const banner = document.getElementById("goalBanner");
  const teamLabel = document.getElementById("goalTeam");
  teamLabel.textContent = team === "blue" ? "BLUE TEAM" : "ORANGE TEAM";
  teamLabel.style.color = team === "blue" ? "#66bdff" : "#ffad43";
  banner.classList.add("show");
  state.goalPause = 2.4;
  triggerGoalEffect();
  window.setTimeout(() => {
    banner.classList.remove("show");
    resetPositions();
  }, 2000);
  updateHud();
}

function updateHud() {
  document.getElementById("blueScore").textContent = String(state.blueScore);
  document.getElementById("orangeScore").textContent = String(state.orangeScore);
  document.getElementById("boostNumber").textContent = String(Math.round(state.car.boost));
  document.getElementById("boostFill").style.width =
    `${clamp(state.car.boost / getMaxBoost() * 100, 0, 100)}%`;
  const mins = Math.floor(state.matchTime / 60);
  const secs = Math.floor(state.matchTime % 60);
  document.getElementById("clock").textContent = `${mins}:${String(secs).padStart(2, "0")}`;
}

function previewEngine(name) {
  stopEngineAudio();
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  const audio = new AudioContext();
  state.engineSound = audio;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = name === "Vortex" ? "sawtooth" : name === "Pulse" ? "square" : "triangle";
  oscillator.frequency.setValueAtTime(name === "Vortex" ? 75 : name === "Pulse" ? 240 : 130, audio.currentTime);
  oscillator.frequency.exponentialRampToValueAtTime(name === "Vortex" ? 135 : name === "Pulse" ? 420 : 230, audio.currentTime + .42);
  gain.gain.setValueAtTime(.0001, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(.055, audio.currentTime + .06);
  gain.gain.exponentialRampToValueAtTime(.0001, audio.currentTime + .62);
  oscillator.connect(gain);
  gain.connect(audio.destination);
  oscillator.start();
  oscillator.stop(audio.currentTime + .65);
  oscillator.onended = () => { if (state.engineSound === audio) state.engineSound = null; audio.close(); };
}

function stopEngineAudio() {
  if (state.engineSound) {
    state.engineSound.close();
    state.engineSound = null;
  }
}

function updateSimulation(dt) {
  if (!state.running) return;
  if (state.goalPause > 0) {
    state.goalPause = Math.max(0, state.goalPause - dt);
    return;
  }
  state.matchTime = Math.max(0, state.matchTime - dt);
  const input = currentInput();
  input.jumpPressed = state.jumpPresses > 0;
  if (input.jumpPressed) state.jumpPresses--;
  updateCar(dt, input);
  updateOpponent(dt);
  updateBall(dt);
  updateHud();
}

function updateCamera(dt) {
  const car = state.car;
  const fieldFocusX = state.running ? clamp(car.z * .55 + state.ball.z * .45, -250, 250) : 0;
  const desired = state.running
    ? new THREE.Vector3(fieldFocusX, 340 / cameraZoom + carRoot.position.y * .2, 720 / cameraZoom)
    : new THREE.Vector3(0, 560 / cameraZoom, 840 / cameraZoom);
  const target = state.running
    ? new THREE.Vector3(fieldFocusX, 0, 0)
    : new THREE.Vector3(0, 8, 0);
  camera.position.lerp(desired, 1 - Math.exp(-dt * 2.4));
  cameraTarget.lerp(target, 1 - Math.exp(-dt * 3));
  camera.lookAt(cameraTarget);
  if (!state.running) {
    carRoot.rotation.y += dt * .1;
    carRoot.position.y = Math.sin(state.menuTime * 1.2) * 1.2;
  }
}

initPartyControls();
initAccountControls();
initCreatorGrants();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - state.lastFrame) / 1000, .04);
  state.lastFrame = now;
  state.menuTime += dt;
  state.gamepadInput = readGamepad();
  updateSimulation(dt);
  updateParticles(dt);
  updateCamera(dt);
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);

document.addEventListener("wheel", (event) => {
  cameraZoom = clamp(cameraZoom + (event.deltaY > 0 ? -.08 : .08), .55, 2.5);
  updateZoomLabel();
}, { passive: true });
window.addEventListener("keydown", (event) => {
  if (event.key === "+" || event.key === "=") cameraZoom = clamp(cameraZoom + .1, .55, 2.5);
  if (event.key === "-" || event.key === "_") cameraZoom = clamp(cameraZoom - .1, .55, 2.5);
  updateZoomLabel();
});

function updateZoomLabel() {
  document.getElementById("zoomLevel").textContent = `${Math.round(cameraZoom * 100)}%`;
}

document.getElementById("zoomIn").addEventListener("click", () => {
  cameraZoom = clamp(cameraZoom + .15, .55, 2.5);
  updateZoomLabel();
});
document.getElementById("zoomOut").addEventListener("click", () => {
  cameraZoom = clamp(cameraZoom - .15, .55, 2.5);
  updateZoomLabel();
});

canvas.style.touchAction = "none";
canvas.addEventListener("touchstart", (event) => {
  if (event.touches.length !== 2) return;
  event.preventDefault();
  pinchStartDistance = touchDistance(event.touches);
  pinchStartZoom = cameraZoom;
}, { passive: false });
canvas.addEventListener("touchmove", (event) => {
  if (event.touches.length !== 2 || pinchStartDistance === 0) return;
  event.preventDefault();
  cameraZoom = clamp(pinchStartZoom * touchDistance(event.touches) / pinchStartDistance, .55, 2.5);
  updateZoomLabel();
}, { passive: false });
canvas.addEventListener("touchend", (event) => {
  if (event.touches.length < 2) pinchStartDistance = 0;
});

function touchDistance(touches) {
  return Math.hypot(
    touches[0].clientX - touches[1].clientX,
    touches[0].clientY - touches[1].clientY
  );
}
