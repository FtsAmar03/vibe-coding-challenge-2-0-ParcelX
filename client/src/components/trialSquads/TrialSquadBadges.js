import React from "react";
import { getSquadCompletionInfo } from "../../utils/trialSquadUtils";

export function StitchIcon({ name, size = 16, className = "" }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "2",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": "true",
    className: `ts-icon ${className}`.trim(),
  };

  switch (name) {
    case "visibility":
      return (
        <svg {...common}>
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      );
    case "lock":
      return (
        <svg {...common}>
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </svg>
      );
    case "lock_open":
      return (
        <svg {...common}>
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 9.9-1" />
        </svg>
      );
    case "workspace_premium":
      return (
        <svg {...common}>
          <circle cx="12" cy="8" r="6" />
          <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
        </svg>
      );
    case "check_circle":
      return (
        <svg {...common}>
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
          <polyline points="22 4 12 14.01 9 11.01" />
        </svg>
      );
    case "cancel":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="10" />
          <line x1="15" y1="9" x2="9" y2="15" />
          <line x1="9" y1="9" x2="15" y2="15" />
        </svg>
      );
    case "warning":
      return (
        <svg {...common}>
          <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
      );
    case "add":
      return (
        <svg {...common}>
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      );
    case "remove":
      return (
        <svg {...common}>
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      );
    case "refresh":
      return (
        <svg {...common}>
          <polyline points="23 4 23 10 17 10" />
          <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
        </svg>
      );
  }
}

export function AccessRolePill({ label = "Read-Only Access" }) {
  return (
    <span className="ts-pill ts-pill-readonly">
      <StitchIcon name="visibility" size={15} />
      <span>{label}</span>
    </span>
  );
}

export function SquadLockBadge({ isLocked }) {
  if (isLocked) {
    return (
      <span className="ts-pill ts-pill-locked">
        <StitchIcon name="lock" size={13} />
        <span>Locked</span>
      </span>
    );
  }
  return <span className="ts-pill ts-pill-draft">Draft</span>;
}

export function SquadStatusBadge({ selectedCount = 0, verbose = false }) {
  const info = getSquadCompletionInfo(selectedCount);
  const text = verbose ? info.bannerLabel : info.shortLabel;

  if (info.tone === "complete") {
    return (
      <span className="ts-pill ts-pill-complete">
        <span className="ts-dot ts-dot-complete" aria-hidden="true" />
        <span>{text}</span>
      </span>
    );
  }

  if (info.tone === "empty") {
    return (
      <span className="ts-pill ts-pill-empty">
        <span className="ts-dot ts-dot-empty" aria-hidden="true" />
        <span>{text}</span>
      </span>
    );
  }

  return (
    <span className="ts-pill ts-pill-short">
      <span className="ts-dot ts-dot-short" aria-hidden="true" />
      <span>{text}</span>
    </span>
  );
}

export function ReadinessBadge({ isReady, isAssignedElsewhere = false }) {
  if (isAssignedElsewhere) {
    return (
      <span className="ts-pill ts-pill-short">
        <span className="ts-dot ts-dot-short" aria-hidden="true" />
        <span>Assigned Same Date</span>
      </span>
    );
  }
  if (isReady) {
    return (
      <span className="ts-pill ts-pill-complete">
        <span className="ts-dot ts-dot-complete" aria-hidden="true" />
        <span>Ready</span>
      </span>
    );
  }
  return (
    <span className="ts-pill ts-pill-empty">
      <span className="ts-dot ts-dot-empty" aria-hidden="true" />
      <span>Not Ready</span>
    </span>
  );
}

export function SelectionResultBadge({ isSelected }) {
  if (isSelected) {
    return (
      <span className="ts-pill ts-pill-complete ts-pill-lg">
        <span className="ts-dot ts-dot-complete" aria-hidden="true" />
        <span>Selected (In)</span>
      </span>
    );
  }
  return (
    <span className="ts-pill ts-pill-empty ts-pill-lg">
      <span className="ts-dot ts-dot-empty" aria-hidden="true" />
      <span>Not Selected (Out)</span>
    </span>
  );
}

export function ApiStatusBanner({ errorInfo, successMessage, onRetry, onDismiss }) {
  if (!errorInfo && !successMessage) return null;

  if (successMessage) {
    return (
      <div className="ts-banner ts-banner-success" role="status">
        <div className="ts-banner-content">
          <StitchIcon name="check_circle" size={18} />
          <span>{successMessage}</span>
        </div>
        {onDismiss && (
          <button
            type="button"
            className="ts-banner-close"
            onClick={onDismiss}
            aria-label="Dismiss message"
          >
            ✕
          </button>
        )}
      </div>
    );
  }

  const isWarning = errorInfo.kind === "missing-endpoint";

  return (
    <div
      className={`ts-banner ${isWarning ? "ts-banner-warning" : "ts-banner-error"}`}
      role="alert"
    >
      <div className="ts-banner-content">
        <StitchIcon name={isWarning ? "warning" : "cancel"} size={18} />
        <div>
          <p className="ts-banner-title">{errorInfo.message}</p>
          {isWarning && (
            <p className="ts-banner-sub">
              The frontend is wired to the PRD <code>/api/squads</code> contract and will connect automatically once the backend routes are available.
            </p>
          )}
        </div>
      </div>
      <div className="ts-banner-actions">
        {onRetry && (
          <button type="button" className="ts-btn ts-btn-outline ts-btn-sm" onClick={onRetry}>
            <StitchIcon name="refresh" size={14} />
            <span>Retry</span>
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            className="ts-banner-close"
            onClick={onDismiss}
            aria-label="Dismiss error"
          >
            ✕
          </button>
        )}
      </div>
    </div>
  );
}
