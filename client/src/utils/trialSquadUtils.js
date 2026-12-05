// Pure helper utilities for Phase 2 Trial Squad Selection System

export const MAX_SQUAD_SIZE = 5;

/**
 * Normalize a date value into YYYY-MM-DD without local timezone shift.
 */
export function normalizeDateStr(value) {
  if (!value) return "";
  if (typeof value === "string") {
    const match = value.match(/^\d{4}-\d{2}-\d{2}/);
    if (match) return match[0];
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString().slice(0, 10);
}

/**
 * Format YYYY-MM-DD as "12 Dec 2026" matching the Google Stitch design.
 */
export function formatTrialDate(dateStr) {
  const norm = normalizeDateStr(dateStr);
  if (!norm) return "—";
  const [year, month, day] = norm.split("-").map(Number);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Compute sport-specific match statistics for a player from Phase 1 match records.
 * Scores from other sports are strictly excluded per PRD Section 4.3.
 */
export function computeSportMatchStats(playerId, sport, matches = []) {
  const pid = String(playerId || "");
  const targetSport = String(sport || "").trim().toLowerCase();

  if (!pid || !targetSport) {
    return {
      matchesInSport: 0,
      totalScoreInSport: 0,
      averageScore: null,
      hasRecordedScore: false,
    };
  }

  let matchesInSport = 0;
  let totalScoreInSport = 0;

  for (const m of matches) {
    if (String(m.sport || "").trim().toLowerCase() !== targetSport) continue;
    const entry = (m.scores || []).find(
      (s) => String(s.playerId) === pid && s.status !== "Refused",
    );
    if (!entry) continue;
    matchesInSport += 1;
    totalScoreInSport += Number(entry.score) || 0;
  }

  if (matchesInSport === 0) {
    return {
      matchesInSport: 0,
      totalScoreInSport: 0,
      averageScore: null,
      hasRecordedScore: false,
    };
  }

  return {
    matchesInSport,
    totalScoreInSport,
    averageScore: Math.round((totalScoreInSport / matchesInSport) * 100) / 100,
    hasRecordedScore: true,
  };
}

/**
 * Rank eligible Ready players for a selected sport by sport-specific average match score.
 * Players with no recorded score in that sport rank last; ties break alphabetically by name.
 */
export function rankEligiblePlayers(
  players = [],
  sport = "",
  matches = [],
  assignedElsewhereIds = new Set(),
) {
  const targetSport = String(sport || "").trim().toLowerCase();

  return players
    .filter((p) => String(p.sport || "").trim().toLowerCase() === targetSport)
    .map((p) => {
      const stats = computeSportMatchStats(p.id, sport, matches);
      const isAssignedElsewhere = assignedElsewhereIds.has(String(p.id));
      const isEligible = Boolean(p.isReady) && !isAssignedElsewhere;

      return {
        ...p,
        sportMatches: stats.matchesInSport,
        sportAverageScore: stats.averageScore,
        hasRecordedScore: stats.hasRecordedScore,
        isAssignedElsewhere,
        isEligible,
      };
    })
    .sort((a, b) => {
      if (a.isEligible !== b.isEligible) return a.isEligible ? -1 : 1;
      if (a.hasRecordedScore !== b.hasRecordedScore) {
        return a.hasRecordedScore ? -1 : 1;
      }
      if (a.hasRecordedScore && b.hasRecordedScore) {
        if (b.sportAverageScore !== a.sportAverageScore) {
          return b.sportAverageScore - a.sportAverageScore;
        }
      }
      return String(a.name || "").localeCompare(String(b.name || ""));
    });
}

/**
 * Derive squad completion status labels matching PRD Section 4.4 and Stitch design.
 */
export function getSquadCompletionInfo(selectedCount) {
  const count = Number(selectedCount) || 0;
  if (count >= MAX_SQUAD_SIZE) {
    return {
      status: "Complete",
      shortLabel: `Complete · ${count}/${MAX_SQUAD_SIZE}`,
      bannerLabel: `Complete – ${count}/${MAX_SQUAD_SIZE}`,
      tone: "complete",
    };
  }
  if (count === 0) {
    return {
      status: "Empty",
      shortLabel: `No Ready Players Available – 0/${MAX_SQUAD_SIZE}`,
      bannerLabel: `No Ready Players Available – 0/${MAX_SQUAD_SIZE}`,
      tone: "empty",
    };
  }
  return {
    status: "Short",
    shortLabel: `Short · ${count}/${MAX_SQUAD_SIZE}`,
    bannerLabel: `Squad Short – ${count}/${MAX_SQUAD_SIZE} Players Selected`,
    tone: "short",
  };
}

/**
 * Normalize backend TrialSquad payloads into a consistent UI structure.
 */
export function adaptSquad(raw) {
  if (!raw) return null;
  const sport =
    raw.sport ||
    (raw.sportId && typeof raw.sportId === "object" ? raw.sportId.name : raw.sportId) ||
    "";
  const trialDate = normalizeDateStr(raw.trialDate || raw.date);
  const rawPlayers = Array.isArray(raw.selectedPlayers) ? raw.selectedPlayers : [];

  const selectedPlayers = rawPlayers.map((item, idx) => {
    const playerObj =
      item && typeof item === "object" && item.player && typeof item.player === "object"
        ? item.player
        : item && typeof item === "object"
          ? item
          : { _id: item };

    const id = String(
      playerObj._id || playerObj.id || item.playerId || (typeof item === "string" ? item : ""),
    );
    const name = playerObj.name || item.playerName || item.name || "Unknown Player";
    const avg =
      item.averageScore ??
      item.avgScore ??
      playerObj.averageScore ??
      playerObj.avgScore ??
      null;
    const isReady =
      playerObj.ready !== undefined
        ? Boolean(playerObj.ready)
        : playerObj.isReady !== undefined
          ? Boolean(playerObj.isReady)
          : item.ready !== undefined
            ? Boolean(item.ready)
            : true;

    return {
      id,
      name,
      sport: playerObj.sport || item.sport || sport,
      rank: item.rank || idx + 1,
      averageScore: avg !== null && avg !== undefined ? Number(avg) : null,
      isReady,
    };
  });

  const lockStatusRaw = String(raw.status || "Draft").toLowerCase();
  const lockStatus = lockStatusRaw === "locked" ? "Locked" : "Draft";
  const selectedCount = selectedPlayers.length;
  const completion = getSquadCompletionInfo(selectedCount);

  return {
    id: String(raw._id || raw.id || `${sport}-${trialDate}`),
    sport,
    trialDate,
    dateLabel: formatTrialDate(trialDate),
    status: lockStatus,
    isLocked: lockStatus === "Locked",
    isShort: raw.isShort !== undefined ? Boolean(raw.isShort) : selectedCount < MAX_SQUAD_SIZE,
    selectedCount,
    selectedPlayers,
    completion,
    lockedAt: raw.lockedAt || null,
    createdAt: raw.createdAt || null,
  };
}

/**
 * Normalize GET /api/squads/my-result response (single object, { result }, or { results: [] }).
 */
export function adaptMySquadResults(payload) {
  if (!payload) return [];
  const rawList = Array.isArray(payload)
    ? payload
    : Array.isArray(payload.results)
      ? payload.results
      : Array.isArray(payload.squads)
        ? payload.squads
        : payload.result
          ? [payload.result]
          : payload.sport || payload.trialDate || payload.selected !== undefined || payload.status
            ? [payload]
            : [];

  return rawList.map((item, idx) => {
    const sport =
      item.sport ||
      (item.sportId && typeof item.sportId === "object" ? item.sportId.name : item.sportId) ||
      "—";
    const trialDate = normalizeDateStr(item.trialDate || item.date);
    const rawResult = String(item.result || item.selectionStatus || item.status || "").toLowerCase();
    const isSelected =
      typeof item.selected === "boolean"
        ? item.selected
        : typeof item.isSelected === "boolean"
          ? item.isSelected
          : rawResult === "in" || rawResult === "selected" || rawResult === "selected (in)";

    const averageScore =
      item.averageScore ?? item.avgScore ?? item.ownAverageScore ?? null;

    return {
      id: String(item.squadId || item._id || item.id || `${sport}-${trialDate}-${idx}`),
      sport,
      trialDate,
      dateLabel: formatTrialDate(trialDate),
      isSelected,
      resultLabel: isSelected ? "Selected (In)" : "Not Selected (Out)",
      averageScore:
        averageScore !== null && averageScore !== undefined
          ? Number(averageScore)
          : null,
      squadStatus: item.squadStatus || (item.isLocked ? "Locked" : undefined),
    };
  });
}

/**
 * Format an average match score cleanly for tabular display.
 */
export function formatAvgScore(score) {
  if (score === null || score === undefined || Number.isNaN(Number(score))) {
    return "—";
  }
  return Number(score).toFixed(1);
}

/**
 * Produce a clean user-facing API error descriptor (distinguishing 404 missing endpoint,
 * 403 unauthorized, network failures, and validation conflicts).
 */
export function describeApiError(err, endpointLabel = "/api/squads") {
  if (!err) return { kind: "unknown", message: "An unexpected error occurred." };
  if (err.status === 404) {
    return {
      kind: "missing-endpoint",
      status: 404,
      message: `Backend endpoint ${endpointLabel} is not available yet (HTTP 404).`,
    };
  }
  if (err.status === 403) {
    return {
      kind: "unauthorized",
      status: 403,
      message: err.message || "You do not have permission to perform this action.",
    };
  }
  if (err.status === 409 || err.status === 400) {
    return {
      kind: "validation",
      status: err.status,
      message: err.message || "Request rejected by backend validation.",
    };
  }
  if (!err.status && /fetch|network/i.test(err.message || "")) {
    return {
      kind: "network",
      message: "Network error: unable to reach the backend server. Please try again.",
    };
  }
  return {
    kind: "error",
    status: err.status,
    message: err.message || "Failed to communicate with the backend.",
  };
}
