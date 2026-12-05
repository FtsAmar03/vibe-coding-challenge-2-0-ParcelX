import React from "react";
import {
  MAX_SQUAD_SIZE,
  formatAvgScore,
  formatTrialDate,
} from "../../utils/trialSquadUtils";
import {
  SquadLockBadge,
  SquadStatusBadge,
  StitchIcon,
} from "./TrialSquadBadges";

export default function TrialSquadCard({
  squad,
  editable = false,
  busy = false,
  onRemovePlayer,
  onOpenLockModal,
  footerLabel,
}) {
  if (!squad) return null;

  const players = (squad.selectedPlayers || []).slice(0, MAX_SQUAD_SIZE);
  const openSlots = Math.max(0, MAX_SQUAD_SIZE - players.length);
  const canEdit = Boolean(editable) && !squad.isLocked;

  return (
    <article
      className="ts-card ts-squad-card"
      data-component-id="card-elevated"
      data-component-type="card"
      data-component-variant="elevated"
    >
      <div>
        <header className="ts-card-header">
          <div>
            <h2 className="ts-card-title">{squad.sport} Trial Squad</h2>
            <p className="ts-card-subtitle">
              Trial Date: {squad.dateLabel || formatTrialDate(squad.trialDate)}
            </p>
          </div>
          <div className="ts-badge-group">
            <SquadStatusBadge selectedCount={players.length} />
            <SquadLockBadge isLocked={squad.isLocked} />
          </div>
        </header>

        {players.length === 0 && (
          <div className="ts-inline-notice ts-inline-notice-error">
            <StitchIcon name="warning" size={16} />
            <span>No Ready Players Available – 0/5</span>
          </div>
        )}

        {players.length > 0 && players.length < MAX_SQUAD_SIZE && (
          <div className="ts-inline-notice ts-inline-notice-warning">
            <StitchIcon name="warning" size={16} />
            <span>Squad Short – {players.length}/5 Players Selected</span>
          </div>
        )}

        <div
          className="ts-table-wrap"
          data-component-id="table-standard"
          data-component-type="table"
          data-component-variant="standard"
        >
          <table className="ts-table">
            <thead>
              <tr>
                <th scope="col">Rank</th>
                <th scope="col">Selected Player</th>
                <th scope="col" className="ts-text-right">
                  Avg Match Score
                </th>
                {editable && (
                  <th scope="col" className="ts-text-right">
                    Action
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {players.map((p, index) => (
                <tr key={p.id || `${p.name}-${index}`}>
                  <td className="ts-mono ts-muted">#{p.rank || index + 1}</td>
                  <td className="ts-player-name-cell">{p.name}</td>
                  <td className="ts-mono ts-text-right">
                    {formatAvgScore(p.averageScore)}
                  </td>
                  {editable && (
                    <td className="ts-text-right">
                      {canEdit ? (
                        <button
                          type="button"
                          className="ts-btn ts-btn-danger-ghost ts-btn-sm"
                          disabled={busy}
                          onClick={() => onRemovePlayer && onRemovePlayer(p.id)}
                          aria-label={`Remove ${p.name} from squad`}
                        >
                          <StitchIcon name="remove" size={14} />
                          <span>Remove</span>
                        </button>
                      ) : (
                        <span className="ts-locked-action-text">Locked</span>
                      )}
                    </td>
                  )}
                </tr>
              ))}

              {Array.from({ length: openSlots }, (_, i) => {
                const rank = players.length + i + 1;
                return (
                  <tr key={`open-${rank}`} className="ts-open-slot-row">
                    <td className="ts-mono ts-muted">#{rank}</td>
                    <td className="ts-open-slot-text">Open slot</td>
                    <td className="ts-mono ts-muted ts-text-right">—</td>
                    {editable && <td className="ts-text-right ts-muted">—</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <footer className="ts-card-footer">
        <span className="ts-footer-meta">Max capacity: 5 players</span>
        {editable && !squad.isLocked && onOpenLockModal ? (
          <button
            type="button"
            className="ts-btn ts-btn-primary ts-btn-sm"
            disabled={busy}
            onClick={onOpenLockModal}
          >
            <StitchIcon name="lock" size={14} />
            <span>Lock Squad</span>
          </button>
        ) : (
          <span className="ts-footer-meta">
            {footerLabel || (squad.isLocked ? "Locked · Read-only" : "Read-only")}
          </span>
        )}
      </footer>
    </article>
  );
}
