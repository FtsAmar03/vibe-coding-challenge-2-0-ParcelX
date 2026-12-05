import express from "express";
import mongoose from "mongoose";
import Match from "../models/Match.js";
import Session from "../models/Session.js";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { roleMiddleware } from "../middleware/roleMiddleware.js";
import { normalizeTrialDate } from "../utils/trialSquadService.js";

const router = express.Router();
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Player: only the matches they played, showing only their own score line
router.get(
  "/mine",
  authMiddleware,
  roleMiddleware("player"),
  async (req, res) => {
    try {
      if (!req.user.playerId) return res.json([]);

      const matches = await Match.find({
        "scores.playerId": req.user.playerId,
      }).sort({ createdAt: -1 });

      const mine = matches.map((m) => {
        const obj = m.toJSON();
        obj.scores = obj.scores.filter(
          (s) => String(s.playerId) === String(req.user.playerId),
        );
        return obj;
      });

      res.json(mine);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  },
);

// Everything below is coach only
router.use(authMiddleware, roleMiddleware("coach"));

// GET all matches
router.get("/", async (req, res) => {
  try {
    const matches = await Match.find().sort({ createdAt: -1 });
    res.json(matches);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST record match with strict closed-session Present validation
router.post("/", async (req, res) => {
  try {
    const { date, sport, opponent, venue, result, scores } = req.body;
    const normalizedDate = normalizeTrialDate(date);
    const cleanSport = typeof sport === "string" ? sport.trim() : "";
    const cleanOpponent = typeof opponent === "string" ? opponent.trim() : "";

    if (
      !normalizedDate ||
      !cleanSport ||
      !cleanOpponent ||
      !Array.isArray(scores) ||
      scores.length === 0
    ) {
      const msg =
        "Valid date (YYYY-MM-DD), sport, opponent, and at least one scored player are required.";
      return res.status(400).json({ error: msg, message: msg });
    }

    // Require an attendance session for the match date & sport, and require it to be closed
    const sessions = await Session.find({
      date: normalizedDate,
      sport: new RegExp(`^${escapeRegex(cleanSport)}$`, "i"),
    });

    if (sessions.length === 0) {
      const msg = `Cannot record match: no attendance session exists for ${cleanSport} on ${normalizedDate}.`;
      return res.status(400).json({ error: msg, message: msg });
    }

    const closedSession = sessions.find((s) => s.status === "closed");
    if (!closedSession) {
      const msg = `Cannot record match: attendance session for ${cleanSport} on ${normalizedDate} is still open. Close the session first.`;
      return res.status(400).json({ error: msg, message: msg });
    }

    // Validate every player before saving the match
    const seenPlayerIds = new Set();
    for (const sc of scores) {
      if (!sc || !sc.playerId || !mongoose.isValidObjectId(sc.playerId)) {
        const msg = "Every match score entry must reference a valid playerId.";
        return res.status(400).json({ error: msg, message: msg });
      }

      const pid = String(sc.playerId);
      if (seenPlayerIds.has(pid)) {
        const msg = `Duplicate player entry in match sheet: ${sc.playerName || pid}.`;
        return res
          .status(400)
          .json({ error: msg, message: msg, refusedPlayerId: pid });
      }
      seenPlayerIds.add(pid);

      const mark = closedSession.attendance?.get
        ? closedSession.attendance.get(pid)
        : closedSession.attendance?.[pid];

      if (mark === "Absent") {
        const msg = `Player ${sc.playerName || pid} is REFUSED. A player marked Absent on ${normalizedDate} cannot participate in a match.`;
        return res
          .status(400)
          .json({ error: msg, message: msg, refusedPlayerId: pid });
      }

      if (mark === undefined || mark === null || mark === "") {
        const msg = `Player ${sc.playerName || pid} is REFUSED. No attendance record found in the closed session on ${normalizedDate}.`;
        return res
          .status(400)
          .json({ error: msg, message: msg, refusedPlayerId: pid });
      }

      if (mark !== "Present") {
        const msg = `Player ${sc.playerName || pid} is REFUSED. Invalid attendance status '${mark}' on ${normalizedDate}.`;
        return res
          .status(400)
          .json({ error: msg, message: msg, refusedPlayerId: pid });
      }
    }

    const match = new Match({
      date: normalizedDate,
      sport: cleanSport,
      opponent: cleanOpponent,
      venue: venue || "",
      result: result || "",
      scores,
    });

    const saved = await match.save();
    res.status(201).json(saved);
  } catch (error) {
    res.status(500).json({ error: error.message, message: error.message });
  }
});

export default router;
