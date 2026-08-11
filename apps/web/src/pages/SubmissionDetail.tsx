import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, type Me, type Submission } from "../api";
import { useI18n } from "../i18n";

const POLL_MS = 3000;
const ACTIVE = new Set(["queued", "running"]);
const TERMINAL = new Set(["succeeded", "failed"]);

export default function SubmissionDetail() {
  const { t } = useI18n();
  const { id = "" } = useParams();
  const [sub, setSub] = useState<Submission | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    api
      .me()
      .then(setMe)
      .catch(() => setMe(null));
  }, []);

  useEffect(() => {
    let stopped = false;

    async function poll() {
      try {
        const s = await api.submission(id);
        if (stopped) return;
        setSub(s);
        if (!ACTIVE.has(s.status)) return;
        timer.current = window.setTimeout(poll, POLL_MS);
      } catch (e) {
        if (stopped) return;
        setErr((e as Error).message);
      }
    }

    poll();
    return () => {
      stopped = true;
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [id, tick]);

  async function rerun() {
    setBusy(true);
    setActionErr(null);
    try {
      const s = await api.rerun(id);
      setSub(s);
      setTick((n) => n + 1);
    } catch (e) {
      setActionErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function voidSub() {
    setBusy(true);
    setActionErr(null);
    try {
      setSub(await api.voidSubmission(id));
    } catch (e) {
      setActionErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (err) return <div className="error">{err}</div>;
  if (!sub) return <div className="muted">{t("loading")}</div>;

  const terminal = TERMINAL.has(sub.status);

  return (
    <div>
      <div className="panel">
        <h2>
          {t("submission")} <code>{sub.id}</code>{" "}
          <span className={`tag tag-${sub.status}`}>{sub.status}</span>
        </h2>
        <table>
          <tbody>
            <tr>
              <th>{t("branch")}</th>
              <td>{sub.branch}</td>
            </tr>
            <tr>
              <th>{t("commit")}</th>
              <td>
                <code>{sub.commitSha}</code>
              </td>
            </tr>
            <tr>
              <th>{t("message")}</th>
              <td>{sub.commitMessage}</td>
            </tr>
            <tr>
              <th>{t("latency")}</th>
              <td>{sub.latency ?? "-"}</td>
            </tr>
            <tr>
              <th>{t("area")}</th>
              <td>{sub.area ?? "-"}</td>
            </tr>
            <tr>
              <th>{t("freq")}</th>
              <td>{sub.freq ?? "-"}</td>
            </tr>
            <tr>
              <th>{t("acc")}</th>
              <td>{sub.accuracy ?? "-"}</td>
            </tr>
            <tr>
              <th>{t("constraintsOk")}</th>
              <td>{sub.constraintsOk === null ? "-" : String(sub.constraintsOk)}</td>
            </tr>
            <tr>
              <th>{t("created")}</th>
              <td className="muted">{new Date(sub.createdAt).toLocaleString()}</td>
            </tr>
            <tr>
              <th>{t("started")}</th>
              <td className="muted">{sub.startedAt ? new Date(sub.startedAt).toLocaleString() : "-"}</td>
            </tr>
            <tr>
              <th>{t("finished")}</th>
              <td className="muted">{sub.finishedAt ? new Date(sub.finishedAt).toLocaleString() : "-"}</td>
            </tr>
          </tbody>
        </table>
        {sub.error && (
          <div>
            <h4>{t("error")}</h4>
            <pre className="error">{sub.error}</pre>
          </div>
        )}
        {terminal && (
          <div className="row" style={{ marginTop: "1rem", gap: "0.5rem" }}>
            <button type="button" disabled={busy} onClick={rerun}>
              {t("rerun")}
            </button>
            {me?.role === "admin" && (
              <button type="button" disabled={busy} onClick={voidSub}>
                {t("voidAdmin")}
              </button>
            )}
          </div>
        )}
        {actionErr && <div className="error">{actionErr}</div>}
      </div>

      {sub.log && (
        <div className="panel">
          <h3>{t("log")}</h3>
          <pre>{sub.log}</pre>
        </div>
      )}

      <p>
        <Link to="/tasks">{t("backToChallenges")}</Link>
      </p>
    </div>
  );
}
