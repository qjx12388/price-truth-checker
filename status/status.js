(async () => {
  const STALE_CRON_THRESHOLD_SEC = 7200;

  function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  }

  function setBadge(el, label, cls) {
    if (!el) return;
    el.textContent = label;
    el.className = `badge ${cls}`;
  }

  function formatAge(ageSec) {
    if (typeof ageSec !== 'number' || !Number.isFinite(ageSec)) return 'awaiting first run';
    if (ageSec < 60) return `${ageSec}s ago`;
    if (ageSec < 3600) return `${Math.floor(ageSec / 60)}m ago`;
    return `${(ageSec / 3600).toFixed(1)}h ago`;
  }

  function renderRows(surfaces, manifestMerchants, driftByMerchant) {
    const tbody = document.getElementById('surface-rows');
    if (!tbody) return;
    tbody.textContent = '';

    for (const surface of surfaces) {
      const tr = document.createElement('tr');
      const liveEntry = manifestMerchants && manifestMerchants[surface.id];
      const isDisabled = liveEntry && liveEntry.enabled === false;
      const drift = driftByMerchant && driftByMerchant.get(surface.id);
      const isDrifted = Boolean(drift && drift.drift_alert);
      const status = isDisabled
        ? 'DISABLED'
        : isDrifted
          ? 'DEGRADED'
          : surface.status;

      const tdName = document.createElement('td');
      tdName.textContent = surface.name;

      const tdStatus = document.createElement('td');
      const pill = document.createElement('span');
      setBadge(pill, status, status);
      tdStatus.appendChild(pill);

      const tdVersion = document.createElement('td');
      tdVersion.textContent = (liveEntry && liveEntry.version) || surface.version;

      const tdFixtures = document.createElement('td');
      tdFixtures.textContent = `${surface.fixtures_passed}/${surface.fixtures_total}`;

      const tdDate = document.createElement('td');
      tdDate.textContent = surface.last_calibrated_at;

      const tdNotes = document.createElement('td');
      if (isDrifted && drift) {
        tdNotes.textContent = `DRIFT 24h: ${drift.degraded_pct}% degraded (n=${drift.sample_count}, top=${drift.top_error_code}) — ${surface.notes}`;
      } else if (drift && drift.sample_count > 0) {
        tdNotes.textContent = `24h telemetry: ${drift.degraded_pct}% degraded (n=${drift.sample_count}) — ${surface.notes}`;
      } else {
        tdNotes.textContent = surface.notes;
      }

      tr.append(tdName, tdStatus, tdVersion, tdFixtures, tdDate, tdNotes);
      tbody.appendChild(tr);
    }
  }

  let calibration;
  try {
    const res = await fetch('./calibration.json', { cache: 'no-store' });
    calibration = await res.json();
  } catch {
    setText('health-status', 'calibration.json missing');
    setBadge(document.getElementById('overall-badge'), 'ERROR', 'error');
    return;
  }

  setText('release-version', `v${calibration.release}`);
  const surfaces = Array.isArray(calibration.surfaces) ? calibration.surfaces : [];
  const isLocalHost =
    location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  const apiBase = isLocalHost
    ? ''
    : String(calibration.api_base_url || '').replace(/\/+$/, '');
  let manifestMerchants = null;
  let healthState = 'offline';
  let driftAlerts = [];
  const driftByMerchant = new Map();

  // Render static calibration rows immediately so the table never hangs on Loading...
  renderRows(surfaces, manifestMerchants, driftByMerchant);

  async function fetchWithTimeout(url, opts = {}, timeoutMs = 4000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...opts, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  try {
    const manifestRes = await fetchWithTimeout(`${apiBase}/v1/selectors/manifest.json`, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
    });
    if (manifestRes.ok) {
      const manifest = await manifestRes.json();
      manifestMerchants = manifest.merchants || null;
      setText('manifest-issued', manifest.issued_at || 'unsigned');
    } else {
      setText('manifest-issued', `HTTP ${manifestRes.status}`);
    }
  } catch {
    setText('manifest-issued', 'Offline snapshot');
  }

  try {
    const healthRes = await fetchWithTimeout(`${apiBase}/v1/health`, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
    });
    if (healthRes.ok) {
      const health = await healthRes.json();
      const age = health.last_cron_age_sec;
      const isStale =
        Boolean(health.stale_alert) ||
        (typeof age === 'number' && age > STALE_CRON_THRESHOLD_SEC);
      driftAlerts = Array.isArray(health.drift_alerts) ? health.drift_alerts : [];
      if (Array.isArray(health.adapter_health)) {
        for (const item of health.adapter_health) {
          if (item && item.merchant) driftByMerchant.set(item.merchant, item);
        }
      }
      healthState = !health.d1_ok
        ? 'error'
        : driftAlerts.length > 0
          ? 'degraded'
          : isStale
            ? 'stale'
            : 'ok';
      const driftSummary =
        driftAlerts.length > 0 ? ` · drift=${driftAlerts.length}` : '';
      setText(
        'health-status',
        `${health.status} (d1=${health.d1_ok}${driftSummary})`,
      );
      setText('cron-age', `${formatAge(age)}${isStale ? ' (STALE)' : ''}`);
      if (
        health.manifest_issued_at &&
        document.getElementById('manifest-issued')?.textContent === 'Offline snapshot'
      ) {
        setText('manifest-issued', health.manifest_issued_at);
      }
    } else {
      healthState = 'error';
      setText('health-status', `HTTP ${healthRes.status}`);
    }
  } catch {
    healthState = 'offline';
    setText('health-status', 'Worker unreachable (offline view)');
    setText('cron-age', '—');
  }

  renderRows(surfaces, manifestMerchants, driftByMerchant);

  const overall = document.getElementById('overall-badge');
  const anyDisabled = surfaces.some(
    (s) =>
      manifestMerchants &&
      manifestMerchants[s.id] &&
      manifestMerchants[s.id].enabled === false,
  );
  if (healthState === 'error' || healthState === 'degraded') {
    setBadge(overall, driftAlerts.length > 0 ? 'DRIFT ALERT' : 'DEGRADED', 'error');
  } else if (healthState === 'stale' || anyDisabled) {
    setBadge(overall, 'ATTENTION', 'stale');
  } else if (healthState === 'ok') {
    setBadge(overall, 'OPERATIONAL', 'ok');
  } else {
    setBadge(overall, 'SNAPSHOT', 'offline');
  }
})();
