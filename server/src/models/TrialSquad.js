import mongoose from "mongoose";

export const MAX_SQUAD_SIZE = 5;

const selectedPlayerSchema = new mongoose.Schema(
  {
    playerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Player",
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    sport: {
      type: String,
      required: true,
      trim: true,
    },
    rank: {
      type: Number,
      required: true,
      min: 1,
      max: MAX_SQUAD_SIZE,
    },
    averageScore: {
      type: Number,
      default: null,
    },
    ready: {
      type: Boolean,
      default: true,
    },
  },
  { _id: false },
);

const trialSquadSchema = new mongoose.Schema(
  {
    sport: {
      type: String,
      required: true,
      trim: true,
    },
    sportKey: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    trialDate: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, "trialDate must be in YYYY-MM-DD format"],
    },
    selectedPlayers: {
      type: [selectedPlayerSchema],
      default: [],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length <= MAX_SQUAD_SIZE,
        message: `A trial squad can contain at most ${MAX_SQUAD_SIZE} players.`,
      },
    },
    // Indexed flat array of selected player ObjectIds for atomic one-player-per-date uniqueness
    playerIds: {
      type: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Player",
        },
      ],
      default: [],
    },
    status: {
      type: String,
      enum: ["Draft", "Locked"],
      default: "Draft",
    },
    isShort: {
      type: Boolean,
      default: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    lockedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

// Only one squad per sport on a normalized trial date
trialSquadSchema.index({ sportKey: 1, trialDate: 1 }, { unique: true });

// Atomic enforcement: a player cannot appear in more than one squad on the same date across all sports
// Partial filter ensures empty squads (playerIds: []) on the same date do not collide.
trialSquadSchema.index(
  { trialDate: 1, playerIds: 1 },
  {
    unique: true,
    partialFilterExpression: { playerIds: { $type: "objectId" } },
  },
);

trialSquadSchema.pre("validate", function () {
  if (this.sport) {
    this.sport = this.sport.trim();
    this.sportKey = this.sport.toLowerCase();
  }
  const players = Array.isArray(this.selectedPlayers) ? this.selectedPlayers : [];
  this.playerIds = players.map((p) => p.playerId);
  this.isShort = players.length < MAX_SQUAD_SIZE;
});

trialSquadSchema.virtual("id").get(function () {
  return this._id.toHexString();
});
trialSquadSchema.set("toJSON", { virtuals: true });

export default mongoose.model("TrialSquad", trialSquadSchema);
