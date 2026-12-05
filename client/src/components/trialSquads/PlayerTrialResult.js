import React, { useCallback, useEffect, useState } from "react";
import { api } from "../../api";
import {
  adaptMySquadResults,
  describeApiError,
  formatAvgScore,
} from "../../utils/trialSquadUtils";
import {
  AccessRolePill,
  ApiStatusBanner,
  SelectionResultBadge,
  StitchIcon,
} from "./TrialSquadBadges";

export default function PlayerTrialResult({
  playerName = "",
  playerSport = "",
  embedded = false,
  onUnauthorized,
}) {
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState(null);

  const loadMyResult = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const res = await api.getMySquadResult();
      setResults(adaptMySquadResults(res));
    } catch (err) {
      if (err.status === 401 && onUnauthorized) {
        onUnauthorized();
        return;
      }
      setApiError(describeApiError(err, "GET /api/squads/my-result"));
    } finally {
      setLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    loadMyResult();
  }, [loadMyResult]);

  const content = (
    <>
      <header className="ts-page-header">
        <div>
          {embedded ? (
            <h2 className="ts-section-title">My Trial Result</h2>
          ) : (
            <h1 className="ts-page-title">My Trial Result</h1>
          )}
          <p className="ts-page-subtitle">
            Personal trial squad selection status for{" "}
            {playerName ? <strong>{playerName}</strong> : "your profile"}
            {playerSport ? ` (${playerSport})` : ""}. Only your own result is
            visible.
          </p>
        </div>

        <div className="ts-header-actions">
          <AccessRolePill label="Private Athlete View" />
          <button
            type="button"
            className="ts-btn ts-btn-outline ts-btn-sm"
            onClick={loadMyResult}
            disabled={loading}
          >
            <StitchIcon name="refresh" size={15} />
            <span>Refresh</span>
          </button>
        </div>
      </header>

      <ApiStatusBanner
        errorInfo={apiError}
        onRetry={loadMyResult}
        onDismiss={() => setApiError(null)}
      />

      {loading ? (
        <div className="ts-card ts-loading-card">
          <span className="ts-spinner" aria-hidden="true" />
          <span>Loading your trial squad result...</span>
        </div>
      ) : results.length === 0 ? (
        <section className="ts-card ts-empty-state">
          <p className="ts-empty-title">No Trial Result Available Yet</p>
          <p className="ts-empty-desc">
            {apiError
              ? "Your trial squad result will appear here once the backend endpoint is available and your coach generates a squad."
              : "No trial squad has been created for your sport and date yet."}
          </p>
        </section>
      ) : (
        <section
          className="ts-cards-grid"
          aria-label="My trial squad selection results"
        >
          {results.map((item) => (
            <article key={item.id} className="ts-card ts-player-result-card">
              <div className="ts-player-result-top">
                <div>
                  <h3 className="ts-card-title">{item.sport} Trial</h3>
                  <p className="ts-card-subtitle">
                    Trial Date: {item.dateLabel}
                  </p>
                </div>

                <SelectionResultBadge isSelected={item.isSelected} />
              </div>

              <div className="ts-player-result-metrics">
                <div>
                  <span className="ts-result-metric-label">Trial Sport</span>
                  <span className="ts-result-metric-value">{item.sport}</span>
                </div>

                <div>
                  <span className="ts-result-metric-label">Trial Date</span>
                  <span className="ts-result-metric-value">
                    {item.dateLabel}
                  </span>
                </div>

                <div>
                  <span className="ts-result-metric-label">
                    Own Avg Match Score
                  </span>
                  <span className="ts-result-metric-value ts-mono">
                    {formatAvgScore(item.averageScore)}
                  </span>
                </div>
              </div>

              <div
                className={`ts-inline-notice ${
                  item.isSelected
                    ? "ts-inline-notice-info"
                    : "ts-inline-notice-warning"
                }`}
                style={{ borderRadius: "8px", border: "none" }}
              >
                <StitchIcon
                  name={item.isSelected ? "check_circle" : "cancel"}
                  size={16}
                />
                <span>
                  {item.isSelected
                    ? "You have been selected for this trial squad."
                    : "You were not selected for this trial squad."}
                </span>
              </div>
            </article>
          ))}
        </section>
      )}
    </>
  );

  if (embedded) {
    return (
      <section className="ts-embedded-section" aria-label="My Trial Result">
        {content}
      </section>
    );
  }

  return <main className="ts-workspace">{content}</main>;
}
