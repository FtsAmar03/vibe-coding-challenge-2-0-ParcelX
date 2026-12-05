import mongoose from "mongoose";
import Match from "../models/Match.js";
import Player from "../models/Player.js";
import TrialSquad, { MAX_SQUAD_SIZE } from "../models/TrialSquad.js";
import { getPlayerStats } from "../utils/readiness.js";
import {
  computeSportAverage,
  findRankedEligiblePlayersForSquad,
  normalizeTrialDate,
  rankCandidatesForSport,
  resolveCanonicalSport,
  runWithOptionalTransaction,
} from "../utils/trialSquadService.js";

function formatSquadResponse(squadDoc, role, readyIdSet = null) {
  const raw = squadDoc.toJSON ? squadDoc.toJSON() : { ...squadDoc };
  let selectedPlayers = Array.isArray(raw.selectedPlayers)
    ? raw.selectedPlayers
    : [];

  if (role === "scout") {
    selectedPlayers = selectedPlayers.filter((p) =>
      readyIdSet ? readyIdSet.has(String(p.playerId)) : p.ready !== false,
    );
  }

  const sanitizedPlayers = selectedPlayers.map((p, idx) => ({
    playerId: String(p.playerId),
    name: p.name,
    sport: p.sport,
    rank: p.rank || idx + 1,
    averageScore:
      p.averageScore !== undefined && p.averageScore !== null
        ? Number(p.averageScore)
        : null,
    ready: Boolean(p.ready),
  }));

  const response = {
    _id: String(raw._id),
    id: String(raw._id),
    sport: raw.sport,
    trialDate: raw.trialDate,
    status: raw.status,
    isShort:
      typeof raw.isShort === "boolean"
        ? raw.isShort
        : sanitizedPlayers.length < MAX_SQUAD_SIZE,
    selectedPlayers: sanitizedPlayers,
    lockedAt: raw.lockedAt || null,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };

  if (role === "coach" && raw.createdBy) {
    response.createdBy = String(raw.createdBy);
  }

  return response;
}

async function buildReadyIdSetForSquads(squads) {
  const idSet = new Set();
  for (const sq of squads) {
    for (const sp of sq.selectedPlayers || []) {
      idSet.add(String(sp.playerId));
    }
  }
  if (idSet.size === 0) return new Set();

  const players = await Player.find({
    _id: { $in: Array.from(idSet) },
    status: "active",
  });
  const stats = await getPlayerStats(players);
  return new Set(stats.filter((p) => p.ready).map((p) => String(p._id)));
}

function createHttpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function handleSquadError(res, err) {
  if (err?.status) {
    return res.status(err.status).json({ message: err.message });
  }
  if (err?.code === 11000) {
    const keyPattern = err.keyPattern || {};
    if (keyPattern.playerIds) {
      return res.status(409).json({
        message:
          "One or more players are already assigned to another trial squad on this date.",
      });
    }
    return res.status(409).json({
      message: "A trial squad already exists for this sport and trial date.",
    });
  }
  if (err?.name === "ValidationError") {
    return res.status(400).json({ message: err.message });
  }
  return res.status(500).json({ message: err.message || "Internal server error" });
}

/**
 * POST /api/squads (Coach only)
 */
export const createSquad = async (req, res) => {
  try {
    const sport = resolveCanonicalSport(req.body?.sport);
    if (!sport) {
      return res.status(400).json({
        message: "A valid sport is required to create a trial squad.",
      });
    }

    const trialDate = normalizeTrialDate(
      req.body?.trialDate || req.body?.date,
    );
    if (!trialDate) {
      return res.status(400).json({
        message: "A valid trialDate (YYYY-MM-DD) is required.",
      });
    }

    const created = await runWithOptionalTransaction(async (session) => {
      const existingQuery = TrialSquad.findOne({
        sportKey: sport.toLowerCase(),
        trialDate,
      });
      if (session) existingQuery.session(session);
      const existing = await existingQuery;
      if (existing) {
        throw createHttpError(
          409,
          `A ${sport} trial squad already exists for ${trialDate}.`,
        );
      }

      const { topFive } = await findRankedEligiblePlayersForSquad(
        sport,
        trialDate,
        { session },
      );

      const doc = new TrialSquad({
        sport,
        sportKey: sport.toLowerCase(),
        trialDate,
        selectedPlayers: topFive,
        playerIds: topFive.map((p) => p.playerId),
        status: "Draft",
        isShort: topFive.length < MAX_SQUAD_SIZE,
        createdBy: req.user._id,
        lockedAt: null,
      });

      await doc.save({ session: session || undefined });
      return doc;
    });

    return res.status(201).json(formatSquadResponse(created, "coach"));
  } catch (err) {
    return handleSquadError(res, err);
  }
};

/**
 * GET /api/squads (Coach & Scout only)
 */
export const getSquads = async (req, res) => {
  try {
    const filter = {};
    if (req.query?.sport && req.query.sport !== "All") {
      const sport = resolveCanonicalSport(req.query.sport);
      if (!sport) {
        return res.status(400).json({ message: "Invalid sport filter." });
      }
      filter.sportKey = sport.toLowerCase();
    }

    if (req.query?.trialDate && req.query.trialDate !== "All") {
      const trialDate = normalizeTrialDate(req.query.trialDate);
      if (!trialDate) {
        return res.status(400).json({ message: "Invalid trialDate filter." });
      }
      filter.trialDate = trialDate;
    }

    const squads = await TrialSquad.find(filter)
      .sort({ trialDate: -1, createdAt: -1 })
      .lean();

    const readyIdSet =
      req.user.role === "scout" ? await buildReadyIdSetForSquads(squads) : null;

    const formatted = squads.map((sq) =>
      formatSquadResponse(sq, req.user.role, readyIdSet),
    );

    return res.status(200).json({
      success: true,
      count: formatted.length,
      squads: formatted,
    });
  } catch (err) {
    return handleSquadError(res, err);
  }
};

/**
 * GET /api/squads/my-result (Player only)
 * Strictly returns only the authenticated player's own status and average score.
 */
export const getMySquadResult = async (req, res) => {
  try {
    if (!req.user?.playerId) {
      return res.status(404).json({
        message: "No player profile linked to this account.",
      });
    }

    const player = await Player.findById(req.user.playerId).lean();
    if (!player) {
      return res.status(404).json({ message: "Player profile not found." });
    }

    const filter = {
      sportKey: String(player.sport || "").trim().toLowerCase(),
    };

    if (req.query?.trialDate) {
      const trialDate = normalizeTrialDate(req.query.trialDate);
      if (!trialDate) {
        return res.status(400).json({ message: "Invalid trialDate parameter." });
      }
      filter.trialDate = trialDate;
    }

    const [squads, sportMatches] = await Promise.all([
      TrialSquad.find(filter)
        .select("_id sport trialDate status selectedPlayers")
        .sort({ trialDate: -1, createdAt: -1 })
        .lean(),
      Match.find({
        sport: new RegExp(`^${String(player.sport || "").trim()}$`, "i"),
      }).lean(),
    ]);

    const ownStats = computeSportAverage(player._id, player.sport, sportMatches);
    const myIdStr = String(player._id);

    const results = squads.map((sq) => {
      const isSelected = (sq.selectedPlayers || []).some(
        (sp) => String(sp.playerId) === myIdStr,
      );
      return {
        squadId: String(sq._id),
        sport: sq.sport,
        trialDate: sq.trialDate,
        selected: isSelected,
        result: isSelected ? "Selected (In)" : "Not Selected (Out)",
        averageScore: ownStats.averageScore,
        squadStatus: sq.status,
      };
    });

    return res.status(200).json({
      success: true,
      count: results.length,
      results,
    });
  } catch (err) {
    return handleSquadError(res, err);
  }
};

/**
 * GET /api/squads/:id (Coach & Scout only)
 */
export const getSquadById = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid squad ID." });
    }

    const squad = await TrialSquad.findById(req.params.id).lean();
    if (!squad) {
      return res.status(404).json({ message: "Trial squad not found." });
    }

    const readyIdSet =
      req.user.role === "scout"
        ? await buildReadyIdSetForSquads([squad])
        : null;

    return res
      .status(200)
      .json(formatSquadResponse(squad, req.user.role, readyIdSet));
  } catch (err) {
    return handleSquadError(res, err);
  }
};

/**
 * PUT /api/squads/:id/players (Coach only, Draft squads only)
 */
export const updateSquadPlayers = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid squad ID." });
    }

    const rawSelection = req.body?.selectedPlayers;
    if (!Array.isArray(rawSelection)) {
      return res.status(400).json({
        message: "selectedPlayers must be an array of player IDs.",
      });
    }

    const normalizedIds = rawSelection.map((entry) =>
      entry && typeof entry === "object"
        ? String(entry.playerId || entry.id || entry._id || "")
        : String(entry || ""),
    );

    if (normalizedIds.length > MAX_SQUAD_SIZE) {
      return res.status(400).json({
        message: `A trial squad cannot contain more than ${MAX_SQUAD_SIZE} players.`,
      });
    }

    const uniqueIds = new Set(normalizedIds);
    if (uniqueIds.size !== normalizedIds.length) {
      return res.status(400).json({
        message: "Duplicate players are not allowed in the same trial squad.",
      });
    }

    for (const pid of normalizedIds) {
      if (!mongoose.isValidObjectId(pid)) {
        return res.status(400).json({ message: `Invalid player ID: ${pid}` });
      }
    }

    const updatedSquad = await runWithOptionalTransaction(async (session) => {
      const squadQuery = TrialSquad.findById(req.params.id);
      if (session) squadQuery.session(session);
      const squad = await squadQuery;

      if (!squad) {
        throw createHttpError(404, "Trial squad not found.");
      }

      if (squad.status === "Locked") {
        throw createHttpError(
          409,
          "Trial squad is locked. Membership modifications are rejected.",
        );
      }

      let rankedSelected = [];

      if (normalizedIds.length > 0) {
        const playersQuery = Player.find({ _id: { $in: normalizedIds } });
        if (session) playersQuery.session(session);
        const foundPlayers = await playersQuery;

        const foundMap = new Map(
          foundPlayers.map((p) => [String(p._id), p]),
        );

        for (const pid of normalizedIds) {
          const p = foundMap.get(pid);
          if (!p) {
            throw createHttpError(404, `Player not found: ${pid}`);
          }
          if (p.status !== "active") {
            throw createHttpError(
              400,
              `Player ${p.name} is inactive and cannot be selected.`,
            );
          }
          if (
            String(p.sport || "").trim().toLowerCase() !==
            String(squad.sport || "").trim().toLowerCase()
          ) {
            throw createHttpError(
              400,
              `Player ${p.name} belongs to ${p.sport} and cannot join a ${squad.sport} squad.`,
            );
          }
        }

        // Enforce Phase 1 Ready eligibility via existing readiness utility
        const statsList = await getPlayerStats(foundPlayers);
        for (const st of statsList) {
          if (!st.ready) {
            throw createHttpError(
              400,
              `Player ${st.name} is not Ready (requires >=75% attendance and >=2 matches).`,
            );
          }
        }

        // Enforce One Player Per Date across all sports
        const objectIds = normalizedIds.map(
          (id) => new mongoose.Types.ObjectId(id),
        );
        const conflictQuery = TrialSquad.findOne({
          _id: { $ne: squad._id },
          trialDate: squad.trialDate,
          playerIds: { $in: objectIds },
        }).select("sport trialDate selectedPlayers");
        if (session) conflictQuery.session(session);
        const conflictingSquad = await conflictQuery.lean();

        if (conflictingSquad) {
          const conflictedPlayer = (conflictingSquad.selectedPlayers || []).find(
            (sp) => normalizedIds.includes(String(sp.playerId)),
          );
          const cname = conflictedPlayer?.name || "Selected player";
          throw createHttpError(
            409,
            `${cname} is already assigned to the ${conflictingSquad.sport} squad on ${squad.trialDate}.`,
          );
        }

        const sportRegex = new RegExp(`^${squad.sport}$`, "i");
        const matchQuery = Match.find({ sport: sportRegex });
        if (session) matchQuery.session(session);
        const sportMatches = await matchQuery.lean();

        rankedSelected = rankCandidatesForSport(
          statsList,
          squad.sport,
          sportMatches,
        );
      }

      const updated = await TrialSquad.findOneAndUpdate(
        { _id: squad._id, status: "Draft" },
        {
          $set: {
            selectedPlayers: rankedSelected,
            playerIds: rankedSelected.map((p) => p.playerId),
            isShort: rankedSelected.length < MAX_SQUAD_SIZE,
          },
        },
        {
          returnDocument: "after",
          runValidators: true,
          session: session || undefined,
        },
      );

      if (!updated) {
        throw createHttpError(
          409,
          "Trial squad is locked and cannot be modified.",
        );
      }

      return updated;
    });

    return res.status(200).json(formatSquadResponse(updatedSquad, "coach"));
  } catch (err) {
    return handleSquadError(res, err);
  }
};

/**
 * PATCH /api/squads/:id/lock (Coach only)
 * Permanently locks a squad. Safe and idempotent on repeated calls.
 */
export const lockSquad = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid squad ID." });
    }

    const existing = await TrialSquad.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ message: "Trial squad not found." });
    }

    if (existing.status === "Locked") {
      return res.status(200).json(formatSquadResponse(existing, "coach"));
    }

    const locked = await TrialSquad.findOneAndUpdate(
      { _id: req.params.id, status: "Draft" },
      {
        $set: {
          status: "Locked",
          lockedAt: new Date(),
        },
      },
      { returnDocument: "after" },
    );

    if (!locked) {
      const reloaded = await TrialSquad.findById(req.params.id);
      if (!reloaded) {
        return res.status(404).json({ message: "Trial squad not found." });
      }
      return res.status(200).json(formatSquadResponse(reloaded, "coach"));
    }

    return res.status(200).json(formatSquadResponse(locked, "coach"));
  } catch (err) {
    return handleSquadError(res, err);
  }
};
