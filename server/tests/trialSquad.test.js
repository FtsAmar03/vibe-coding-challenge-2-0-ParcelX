import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";

process.env.NODE_ENV = "production";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-apex-phase2";
process.env.CLIENT_URL = process.env.CLIENT_URL || "http://localhost:1234";
const explicitTestMongoUri =
  process.env.TEST_MONGO_URI || process.env.MONGODB_URI || process.env.MONGO_URI;
if (explicitTestMongoUri) {
  process.env.MONGODB_URI = explicitTestMongoUri;
}

const { default: app } = await import("../src/server.js");
const { default: User } = await import("../src/models/User.js");
const { default: Player } = await import("../src/models/Player.js");
const { default: Session } = await import("../src/models/Session.js");
const { default: Match } = await import("../src/models/Match.js");
const { default: TrialSquad } = await import("../src/models/TrialSquad.js");

let server;
let baseUrl;

async function apiReq(path, { method = "GET", token = null, body = null } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test.before(async () => {
  if (!explicitTestMongoUri) {
    throw new Error(
      "TEST_MONGO_URI (or MONGODB_URI / MONGO_URI before server/.env) must be set to run integration tests.",
    );
  }
  await mongoose.connect(explicitTestMongoUri);
  await Promise.all([
    User.deleteMany({}),
    Player.deleteMany({}),
    Session.deleteMany({}),
    Match.deleteMany({}),
    TrialSquad.deleteMany({}),
  ]);
  await TrialSquad.syncIndexes();

  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await mongoose.disconnect();
});

test("Health endpoint and strict production CORS verification", async () => {
  // Allowed origin health check
  const healthRes = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: "http://localhost:1234" },
  });
  assert.equal(healthRes.status, 200);
  assert.equal(
    healthRes.headers.get("access-control-allow-origin"),
    "http://localhost:1234",
  );
  const healthData = await healthRes.json();
  assert.equal(healthData.status, "ok");
  assert.equal(healthData.env.hasMongoUri, true);
  assert.equal(healthData.env.hasJwtSecret, true);
  assert.equal(healthData.env.hasClientUrl, true);

  // CORS preflight OPTIONS request
  const preflightRes = await fetch(`${baseUrl}/api/squads`, {
    method: "OPTIONS",
    headers: {
      Origin: "http://localhost:1234",
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "Content-Type, Authorization",
    },
  });
  assert.ok(preflightRes.status === 200 || preflightRes.status === 204);
  assert.equal(
    preflightRes.headers.get("access-control-allow-origin"),
    "http://localhost:1234",
  );

  // Disallowed origin rejected in production (no wildcard CORS)
  const blockedRes = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: "https://untrusted.example.com" },
  });
  assert.equal(blockedRes.status, 403);
});

test("Apex Academy Phase 1 regression + Phase 2 Trial Squad full integration suite", async () => {
  // 1. Auth Security: Public signup cannot create Coach or Scout accounts
  let res = await apiReq("/api/auth/signup", {
    method: "POST",
    body: {
      name: "Rogue Coach",
      email: "rogue-coach@apex.test",
      password: "password123",
      role: "coach",
    },
  });
  assert.equal(res.status, 403);
  assert.equal(await User.findOne({ email: "rogue-coach@apex.test" }), null);

  res = await apiReq("/api/auth/signup", {
    method: "POST",
    body: {
      name: "Rogue Scout",
      email: "rogue-scout@apex.test",
      password: "password123",
      role: "scout",
    },
  });
  assert.equal(res.status, 403);
  assert.equal(await User.findOne({ email: "rogue-scout@apex.test" }), null);

  res = await apiReq("/api/auth/register", {
    method: "POST",
    body: {
      name: "Rogue Register Coach",
      email: "rogue-register@apex.test",
      password: "password123",
    },
  });
  assert.equal(res.status, 403);
  assert.equal(await User.findOne({ email: "rogue-register@apex.test" }), null);

  // Provision existing Coach and Scout accounts (simulating pre-existing / admin-provisioned accounts)
  const hashedCoachPw = await bcrypt.hash("password123", 10);
  await User.create([
    {
      name: "Coach Vikram",
      email: "coach@apex.test",
      password: hashedCoachPw,
      role: "coach",
    },
    {
      name: "Scout Meera",
      email: "scout@apex.test",
      password: hashedCoachPw,
      role: "scout",
    },
  ]);

  const coachLogin = await apiReq("/api/auth/login", {
    method: "POST",
    body: { email: "coach@apex.test", password: "password123" },
  });
  assert.equal(coachLogin.status, 200);
  assert.equal(coachLogin.data.user.role, "coach");
  const coachToken = coachLogin.data.token;

  const scoutLogin = await apiReq("/api/auth/login", {
    method: "POST",
    body: { email: "scout@apex.test", password: "password123" },
  });
  assert.equal(scoutLogin.status, 200);
  assert.equal(scoutLogin.data.user.role, "scout");
  const scoutToken = scoutLogin.data.token;

  // Unauthenticated access blocked
  const unauth = await apiReq("/api/squads");
  assert.equal(unauth.status, 401);

  // 2. Create 6 Ready Cricket players, 2 Ineligible Cricket players, 4 Ready Football players, 1 Ready Hockey player
  const createP = async (name, sport, age = 18) => {
    const r = await apiReq("/api/players", {
      method: "POST",
      token: coachToken,
      body: { name, age, sport },
    });
    assert.equal(r.status, 201);
    return r.data.player;
  };

  const c1 = await createP("Aarav Sharma", "Cricket");
  const c2 = await createP("Rohan Verma", "Cricket");
  const c3 = await createP("Kabir Patel", "Cricket");
  const c4 = await createP("Vikram Nair", "Cricket");
  const c5 = await createP("Devansh Rao", "Cricket");
  const c6 = await createP("Zaid Unscored", "Cricket");
  const cLowAtt = await createP("Low Attendance", "Cricket"); // < 75% attendance, high score
  const cOneMatch = await createP("One Match", "Cricket"); // < 2 matches, high score

  const f1 = await createP("Ishaan Mehta", "Football");
  const f2 = await createP("Karan Malhotra", "Football");
  const f3 = await createP("Arjun Das", "Football");
  const f4 = await createP("Aditya Bose", "Football");

  const h1 = await createP("Hockey Ace", "Hockey");

  // Link player login accounts for c1 (Selected) and c6 (Out)
  res = await apiReq("/api/auth/signup", {
    method: "POST",
    body: {
      name: "Aarav Sharma",
      email: "c1@apex.test",
      password: "password123",
      role: "player",
      age: 18,
      sport: "Cricket",
    },
  });
  assert.equal(res.status, 201);
  const c1Token = (
    await apiReq("/api/auth/login", {
      method: "POST",
      body: { email: "c1@apex.test", password: "password123" },
    })
  ).data.token;

  res = await apiReq("/api/auth/signup", {
    method: "POST",
    body: {
      name: "Zaid Unscored",
      email: "c6@apex.test",
      password: "password123",
      age: 18,
      sport: "Cricket",
    },
  });
  assert.equal(res.status, 201);
  assert.equal(res.data.user.role, "player");
  const c6Token = (
    await apiReq("/api/auth/login", {
      method: "POST",
      body: { email: "c6@apex.test", password: "password123" },
    })
  ).data.token;

  // Player cannot access Coach-only or Scout-accessible APIs
  const playerCreatePlayer = await apiReq("/api/players", {
    method: "POST",
    token: c1Token,
    body: { name: "Bypass", age: 18, sport: "Cricket" },
  });
  assert.equal(playerCreatePlayer.status, 403);

  const playerReadReady = await apiReq("/api/players/ready", { token: c1Token });
  assert.equal(playerReadReady.status, 403);

  // 3. Attendance sessions (Phase 1 regression: open, mark, close, reject edit after close)
  const openAndCloseSession = async (date, sport, presentIds, absentIds = []) => {
    const s = await apiReq("/api/sessions", {
      method: "POST",
      token: coachToken,
      body: { date, sport },
    });
    assert.equal(s.status, 201);
    const sid = s.data._id;

    const map = {};
    for (const id of presentIds) map[id] = "Present";
    for (const id of absentIds) map[id] = "Absent";

    const put = await apiReq(`/api/sessions/${sid}/attendance`, {
      method: "PUT",
      token: coachToken,
      body: { attendance: map },
    });
    assert.equal(put.status, 200);

    const closed = await apiReq(`/api/sessions/${sid}/close`, {
      method: "POST",
      token: coachToken,
    });
    assert.equal(closed.status, 200);
    assert.equal(closed.data.status, "closed");

    // Closed session cannot be modified
    const modifyClosed = await apiReq(`/api/sessions/${sid}/attendance`, {
      method: "PUT",
      token: coachToken,
      body: { attendance: map },
    });
    assert.equal(modifyClosed.status, 400);
  };

  // 4 Cricket sessions -> c1..c6 & cOneMatch present 4/4 (100%), cLowAtt present 2/4 (50% < 75%)
  const allCricketReadyIds = [c1._id, c2._id, c3._id, c4._id, c5._id, c6._id, cOneMatch._id];
  await openAndCloseSession("2026-12-01", "Cricket", [...allCricketReadyIds, cLowAtt._id]);
  await openAndCloseSession("2026-12-02", "Cricket", [...allCricketReadyIds, cLowAtt._id]);
  await openAndCloseSession("2026-12-03", "Cricket", allCricketReadyIds, [cLowAtt._id]);
  await openAndCloseSession("2026-12-04", "Cricket", allCricketReadyIds, [cLowAtt._id]);

  // 2 Football sessions -> f1..f4 (+ c5, c6 for cross-sport scoring test) present 2/2 (100%)
  const allFootballIds = [f1._id, f2._id, f3._id, f4._id, c5._id, c6._id];
  await openAndCloseSession("2026-12-01", "Football", allFootballIds);
  await openAndCloseSession("2026-12-02", "Football", allFootballIds);

  // Strict Match Attendance Validation Cases (must reject & create zero Match rows)
  const beforeInvalidMatches = await Match.countDocuments({});

  // (a) No session on match date
  const noSessionMatch = await apiReq("/api/matches", {
    method: "POST",
    token: coachToken,
    body: {
      date: "2026-12-19",
      sport: "Cricket",
      opponent: "No Session XI",
      scores: [{ playerId: c1._id, playerName: c1.name, score: 10 }],
    },
  });
  assert.equal(noSessionMatch.status, 400);

  // (b) Session exists on date/sport, but still open
  const openSesRes = await apiReq("/api/sessions", {
    method: "POST",
    token: coachToken,
    body: { date: "2026-12-18", sport: "Cricket" },
  });
  assert.equal(openSesRes.status, 201);
  await apiReq(`/api/sessions/${openSesRes.data._id}/attendance`, {
    method: "PUT",
    token: coachToken,
    body: { attendance: { [c1._id]: "Present", [c2._id]: "Present" } },
  });
  const openSessionMatch = await apiReq("/api/matches", {
    method: "POST",
    token: coachToken,
    body: {
      date: "2026-12-18",
      sport: "Cricket",
      opponent: "Open Session XI",
      scores: [
        { playerId: c1._id, playerName: c1.name, score: 15 },
        { playerId: c2._id, playerName: c2.name, score: 20 },
      ],
    },
  });
  assert.equal(openSessionMatch.status, 400);

  // (c) Closed session where h1 has no attendance record (unmarked / missing)
  const closedWithMissingRes = await apiReq("/api/sessions", {
    method: "POST",
    token: coachToken,
    body: { date: "2026-12-17", sport: "Cricket" },
  });
  assert.equal(closedWithMissingRes.status, 201);
  await apiReq(`/api/sessions/${closedWithMissingRes.data._id}/attendance`, {
    method: "PUT",
    token: coachToken,
    body: { attendance: { [c1._id]: "Present", [c2._id]: "Absent" } },
  });
  await apiReq(`/api/sessions/${closedWithMissingRes.data._id}/close`, {
    method: "POST",
    token: coachToken,
  });

  // Multiple players, one Absent -> entire match rejected
  const multiOneAbsent = await apiReq("/api/matches", {
    method: "POST",
    token: coachToken,
    body: {
      date: "2026-12-17",
      sport: "Cricket",
      opponent: "Multi Absent XI",
      scores: [
        { playerId: c1._id, playerName: c1.name, score: 10 },
        { playerId: c2._id, playerName: c2.name, score: 10 },
      ],
    },
  });
  assert.equal(multiOneAbsent.status, 400);

  // Player without attendance record -> rejected
  const noRecordMatch = await apiReq("/api/matches", {
    method: "POST",
    token: coachToken,
    body: {
      date: "2026-12-17",
      sport: "Cricket",
      opponent: "Missing Record XI",
      scores: [{ playerId: c3._id, playerName: c3.name, score: 10 }],
    },
  });
  assert.equal(noRecordMatch.status, 400);

  // Multiple players, one unmarked/missing -> entire match rejected
  const multiOneUnmarked = await apiReq("/api/matches", {
    method: "POST",
    token: coachToken,
    body: {
      date: "2026-12-17",
      sport: "Cricket",
      opponent: "Multi Unmarked XI",
      scores: [
        { playerId: c1._id, playerName: c1.name, score: 10 },
        { playerId: c3._id, playerName: c3.name, score: 10 },
      ],
    },
  });
  assert.equal(multiOneUnmarked.status, 400);

  // Verify zero partial match records were created across all invalid attempts
  assert.equal(await Match.countDocuments({}), beforeInvalidMatches);

  // Clean up test sessions on 2026-12-17 & 2026-12-18 so c1..c3 attendance stats remain exact
  await Session.deleteMany({ date: { $in: ["2026-12-17", "2026-12-18"] } });

  // Hockey h1 has 0 sessions -> Not Ready (tests Zero Ready Players scenario)

  // Phase 1 regression: Absent player on 2026-12-04 (cLowAtt) refused on match sheet that day
  const refusedMatch = await apiReq("/api/matches", {
    method: "POST",
    token: coachToken,
    body: {
      date: "2026-12-04",
      sport: "Cricket",
      opponent: "Ranchi XI",
      scores: [{ playerId: cLowAtt._id, playerName: cLowAtt.name, score: 99 }],
    },
  });
  assert.equal(refusedMatch.status, 400);

  // Record Cricket matches:
  // c1 avg 90, c2 avg 85, c3 avg 80, c4 avg 75, c5 avg 70, c6 has 0 Cricket matches/scores?
  // Wait: c6 needs >=2 matches to be Ready! Give c6 two Football matches or two Cricket matches?
  // Note: Readiness counts total matchesPlayed across Match documents, while Cricket ranking uses Cricket scores ONLY!
  // Let's give c1..c6 2 Cricket matches? Wait: to test "Players without scores in selected sport rank last" AND be Ready (>=2 matches),
  // c6 can have 2 matches in Football (so matchesPlayed=2, Ready=true!) and 0 scores in Cricket, OR wait:
  // Even better: also give c5 a huge Football score (500) to prove Football scores do NOT affect Cricket ranking!
  const recordMatch = async (date, sport, opponent, scores) => {
    const m = await apiReq("/api/matches", {
      method: "POST",
      token: coachToken,
      body: { date, sport, opponent, scores },
    });
    assert.equal(m.status, 201);
  };

  await recordMatch("2026-12-01", "Cricket", "Opp A", [
    { playerId: c1._id, playerName: c1.name, score: 100 },
    { playerId: c2._id, playerName: c2.name, score: 85 },
    { playerId: c3._id, playerName: c3.name, score: 80 },
    { playerId: c4._id, playerName: c4.name, score: 75 },
    { playerId: c5._id, playerName: c5.name, score: 70 },
    { playerId: cLowAtt._id, playerName: cLowAtt.name, score: 999 }, // High score, <75% attendance -> Not Ready
    { playerId: cOneMatch._id, playerName: cOneMatch.name, score: 888 }, // High score, 1 match -> Not Ready
  ]);

  await recordMatch("2026-12-02", "Cricket", "Opp B", [
    { playerId: c1._id, playerName: c1.name, score: 80 }, // avg = 90
    { playerId: c2._id, playerName: c2.name, score: 85 }, // avg = 85
    { playerId: c3._id, playerName: c3.name, score: 80 }, // avg = 80
    { playerId: c4._id, playerName: c4.name, score: 75 }, // avg = 75
    { playerId: c5._id, playerName: c5.name, score: 70 }, // avg = 70
    { playerId: cLowAtt._id, playerName: cLowAtt.name, score: 999 },
  ]);

  // Football matches for f1..f4 + c6 (so c6 is Ready with >=2 matches, 0 Cricket scores -> ranks 6th/last in Cricket!)
  // Also include c5 in Football with score 500 -> must NOT raise c5's Cricket average above 70!
  await recordMatch("2026-12-01", "Football", "FB Opp 1", [
    { playerId: f1._id, playerName: f1.name, score: 4 },
    { playerId: f2._id, playerName: f2.name, score: 3 },
    { playerId: f3._id, playerName: f3.name, score: 2 },
    { playerId: f4._id, playerName: f4.name, score: 1 },
    { playerId: c6._id, playerName: c6.name, score: 50 },
    { playerId: c5._id, playerName: c5.name, score: 500 },
  ]);
  await recordMatch("2026-12-02", "Football", "FB Opp 2", [
    { playerId: f1._id, playerName: f1.name, score: 4 },
    { playerId: f2._id, playerName: f2.name, score: 3 },
    { playerId: f3._id, playerName: f3.name, score: 2 },
    { playerId: f4._id, playerName: f4.name, score: 1 },
    { playerId: c6._id, playerName: c6.name, score: 50 },
  ]);

  // Verify Ready list excludes cLowAtt and cOneMatch despite huge scores
  const readyRes = await apiReq("/api/players/ready", { token: scoutToken });
  assert.equal(readyRes.status, 200);
  const readyIds = new Set(readyRes.data.players.map((p) => String(p._id)));
  assert.equal(readyIds.has(String(cLowAtt._id)), false);
  assert.equal(readyIds.has(String(cOneMatch._id)), false);
  assert.equal(readyIds.has(String(c6._id)), true);

  // 4. Test 1: Six Ready Cricket players -> Top 5 selected, c6 Out, c5 avg remains 70 (Football 500 ignored)
  const cricketSquadRes = await apiReq("/api/squads", {
    method: "POST",
    token: coachToken,
    body: { sport: "Cricket", trialDate: "2026-12-12" },
  });
  assert.equal(cricketSquadRes.status, 201);
  const cricketSquad = cricketSquadRes.data;
  assert.equal(cricketSquad.status, "Draft");
  assert.equal(cricketSquad.isShort, false);
  assert.equal(cricketSquad.selectedPlayers.length, 5);
  assert.deepEqual(
    cricketSquad.selectedPlayers.map((p) => p.playerId),
    [c1._id, c2._id, c3._id, c4._id, c5._id],
  );
  assert.equal(cricketSquad.selectedPlayers[4].averageScore, 70);

  // Duplicate squad creation on same sport + normalized date rejected (409)
  const dupSquad = await apiReq("/api/squads", {
    method: "POST",
    token: coachToken,
    body: { sport: "cricket", trialDate: "2026-12-12T10:00:00.000Z" },
  });
  assert.equal(dupSquad.status, 409);

  // 5. Test 2: Four Ready Football players -> Short squad created (4/5, isShort: true)
  const fbSquadRes = await apiReq("/api/squads", {
    method: "POST",
    token: coachToken,
    body: { sport: "Football", trialDate: "2026-12-12" },
  });
  assert.equal(fbSquadRes.status, 201);
  const fbSquad = fbSquadRes.data;
  assert.equal(fbSquad.selectedPlayers.length, 4);
  assert.equal(fbSquad.isShort, true);

  // 6. Test: Zero Ready players -> Valid empty squad created (0/5, isShort: true)
  const hockeySquadRes = await apiReq("/api/squads", {
    method: "POST",
    token: coachToken,
    body: { sport: "Hockey", trialDate: "2026-12-12" },
  });
  assert.equal(hockeySquadRes.status, 201);
  assert.equal(hockeySquadRes.data.selectedPlayers.length, 0);
  assert.equal(hockeySquadRes.data.isShort, true);

  // Second empty squad on same date (Basketball, 0 Ready players) must NOT collide
  const bballSquadRes = await apiReq("/api/squads", {
    method: "POST",
    token: coachToken,
    body: { sport: "Basketball", trialDate: "2026-12-12" },
  });
  assert.equal(bballSquadRes.status, 201);
  assert.equal(bballSquadRes.data.selectedPlayers.length, 0);

  // 7. Test 3: Same player, second sport, same date -> Rejected
  // c1 is in Cricket on 2026-12-12 -> trying to add c1 to Football or wrong-sport check
  // Wait: c1 is Cricket; let's also test same-sport/cross-sport conflict with a real case:
  // Suppose f1 is in Football on 2026-12-12, and Coach creates Football on 2026-12-13 (allowed!).
  const fbNextDayRes = await apiReq("/api/squads", {
    method: "POST",
    token: coachToken,
    body: { sport: "Football", trialDate: "2026-12-13" },
  });
  assert.equal(fbNextDayRes.status, 201);
  assert.equal(fbNextDayRes.data.selectedPlayers.length, 4);

  // Wrong sport rejected (400)
  const wrongSportPut = await apiReq(`/api/squads/${fbSquad._id}/players`, {
    method: "PUT",
    token: coachToken,
    body: { selectedPlayers: [f1._id, f2._id, f3._id, f4._id, c1._id] },
  });
  assert.equal(wrongSportPut.status, 400);

  // Ineligible player rejected (400)
  const ineligiblePut = await apiReq(`/api/squads/${cricketSquad._id}/players`, {
    method: "PUT",
    token: coachToken,
    body: { selectedPlayers: [c1._id, c2._id, c3._id, c4._id, cLowAtt._id] },
  });
  assert.equal(ineligiblePut.status, 400);

  // >5 players rejected (400)
  const tooManyPut = await apiReq(`/api/squads/${cricketSquad._id}/players`, {
    method: "PUT",
    token: coachToken,
    body: { selectedPlayers: [c1._id, c2._id, c3._id, c4._id, c5._id, c6._id] },
  });
  assert.equal(tooManyPut.status, 400);

  // One-player-per-date across sports + concurrent same-date assignment:
  // Create a dual-sport scenario cleanly in DB (e.g. two squads on 2026-12-20, or remove c6? c6 is Cricket, not assigned on 2026-12-12)
  // Let's test removing c5 from Cricket (making it 4/5 Short), adding c6, then restoring c5.
  const removeC5 = await apiReq(`/api/squads/${cricketSquad._id}/players`, {
    method: "PUT",
    token: coachToken,
    body: { selectedPlayers: [c1._id, c2._id, c3._id, c4._id] },
  });
  assert.equal(removeC5.status, 200);
  assert.equal(removeC5.data.selectedPlayers.length, 4);
  assert.equal(removeC5.data.isShort, true);

  // Swap in c6
  const addC6 = await apiReq(`/api/squads/${cricketSquad._id}/players`, {
    method: "PUT",
    token: coachToken,
    body: { selectedPlayers: [c1._id, c2._id, c3._id, c4._id, c6._id] },
  });
  assert.equal(addC6.status, 200);
  assert.equal(addC6.data.selectedPlayers[4].playerId, c6._id);
  assert.equal(addC6.data.isShort, false);

  // Restore c5 so c1..c5 are Selected and c6 is Out
  const restoreC5 = await apiReq(`/api/squads/${cricketSquad._id}/players`, {
    method: "PUT",
    token: coachToken,
    body: { selectedPlayers: [c1._id, c2._id, c3._id, c4._id, c5._id] },
  });
  assert.equal(restoreC5.status, 200);

  // Test same-date cross-squad conflict + concurrency using two Draft squads on 2026-12-14
  // (Simulate an existing squad on 2026-12-14 holding f1, then another squad on 2026-12-14 attempting to assign f1)
  const sq14A = await TrialSquad.create({
    sport: "Badminton",
    sportKey: "badminton",
    trialDate: "2026-12-14",
    selectedPlayers: [],
    playerIds: [],
    status: "Draft",
    isShort: true,
    createdBy: coachLogin.data.user.id,
  });
  // Make f1's sport match sq14B or test direct DB/API race on two Football-compatible squads on same date:
  // Specifically, create Cricket squad on 2026-12-15 (empty) and another squad on 2026-12-15 where a player already in squad A is rejected in squad B
  const sq15A = await TrialSquad.create({
    sport: "Tennis",
    sportKey: "tennis",
    trialDate: "2026-12-15",
    selectedPlayers: [
      {
        playerId: f1._id,
        name: f1.name,
        sport: "Football",
        rank: 1,
        averageScore: 4,
        ready: true,
      },
    ],
    status: "Draft",
    isShort: true,
    createdBy: coachLogin.data.user.id,
  });
  assert.ok(sq15A._id);

  // Football squad on 2026-12-15 auto-excludes f1 because f1 is already assigned on 2026-12-15!
  const fb15 = await apiReq("/api/squads", {
    method: "POST",
    token: coachToken,
    body: { sport: "Football", trialDate: "2026-12-15" },
  });
  assert.equal(fb15.status, 201);
  assert.equal(
    fb15.data.selectedPlayers.some((p) => p.playerId === f1._id),
    false,
  );

  // Trying to manually add f1 to fb15 on 2026-12-15 must be rejected (409)
  const conflictPut = await apiReq(`/api/squads/${fb15.data._id}/players`, {
    method: "PUT",
    token: coachToken,
    body: { selectedPlayers: [f1._id, f2._id, f3._id, f4._id] },
  });
  assert.equal(conflictPut.status, 409);

  // Concurrent same-date assignment race test: two squads on 2026-12-16 trying to claim f2 at the exact same instant
  const [raceA, raceB] = await Promise.all([
    TrialSquad.create({
      sport: "Football",
      sportKey: "football",
      trialDate: "2026-12-16",
      selectedPlayers: [],
      status: "Draft",
      isShort: true,
      createdBy: coachLogin.data.user.id,
    }),
    TrialSquad.create({
      sport: "Volleyball",
      sportKey: "volleyball",
      trialDate: "2026-12-16",
      selectedPlayers: [],
      status: "Draft",
      isShort: true,
      createdBy: coachLogin.data.user.id,
    }),
  ]);
  // Update Volleyball's sport check bypass? No, f2 is Football; test concurrent atomic index directly on TrialSquad.findOneAndUpdate
  // plus API concurrent test by having a second Football-eligible squad or verifying unique index rejects concurrent same-date assignment:
  const [cRace1, cRace2] = await Promise.allSettled([
    TrialSquad.findOneAndUpdate(
      { _id: raceA._id, status: "Draft" },
      {
        $set: {
          selectedPlayers: [
            { playerId: f2._id, name: f2.name, sport: "Football", rank: 1, averageScore: 3, ready: true },
          ],
          playerIds: [f2._id],
        },
      },
      { new: true },
    ),
    TrialSquad.findOneAndUpdate(
      { _id: raceB._id, status: "Draft" },
      {
        $set: {
          selectedPlayers: [
            { playerId: f2._id, name: f2.name, sport: "Football", rank: 1, averageScore: 3, ready: true },
          ],
          playerIds: [f2._id],
        },
      },
      { new: true },
    ),
  ]);
  const fulfilledCount = [cRace1, cRace2].filter((r) => r.status === "fulfilled").length;
  const rejectedCount = [cRace1, cRace2].filter((r) => r.status === "rejected").length;
  assert.equal(fulfilledCount, 1);
  assert.equal(rejectedCount, 1);
  assert.equal(
    [cRace1, cRace2].find((r) => r.status === "rejected").reason.code,
    11000,
  );
  // Clean up test synthetic squads on 2026-12-14..16
  await TrialSquad.deleteMany({ trialDate: { $in: ["2026-12-14", "2026-12-15", "2026-12-16"] } });
  assert.ok(sq14A._id);

  // 8. Test 4: Lock Squad + Idempotency + Post-Lock Protection
  const lock1 = await apiReq(`/api/squads/${cricketSquad._id}/lock`, {
    method: "PATCH",
    token: coachToken,
  });
  assert.equal(lock1.status, 200);
  assert.equal(lock1.data.status, "Locked");
  assert.ok(lock1.data.lockedAt);

  // Repeated lock request is idempotent
  const lock2 = await apiReq(`/api/squads/${cricketSquad._id}/lock`, {
    method: "PATCH",
    token: coachToken,
  });
  assert.equal(lock2.status, 200);
  assert.equal(lock2.data.status, "Locked");
  assert.equal(lock2.data.lockedAt, lock1.data.lockedAt);

  // Add, remove, replace after locking -> Rejected (409)
  const lockedModify = await apiReq(`/api/squads/${cricketSquad._id}/players`, {
    method: "PUT",
    token: coachToken,
    body: { selectedPlayers: [c1._id, c2._id, c3._id, c4._id] },
  });
  assert.equal(lockedModify.status, 409);

  // 9. Role-Based Access Control & Player Privacy
  // Scout sees squads with ONLY Ready players, cannot mutate/lock
  const scoutList = await apiReq("/api/squads", { token: scoutToken });
  assert.equal(scoutList.status, 200);
  assert.ok(scoutList.data.squads.length >= 3);
  for (const sq of scoutList.data.squads) {
    for (const sp of sq.selectedPlayers) {
      assert.equal(sp.ready, true);
      assert.notEqual(sp.playerId, String(cLowAtt._id));
      assert.notEqual(sp.playerId, String(cOneMatch._id));
    }
  }

  const scoutById = await apiReq(`/api/squads/${cricketSquad._id}`, {
    token: scoutToken,
  });
  assert.equal(scoutById.status, 200);
  assert.equal(scoutById.data.selectedPlayers.length, 5);
  assert.equal(scoutById.data.createdBy, undefined);

  const invalidId = await apiReq("/api/squads/not-an-objectid", {
    token: coachToken,
  });
  assert.equal(invalidId.status, 400);

  const missingId = await apiReq("/api/squads/507f1f77bcf86cd799439011", {
    token: coachToken,
  });
  assert.equal(missingId.status, 404);

  const scoutCreate = await apiReq("/api/squads", {
    method: "POST",
    token: scoutToken,
    body: { sport: "Tennis", trialDate: "2026-12-20" },
  });
  assert.equal(scoutCreate.status, 403);

  const scoutLock = await apiReq(`/api/squads/${fbSquad._id}/lock`, {
    method: "PATCH",
    token: scoutToken,
  });
  assert.equal(scoutLock.status, 403);

  // Player cannot view full squad list or squad by ID
  const playerList = await apiReq("/api/squads", { token: c1Token });
  assert.equal(playerList.status, 403);

  const playerById = await apiReq(`/api/squads/${cricketSquad._id}`, {
    token: c1Token,
  });
  assert.equal(playerById.status, 403);

  // Player c1 gets ONLY own Selected (In) result (even if trying to pass ?playerId=c6._id)
  const c1Result = await apiReq(`/api/squads/my-result?playerId=${c6._id}`, {
    token: c1Token,
  });
  assert.equal(c1Result.status, 200);
  assert.equal(c1Result.data.results.length, 1);
  assert.equal(c1Result.data.results[0].sport, "Cricket");
  assert.equal(c1Result.data.results[0].selected, true);
  assert.equal(c1Result.data.results[0].result, "Selected (In)");
  assert.equal(c1Result.data.results[0].averageScore, 90);
  assert.equal(c1Result.data.results[0].selectedPlayers, undefined);

  // Player c6 gets ONLY own Not Selected (Out) result
  const c6Result = await apiReq("/api/squads/my-result", { token: c6Token });
  assert.equal(c6Result.status, 200);
  assert.equal(c6Result.data.results.length, 1);
  assert.equal(c6Result.data.results[0].selected, false);
  assert.equal(c6Result.data.results[0].result, "Not Selected (Out)");
  assert.equal(c6Result.data.results[0].averageScore, null);
  assert.equal(c6Result.data.results[0].selectedPlayers, undefined);
});
