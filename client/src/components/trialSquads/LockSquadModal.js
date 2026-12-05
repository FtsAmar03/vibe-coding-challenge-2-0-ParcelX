import React from "react";
import { formatTrialDate } from "../../utils/trialSquadUtils";
import { SquadStatusBadge, StitchIcon } from "./TrialSquadBadges";

export default function LockSquadModal({
  squad,
  busy = false,
  onConfirm,
  onCancel,
}) {
  if (!squad) return null;

  return (
    <div
      className="ts-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lock-squad-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div className="ts-modal-card">
        <header className="ts-modal-header">
          <div className="ts-modal-title-row">
            <span className="ts-modal-icon">
              <StitchIcon name="lock" size={20} />
            </span>
            <h2 id="lock-squad-modal-title" className="ts-modal-title">
              Lock Trial Squad?
            </h2>
          </div>
          <button
            type="button"
            className="ts-modal-close"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close confirmation dialog"
          >
            ✕
          </button>
        </header>

        <div className="ts-modal-body">
          <p className="ts-modal-desc">
            You are about to permanently lock the{" "}
            <strong>{squad.sport}</strong> trial squad for{" "}
            <strong>{squad.dateLabel || formatTrialDate(squad.trialDate)}</strong>.
          </p>

          <div className="ts-modal-summary">
            <div className="ts-modal-summary-row">
              <span>Selected Players</span>
              <span className="ts-mono">{squad.selectedCount} / 5</span>
            </div>
            <div className="ts-modal-summary-row">
              <span>Status</span>
              <SquadStatusBadge selectedCount={squad.selectedCount} verbose />
            </div>
          </div>

          <div className="ts-inline-notice ts-inline-notice-warning">
            <StitchIcon name="warning" size={16} />
            <span>
              Once locked, players cannot be added, removed, or replaced. This
              action is enforced by the backend and cannot be undone.
            </span>
          </div>
        </div>

        <footer className="ts-modal-footer">
          <button
            type="button"
            className="ts-btn ts-btn-outline"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className="ts-btn ts-btn-primary"
            onClick={onConfirm}
            disabled={busy}
          >
            <StitchIcon name="lock" size={15} />
            <span>{busy ? "Locking Squad..." : "Confirm & Lock Squad"}</span>
          </button>
        </footer>
      </div>
    </div>
  );
}
