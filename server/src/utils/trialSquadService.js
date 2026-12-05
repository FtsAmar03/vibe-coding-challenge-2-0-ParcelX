import Match from "../models/Match.js";
import Player from "../models/Player.js";
import TrialSquad, { MAX_SQUAD_SIZE } from "../models/TrialSquad.js";
import { getPlayerStats } from "./readiness.js";

export const ALLOWED_SPORTS = [
  "Football",
  "Cricket",
  "Hockey",
  "Basketball",
  "Volleyball",
  "Tennis",
  "Badminton",
];

/**
 * Normalize an incoming date string/Date into strict YYYY-MM-DD (UTC-safe).
 * Returns null if invalid or non-existent calendar date (e.g. 2026-02-30).
 */
export function normalizeTrialDate(input) {
  if (!input) return null;
  if (typeof input === "string") {
    const trimmed = input.trim();
    const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T)/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const dt = new Date(Date.UTC(year, month - 1, day));
    if (
      dt.getUTCFullYear() !== year ||
      dt.getUTCMonth() + 1 !== month ||
      dt.getUTCDate() !== day
    ) {
      return null;
    }
    return `${match[1]}-${match[2]}-${match[3]}`;
  }
  if (input instanceof Date && !Number.isNaN(input.getTime())) {
    return input.toISOString().slice(0, 10);
  }
  return null;
}

/**
 * Resolve canonical sport name (case-insensitive) against ALLOWED_SPORTS.
 */
export function resolveCanonicalSport(sportInput) {
  if (typeof sportInput !== "string") return null;
  const trimmed = sportInput.trim().toLowerCase();
  if (!trimmed) return null;
  return ALLOWED_SPORTS.find((s) => s.toLowerCase() === trimmed) || null;
}

/**
 * Compute average match score for a player strictly within the selected sport.
 * Scores from other sports are excluded. Players with no recorded score in that
 * sport receive { averageScore: null, hasRecordedScore: false }.
 */
export function computeSportAverage(playerId, sport, matches) {
  const pid = String(playerId);
  const targetSport = String(sport).trim().toLowerCase();

  let matchCount = 0;
  let totalScore = 0;

  for (const m of matches) {
    if (String(m.sport || "").trim().toLowerCase() !== targetSport) continue;
    const scoreEntry = (m.scores || []).find((s) => String(s.playerId) === pid);
    if (!scoreEntry) continue;
    matchCount += 1;
    totalScore += Number(scoreEntry.score) || 0;
  }

  if (matchCount === 0) {
    return {
      matchesInSport: 0,
      totalScoreInSport: 0,
      averageScore: null,
      hasRecordedScore: false,
    };
  }

  return {
    matchesInSport: matchCount,
    totalScoreInSport: totalScore,
    averageScore: Math.round((totalScore / matchCount) * 100) / 100,
    hasRecordedScore: true,
  };
}

/**
 * Rank eligible players by sport-specific average match score descending.
 * Unscored players in that sport rank last; ties break alphabetically by name.
 */
export function rankCandidatesForSport(candidates, sport, matches) {
  return candidates
    .map((p) => {
      const avg = computeSportAverage(p._id || p.id, sport, matches);
      return {
        playerId: p._id || p.id,
        name: p.name,
        sport: p.sport,
        ready: Boolean(p.ready),
        averageScore: avg.averageScore,
        hasRecordedScore: avg.hasRecordedScore,
      };
    })
    .sort((a, b) => {
      if (a.hasRecordedScore !== b.hasRecordedScore) {
        return a.hasRecordedScore ? -1 : 1;
      }
      if (a.hasRecordedScore && b.hasRecordedScore && b.averageScore !== a.averageScore) {
        return b.averageScore - a.averageScore;
      }
      return String(a.name || "").localeCompare(String(b.name || ""));
    })
    .map((entry, idx) => ({
      playerId: entry.playerId,
      name: entry.name,
      sport: entry.sport,
      rank: idx + 1,
      averageScore: entry.averageScore,
      ready: entry.ready,
    }));
}

/**
 * Build ranked Ready candidates for a sport & date, excluding players already
 * assigned to another squad on the same normalized trialDate.
 */
export async function findRankedEligiblePlayersForSquad(
  sport,
  trialDate,
  { excludeSquadId = null, session = null } = {},
) {
  const sportRegex = new RegExp(`^${sport}$`, "i");
  const playerQuery = Player.find({ status: "active", sport: sportRegex });
  if (session) playerQuery.session(session);
  const sportPlayers = await playerQuery;

  // Always use the existing Phase 1 readiness utility
  const statsList = await getPlayerStats(sportPlayers);
  const readyPlayers = statsList.filter((p) => p.ready === true);

  const sameDateQuery = { trialDate };
  if (excludeSquadId) {
    sameDateQuery._id = { $ne: excludeSquadId };
  }
  const squadQuery = TrialSquad.find(sameDateQuery).select("playerIds selectedPlayers");
  if (session) squadQuery.session(session);
  const sameDateSquads = await squadQuery.lean();

  const assignedElsewhereIds = new Set();
  for (const sq of sameDateSquads) {
    for (const pid of sq.playerIds || []) {
      assignedElsewhereIds.add(String(pid));
    }
    for (const sp of sq.selectedPlayers || []) {
      assignedElsewhereIds.add(String(sp.playerId));
    }
  }

  const eligible = readyPlayers.filter(
    (p) => !assignedElsewhereIds.has(String(p._id)),
  );

  const matchQuery = Match.find({ sport: sportRegex });
  if (session) matchQuery.session(session);
  const matches = await matchQuery.lean();

  const ranked = rankCandidatesForSport(eligible, sport, matches);
  return {
    ranked,
    topFive: ranked.slice(0, MAX_SQUAD_SIZE).map((item, idx) => ({
      ...item,
      rank: idx + 1,
    })),
  };
}

/**
 * Run an operation inside a MongoDB transaction if the connected topology supports
 * transactions (replica set / mongos). Falls back cleanly on standalone mongod,
 * where atomic findOneAndUpdate + unique MongoDB indexes still guarantee integrity.
 */
export async function runWithOptionalTransaction(fn) {
  let session = null;
  try {
    session = await TrialSquad.startSession();
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } catch (err) {
    const msg = String(err?.message || "");
    const isUnsupportedTx =
      err?.code === 20 ||
      /Transaction numbers are only allowed on a replica set|does not support transactions/i.test(
        msg,
      );
    if (!isUnsupportedTx) {
      throw err;
    }
    return fn(null);
  } finally {
    if (session) {
      await session.endSession().catch(() => {});
    }
  }
}
