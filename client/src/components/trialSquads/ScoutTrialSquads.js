import React, { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../api";
import { SPORTS } from "../../constants";
import {
  adaptSquad,
  describeApiError,
  formatTrialDate,
} from "../../utils/trialSquadUtils";
import {
  AccessRolePill,
  ApiStatusBanner,
  StitchIcon,
} from "./TrialSquadBadges";
import TrialSquadCard from "./TrialSquadCard";

export default function ScoutTrialSquads({ onUnauthorized }) {
  const [squads, setSquads] = useState([]);
  const [sportFilter, setSportFilter] = useState("All");
  const [dateFilter, setDateFilter] = useState("All");
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState(null);

  const loadSquads = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const res = await api.getSquads();
      const rawList = Array.isArray(res) ? res : res.squads || res.data || [];
      const normalized = rawList
        .map(adaptSquad)
        .filter(Boolean)
        .map((sq) => ({
          ...sq,
          // Defensive rule: never expose non-Ready players to Scouts
          selectedPlayers: (sq.selectedPlayers || []).filter(
            (p) => p.isReady !== false,
          ),
        }));
      setSquads(normalized);
    } catch (err) {
      if (err.status === 401 && onUnauthorized) {
        onUnauthorized();
        return;
      }
      setApiError(describeApiError(err, "GET /api/squads"));
    } finally {
      setLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    loadSquads();
  }, [loadSquads]);

  const availableDates = useMemo(() => {
    const set = new Set();
    for (const sq of squads) {
      if (sq.trialDate) set.add(sq.trialDate);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [squads]);

  const filteredSquads = useMemo(() => {
    return squads.filter((sq) => {
      const matchesSport =
        sportFilter === "All" ||
        sq.sport.toLowerCase() === sportFilter.toLowerCase();
      const matchesDate = dateFilter === "All" || sq.trialDate === dateFilter;
      return matchesSport && matchesDate;
    });
  }, [squads, sportFilter, dateFilter]);

  return (
    <main className="ts-workspace">
      {/* Page Header — matches Stitch code.html */}
      <header className="ts-page-header">
        <div>
          <h1 className="ts-page-title">Trial Squads</h1>
          <p className="ts-page-subtitle">
            View finalized and draft trial squads across sports.
          </p>
        </div>

        <div className="ts-header-actions">
          <AccessRolePill label="Read-Only Access" />
          <button
            type="button"
            className="ts-btn ts-btn-outline ts-btn-sm"
            onClick={loadSquads}
            disabled={loading}
          >
            <StitchIcon name="refresh" size={15} />
            <span>Refresh</span>
          </button>
        </div>
      </header>

      {/* API Error Banner */}
      <ApiStatusBanner
        errorInfo={apiError}
        onRetry={loadSquads}
        onDismiss={() => setApiError(null)}
      />

      {/* Filters Card — matches Stitch code.html */}
      <section className="ts-card ts-card-padded" aria-label="Squad filters">
        <div className="ts-filter-grid">
          <div>
            <label htmlFor="scout-sport-filter" className="ts-field-label">
              Sport
            </label>
            <select
              id="scout-sport-filter"
              className="ts-select"
              value={sportFilter}
              onChange={(e) => setSportFilter(e.target.value)}
            >
              <option value="All">All Sports</option>
              {SPORTS.map((sp) => (
                <option key={sp} value={sp}>
                  {sp}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="scout-date-filter" className="ts-field-label">
              Trial Date
            </label>
            <select
              id="scout-date-filter"
              className="ts-select"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
            >
              <option value="All">All Dates</option>
              {availableDates.map((dt) => (
                <option key={dt} value={dt}>
                  {formatTrialDate(dt)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <p className="ts-result-count">
              Showing {filteredSquads.length}{" "}
              {filteredSquads.length === 1 ? "trial squad" : "trial squads"}
            </p>
          </div>
        </div>
      </section>

      {/* Squad Cards Grid */}
      {loading ? (
        <div className="ts-card ts-loading-card">
          <span className="ts-spinner" aria-hidden="true" />
          <span>Loading trial squads...</span>
        </div>
      ) : filteredSquads.length === 0 ? (
        <section className="ts-card ts-empty-state">
          <p className="ts-empty-title">No matching trial squads</p>
          <p className="ts-empty-desc">
            {squads.length === 0
              ? "No trial squads have been created yet."
              : "Adjust the sport or trial date filter to view other squads."}
          </p>
        </section>
      ) : (
        <section
          className="ts-cards-grid"
          aria-label="Trial squad rosters"
        >
          {filteredSquads.map((sq) => (
            <TrialSquadCard
              key={sq.id}
              squad={sq}
              editable={false}
              footerLabel="Read-only"
            />
          ))}
        </section>
      )}
    </main>
  );
}
