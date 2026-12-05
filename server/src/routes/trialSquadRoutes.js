import express from "express";
import {
  createSquad,
  getMySquadResult,
  getSquadById,
  getSquads,
  lockSquad,
  updateSquadPlayers,
} from "../controllers/trialSquadController.js";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { roleMiddleware } from "../middleware/roleMiddleware.js";

const router = express.Router();

router.use(authMiddleware);

// Specific path must come before "/:id"
router.get("/my-result", roleMiddleware("player"), getMySquadResult);

router.post("/", roleMiddleware("coach"), createSquad);
router.get("/", roleMiddleware("coach", "scout"), getSquads);
router.get("/:id", roleMiddleware("coach", "scout"), getSquadById);
router.put("/:id/players", roleMiddleware("coach"), updateSquadPlayers);
router.patch("/:id/lock", roleMiddleware("coach"), lockSquad);

export default router;
