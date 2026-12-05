import React, { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../api";
import { SPORTS } from "../../constants";
import {
  MAX_SQUAD_SIZE,
  adaptSquad,
  describeApiError,
  formatAvgScore,
  formatTrialDate,
  getSquadCompletionInfo,
  normalizeDateStr,
  rankEligiblePlayers,
} from "../../utils/trialSquadUtils";
import LockSquadModal from "./LockSquadModal";
import {
  ApiStatusBanner,
  ReadinessBadge,
  SquadLockBadge,
  SquadStatusBadge,
  StitchIcon,
} from "./TrialSquadBadges";
import TrialSquadCard from "./TrialSquadCard";

export default function CoachTrialSquads({
  players = [],
  matches = [],
  onUnauthorized,
}) {
  const todayStr = useMemo(() => new Date().toLocaleDateString("en-CA"), []);

  const [selectedSport, setSelectedSport] = useState(SPORTS[0] || "Cricket");
  const [trialDate, setTrialDate] = useState(todayStr);
  const [squads, setSquads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [mutating, setMutating] = useState(false);
  const [apiError, setApiError] = useState(null);
  const [successMessage, setSuccessMessage] = useState("");
  const [showIneligible, setShowIneligible] = useState(false);
  const [showLockModal, setShowLockModal] = useState(false);

  const loadSquads = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const res = await api.getSquads();
      const rawList = Array.isArray(res) ? res : res.squads || res.data || [];
      setSquads(rawList.map(adaptSquad).filter(Boolean));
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

  const normalizedDate = normalizeDateStr(trialDate);

  // Active squad matching selected sport + trial date
  const activeSquad = useMemo(() => {
    return (
      squads.find(
        (sq) =>
          sq.sport.toLowerCase() === selectedSport.toLowerCase() &&
          sq.trialDate === normalizedDate,
      ) || null
    );
  }, [squads, selectedSport, normalizedDate]);

  // IDs of players already assigned to OTHER squads on the same trial date (One Player Per Date rule)
  const assignedElsewhereIds = useMemo(() => {
    const ids = new Set();
    for (const sq of squads) {
      if (sq.trialDate !== normalizedDate) continue;
      if (activeSquad && sq.id === activeSquad.id) continue;
      if (sq.sport.toLowerCase() === selectedSport.toLowerCase()) continue;
      for (const p of sq.selectedPlayers) {
        ids.add(String(p.id));
      }
    }
    return ids;
  }, [squads, normalizedDate, activeSquad, selectedSport]);

  // Ranked sport players using Phase 1 Ready status + sport-only match averages
  const rankedSportPlayers = useMemo(
    () =>
      rankEligiblePlayers(players, selectedSport, matches, assignedElsewhereIds),
    [players, selectedSport, matches, assignedElsewhereIds],
  );

  const eligibleReadyPlayers = useMemo(
    () => rankedSportPlayers.filter((p) => p.isReady),
    [rankedSportPlayers],
  );

  const displayedPlayers = useMemo(
    () => (showIneligible ? rankedSportPlayers : eligibleReadyPlayers),
    [showIneligible, rankedSportPlayers, eligibleReadyPlayers],
  );

  const selectedPlayerIds = useMemo(() => {
    return new Set((activeSquad?.selectedPlayers || []).map((p) => String(p.id)));
  }, [activeSquad]);

  const selectedCount = activeSquad ? activeSquad.selectedCount : 0;
  const availableSlots = Math.max(0, MAX_SQUAD_SIZE - selectedCount);
  const completionInfo = getSquadCompletionInfo(selectedCount);

  function upsertSquadInState(updatedRaw) {
    const adapted = adaptSquad(updatedRaw?.squad || updatedRaw?.data || updatedRaw);
    if (!adapted) return null;
    setSquads((prev) => {
      const idx = prev.findIndex((s) => s.id === adapted.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = adapted;
        return next;
      }
      return [adapted, ...prev];
    });
    return adapted;
  }

  async function handleGenerateSquad() {
    if (!selectedSport || !normalizedDate) return;
    setMutating(true);
    setApiError(null);
    setSuccessMessage("");
    try {
      const res = await api.createSquad({
        sport: selectedSport,
        trialDate: normalizedDate,
      });
      const created = upsertSquadInState(res);
      setSuccessMessage(
        created
          ? `Trial squad generated for ${created.sport} (${created.dateLabel}): ${created.selectedCount}/${MAX_SQUAD_SIZE} selected.`
          : "Trial squad generated.",
      );
    } catch (err) {
      if (err.status === 401 && onUnauthorized) {
        onUnauthorized();
        return;
      }
      setApiError(describeApiError(err, "POST /api/squads"));
    } finally {
      setMutating(false);
    }
  }

  async function handleUpdatePlayers(nextIds, actionSuccessMsg) {
    if (!activeSquad || activeSquad.isLocked) return;
    setMutating(true);
    setApiError(null);
    setSuccessMessage("");
    try {
      const res = await api.updateSquadPlayers(activeSquad.id, nextIds);
      upsertSquadInState(res);
      setSuccessMessage(actionSuccessMsg);
    } catch (err) {
      if (err.status === 401 && onUnauthorized) {
        onUnauthorized();
        return;
      }
      setApiError(describeApiError(err, `PUT /api/squads/${activeSquad.id}/players`));
    } finally {
      setMutating(false);
    }
  }

  function handleAddPlayer(playerId) {
    if (!activeSquad || activeSquad.isLocked) return;
    if (selectedCount >= MAX_SQUAD_SIZE) return;
    const pid = String(playerId);
    if (selectedPlayerIds.has(pid)) return;
    const nextIds = [
      ...activeSquad.selectedPlayers.map((p) => String(p.id)),
      pid,
    ];
    handleUpdatePlayers(nextIds, "Player added to trial squad.");
  }

  function handleRemovePlayer(playerId) {
    if (!activeSquad || activeSquad.isLocked) return;
    const pid = String(playerId);
    const nextIds = activeSquad.selectedPlayers
      .map((p) => String(p.id))
      .filter((id) => id !== pid);
    handleUpdatePlayers(nextIds, "Player removed from trial squad.");
  }

  async function handleConfirmLock() {
    if (!activeSquad || activeSquad.isLocked) return;
    setMutating(true);
    setApiError(null);
    setSuccessMessage("");
    try {
      const res = await api.lockSquad(activeSquad.id);
      const locked = upsertSquadInState(res);
      setShowLockModal(false);
      setSuccessMessage(
        `${locked ? locked.sport : activeSquad.sport} trial squad is now permanently locked.`,
      );
    } catch (err) {
      if (err.status === 401 && onUnauthorized) {
        onUnauthorized();
        return;
      }
      setShowLockModal(false);
      setApiError(describeApiError(err, `PATCH /api/squads/${activeSquad.id}/lock`));
    } finally {
      setMutating(false);
    }
  }

  return (
    <main className="ts-workspace">
      {/* Page Header */}
      <header className="ts-page-header">
        <div>
          <h1 className="ts-page-title">Trial Squad Management</h1>
          <p className="ts-page-subtitle">
            Generate, review, and lock top-five trial squads from Ready athletes
            ranked by sport-specific average match score.
          </p>
        </div>

        <div className="ts-header-actions">
          {activeSquad && <SquadLockBadge isLocked={activeSquad.isLocked} />}
          <button
            type="button"
            className="ts-btn ts-btn-outline ts-btn-sm"
            onClick={loadSquads}
            disabled={loading || mutating}
          >
            <StitchIcon name="refresh" size={15} />
            <span>Refresh</span>
          </button>
        </div>
      </header>

      {/* API Feedback Banners */}
      <ApiStatusBanner
        errorInfo={apiError}
        successMessage={successMessage}
        onRetry={loadSquads}
        onDismiss={() => {
          setApiError(null);
          setSuccessMessage("");
        }}
      />

      {/* Squad Configuration */}
      <section className="ts-card ts-card-padded" aria-label="Squad configuration">
        <div className="ts-config-grid">
          <div>
            <label htmlFor="coach-squad-sport" className="ts-field-label">
              Sport
            </label>
            <select
              id="coach-squad-sport"
              className="ts-select"
              value={selectedSport}
              onChange={(e) => setSelectedSport(e.target.value)}
            >
              {SPORTS.map((sp) => (
                <option key={sp} value={sp}>
                  {sp}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="coach-squad-date" className="ts-field-label">
              Trial Date
            </label>
            <input
              id="coach-squad-date"
              type="date"
              className="ts-input"
              value={normalizedDate}
              onChange={(e) => setTrialDate(e.target.value)}
            />
          </div>

          <div>
            <p className="ts-field-label">Selection Window</p>
            <p className="ts-result-count">
              {selectedSport} · {formatTrialDate(normalizedDate)}
            </p>
          </div>

          <div>
            <button
              type="button"
              className="ts-btn ts-btn-primary"
              style={{ width: "100%" }}
              onClick={handleGenerateSquad}
              disabled={mutating || !normalizedDate || Boolean(activeSquad)}
              title={
                activeSquad
                  ? "A squad already exists for this sport and date"
                  : "Auto-select top 5 eligible Ready players"
              }
            >
              <StitchIcon name="workspace_premium" size={16} />
              <span>
                {mutating
                  ? "Generating..."
                  : activeSquad
                    ? "Squad Already Generated"
                    : "Generate Squad"}
              </span>
            </button>
          </div>
        </div>

        {/* Quick Switcher across existing squads */}
        {squads.length > 0 && (
          <div className="ts-squad-switcher" aria-label="Existing trial squads">
            {squads.map((sq) => {
              const isCurrent =
                sq.sport.toLowerCase() === selectedSport.toLowerCase() &&
                sq.trialDate === normalizedDate;
              return (
                <button
                  key={sq.id}
                  type="button"
                  className={`ts-switcher-chip ${isCurrent ? "active" : ""}`}
                  onClick={() => {
                    setSelectedSport(sq.sport);
                    setTrialDate(sq.trialDate);
                  }}
                >
                  <span>
                    {sq.sport} · {sq.dateLabel}
                  </span>
                  <span>
                    ({sq.selectedCount}/5 · {sq.status})
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Squad Overview KPIs */}
      <section className="ts-kpi-grid" aria-label="Squad overview">
        <div className="ts-card ts-kpi-card">
          <span className="ts-kpi-label">Total Ready Players</span>
          <span className="ts-kpi-value">{eligibleReadyPlayers.length}</span>
          <span className="ts-kpi-hint">
            Eligible in {selectedSport} (≥75% & ≥2 matches)
          </span>
        </div>

        <div className="ts-card ts-kpi-card">
          <span className="ts-kpi-label">Selected Players</span>
          <span className="ts-kpi-value">
            {activeSquad ? `${selectedCount}/5` : `0/5`}
          </span>
          <span className="ts-kpi-hint">Maximum squad capacity is 5</span>
        </div>

        <div className="ts-card ts-kpi-card">
          <span className="ts-kpi-label">Available Slots</span>
          <span className="ts-kpi-value">
            {activeSquad ? availableSlots : MAX_SQUAD_SIZE}
          </span>
          <span className="ts-kpi-hint">
            {activeSquad?.isLocked
              ? "Squad locked — no edits allowed"
              : "Open positions remaining"}
          </span>
        </div>

        <div className="ts-card ts-kpi-card">
          <span className="ts-kpi-label">Squad Status</span>
          <div style={{ marginTop: "4px" }}>
            {activeSquad || eligibleReadyPlayers.length === 0 ? (
              <SquadStatusBadge
                selectedCount={activeSquad ? selectedCount : 0}
                verbose
              />
            ) : (
              <span className="ts-pill ts-pill-draft">Not Generated</span>
            )}
          </div>
          <span className="ts-kpi-hint">
            {activeSquad
              ? `${activeSquad.status} · ${completionInfo.bannerLabel}`
              : "Generate squad to lock in selection"}
          </span>
        </div>
      </section>

      {/* Main Split: Active Selected Squad + Eligible Players Table */}
      <div className="ts-coach-split-grid">
        {/* Selected Squad Card */}
        <section aria-label="Selected trial squad">
          {loading ? (
            <div className="ts-card ts-loading-card">
              <span className="ts-spinner" aria-hidden="true" />
              <span>Loading trial squad...</span>
            </div>
          ) : activeSquad ? (
            <>
              {activeSquad.isLocked && (
                <div
                  className="ts-banner ts-banner-warning"
                  style={{ marginBottom: "16px" }}
                >
                  <div className="ts-banner-content">
                    <StitchIcon name="lock" size={18} />
                    <span>
                      This trial squad is <strong>Locked</strong>. All add,
                      remove, and replacement actions are permanently disabled.
                    </span>
                  </div>
                </div>
              )}

              <TrialSquadCard
                squad={activeSquad}
                editable
                busy={mutating}
                onRemovePlayer={handleRemovePlayer}
                onOpenLockModal={() => setShowLockModal(true)}
                footerLabel={
                  activeSquad.isLocked
                    ? "Locked · Read-only"
                    : "Draft · Editable until locked"
                }
              />
            </>
          ) : (
            <div className="ts-card ts-empty-state">
              <p className="ts-empty-title">
                No {selectedSport} squad for {formatTrialDate(normalizedDate)}
              </p>
              <p className="ts-empty-desc">
                Click <strong>Generate Squad</strong> above to automatically
                rank and select up to 5 Ready players for this trial date.
              </p>
            </div>
          )}
        </section>

        {/* Eligible Players Table */}
        <section className="ts-card" aria-label="Eligible players table">
          <div className="ts-table-toolbar">
            <div>
              <h2 className="ts-card-title">
                Eligible Players · {selectedSport}
              </h2>
              <p className="ts-card-subtitle">
                Ranked by average match score in {selectedSport} (unscored
                players rank last).
              </p>
            </div>

            <label className="ts-checkbox-label">
              <input
                type="checkbox"
                checked={showIneligible}
                onChange={(e) => setShowIneligible(e.target.checked)}
              />
              <span>Show non-Ready players</span>
            </label>
          </div>

          <div className="ts-inline-notice ts-inline-notice-info">
            <span>
              Ready eligibility requires ≥75% attendance and ≥2 matches. Match
              scores never override Ready status.
            </span>
          </div>

          {displayedPlayers.length === 0 ? (
            <div className="ts-empty-state">
              <p className="ts-empty-title">
                No Ready players found for {selectedSport}
              </p>
              <p className="ts-empty-desc">
                No Ready Players Available – 0/5. Players must reach ≥75%
                attendance and ≥2 matches before selection.
              </p>
            </div>
          ) : (
            <div className="ts-table-wrap">
              <table className="ts-table">
                <thead>
                  <tr>
                    <th scope="col">Player Name</th>
                    <th scope="col">Sport</th>
                    <th scope="col" className="ts-text-right">
                      Attendance %
                    </th>
                    <th scope="col" className="ts-text-right">
                      Total Matches
                    </th>
                    <th scope="col" className="ts-text-right">
                      Avg Match Score
                    </th>
                    <th scope="col">Eligibility Status</th>
                    <th scope="col" className="ts-text-right">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {displayedPlayers.map((p) => {
                    const pid = String(p.id);
                    const inSquad = selectedPlayerIds.has(pid);
                    const canAdd =
                      Boolean(activeSquad) &&
                      !activeSquad.isLocked &&
                      p.isEligible &&
                      !inSquad &&
                      selectedCount < MAX_SQUAD_SIZE;

                    return (
                      <tr key={pid}>
                        <td className="ts-player-name-cell">{p.name}</td>
                        <td>{p.sport}</td>
                        <td className="ts-mono ts-text-right">
                          {p.attendance}%
                        </td>
                        <td className="ts-mono ts-text-right">
                          {p.matches || 0}
                        </td>
                        <td className="ts-mono ts-text-right">
                          {formatAvgScore(p.sportAverageScore)}
                        </td>
                        <td>
                          <ReadinessBadge
                            isReady={p.isReady}
                            isAssignedElsewhere={p.isAssignedElsewhere}
                          />
                        </td>
                        <td className="ts-text-right">
                          {inSquad ? (
                            <span className="ts-pill ts-pill-complete">
                              Selected
                            </span>
                          ) : !p.isEligible ? (
                            <span className="ts-muted">Ineligible</span>
                          ) : !activeSquad ? (
                            <span className="ts-muted">Generate first</span>
                          ) : activeSquad.isLocked ? (
                            <span className="ts-muted">Locked</span>
                          ) : (
                            <button
                              type="button"
                              className="ts-btn ts-btn-secondary ts-btn-sm"
                              disabled={!canAdd || mutating}
                              onClick={() => handleAddPlayer(pid)}
                            >
                              <StitchIcon name="add" size={14} />
                              <span>Add</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Lock Squad Confirmation Modal */}
      {showLockModal && (
        <LockSquadModal
          squad={activeSquad}
          busy={mutating}
          onConfirm={handleConfirmLock}
          onCancel={() => setShowLockModal(false)}
        />
      )}
    </main>
  );
}
