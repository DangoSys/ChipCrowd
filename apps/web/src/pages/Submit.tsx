import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { api, type Branch, type BranchTip, type MeTeam } from "../api";
import { useI18n } from "../i18n";

export default function Submit() {
  const { t } = useI18n();
  const { slug = "" } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const [teams, setTeams] = useState<MeTeam[] | null>(null);
  const [teamId, setTeamId] = useState("");
  const [filter, setFilter] = useState("");
  const [branches, setBranches] = useState<Branch[] | null>(null);
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [selected, setSelected] = useState<string>("");
  const [tip, setTip] = useState<BranchTip | null>(null);
  const [loadingTip, setLoadingTip] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function loadMeTeams() {
    const m = await api.me();
    setTeams(m.teams);
    if (m.teams.length === 1) setTeamId(m.teams[0].id);
  }

  const loadBranches = useCallback(async () => {
    setErr(null);
    setLoadingBranches(true);
    try {
      const rows = await api.branches("");
      setBranches(rows);
      setSelected("");
      setTip(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBranches(null);
    } finally {
      setLoadingBranches(false);
    }
  }, []);

  useEffect(() => {
    loadMeTeams().catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [location.key]);

  useEffect(() => {
    loadBranches().catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [loadBranches]);

  useEffect(() => {
    function onVis() {
      if (document.visibilityState !== "visible") return;
      loadMeTeams().catch((e) => setErr(e instanceof Error ? e.message : String(e)));
    }
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const shown = useMemo(() => {
    if (!branches) return null;
    const q = filter.trim().toLowerCase();
    if (!q) return branches;
    return branches.filter((b) => b.name.toLowerCase().includes(q));
  }, [branches, filter]);

  async function pickBranch(name: string) {
    setSelected(name);
    setTip(null);
    setErr(null);
    setLoadingTip(true);
    try {
      setTip(await api.branchTip(name));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingTip(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) throw new Error("branch required");
    if (!teamId) throw new Error("teamId required");
    setSubmitting(true);
    setErr(null);
    try {
      const s = await api.submit(slug, selected, teamId);
      navigate(`/submissions/${s.id}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setSubmitting(false);
    }
  }

  if (teams === null && !err) {
    return (
      <div>
        <h1 className="page-title">
          {t("submitTitle")} · {slug}
        </h1>
        <div className="muted">{t("loading")}</div>
      </div>
    );
  }

  if (teams && teams.length === 0) {
    return (
      <div>
        <h1 className="page-title">
          {t("submitTitle")} · {slug}
        </h1>
        {err && <div className="error">{err}</div>}
        <div className="panel">
          <p>{t("noTeamsHint")}</p>
          <p>
            <Link to="/console">{t("openConsole")}</Link>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <h1 className="page-title">
        {t("submitTitle")} · {slug}
      </h1>
      {err && <div className="error">{err}</div>}

      <div className="panel">
        <label className="muted" htmlFor="submit-team">
          {t("teamLabel")}
        </label>
        <select
          id="submit-team"
          value={teamId}
          onChange={(e) => setTeamId(e.target.value)}
          required
        >
          <option value="" disabled>
            {t("selectTeam")}
          </option>
          {(teams ?? []).map((tm) => (
            <option key={tm.id} value={tm.id}>
              {tm.name}
            </option>
          ))}
        </select>
      </div>

      <div className="panel">
        <div className="branch-list-head">
          <h3>{t("buckyballBranches")}</h3>
          <button
            type="button"
            className="btn-outline"
            disabled={loadingBranches}
            onClick={() => loadBranches()}
          >
            {loadingBranches ? t("refreshing") : t("refresh")}
          </button>
        </div>

        <input
          className="branch-filter"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={t("branchPlaceholder")}
          aria-label={t("branchPlaceholder")}
        />

        {loadingBranches && !branches ? (
          <p className="muted">{t("loading")}</p>
        ) : shown === null ? null : shown.length === 0 ? (
          <p className="muted">{t("noMatches")}</p>
        ) : (
          <ul className="branch-list">
            {shown.map((b) => (
              <li key={b.name}>
                <label className={selected === b.name ? "is-selected" : undefined}>
                  <input
                    type="radio"
                    name="branch"
                    checked={selected === b.name}
                    onChange={() => pickBranch(b.name)}
                  />
                  <span>{b.name}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>

      {loadingTip && <div className="muted">{t("fetchingTip")}</div>}
      {tip && (
        <div className="panel">
          <h3>
            {t("selected")}: {selected}
          </h3>
          <p>
            <span className="muted">{t("sha")}:</span> <code>{tip.sha}</code>
          </p>
          <p>
            <span className="muted">{t("message")}:</span> {tip.message}
          </p>
          <form onSubmit={submit}>
            <button type="submit" disabled={submitting || !teamId}>
              {submitting ? t("submitting") : t("submit")}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
