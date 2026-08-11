import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, type Challenge, type Submission } from "../api";
import ChallengeMedia from "../components/ChallengeMedia";
import { useI18n } from "../i18n";

function isUnauthorized(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return msg === "unauthorized" || msg.includes("unauthorized");
}

export default function ChallengeDetail() {
  const { t } = useI18n();
  const { slug = "" } = useParams();
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [mine, setMine] = useState<Submission[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setChallenge(null);
    setMine(null);
    setErr(null);

    api
      .challenge(slug)
      .then((c) => {
        setChallenge(c);
        return api
          .mySubmissions(slug)
          .then(setMine)
          .catch((e) => {
            if (isUnauthorized(e)) {
              setMine([]);
              return;
            }
            throw e;
          });
      })
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [slug]);

  if (err) return <div className="error">{err}</div>;
  if (!challenge) return <div className="muted">{t("loading")}</div>;
  if (mine === null) return <div className="muted">{t("loadingSubmissions")}</div>;
  if (!Array.isArray(challenge.models)) {
    throw new Error("challenge.models missing or invalid");
  }

  return (
    <div>
      <header className="masthead-challenge">
        <Link className="masthead-back" to="/tasks">
          {t("backChallenges")}
        </Link>
        <div className="masthead-media">
          <ChallengeMedia images={challenge.images} alt={challenge.title} variant="hero" />
        </div>
        <div className="masthead-badges">
          {challenge.active ? (
            <span className="badge-success">{t("running")}</span>
          ) : (
            <span className="badge-closed">{t("completed")}</span>
          )}
          {(challenge.tags ?? []).map((tag) => (
            <span className="badge-time-left" key={tag}>
              #{tag}
            </span>
          ))}
        </div>
        <h1 className="masthead-title">{challenge.title}</h1>
        <p className="masthead-paragraph">{challenge.descriptionMd}</p>
        {(challenge.maxArea != null ||
          challenge.minFreq != null ||
          challenge.minAccuracy != null) && (
          <p className="masthead-paragraph muted">
            {[
              challenge.maxArea != null ? `${t("areaMax")} ${challenge.maxArea}` : null,
              challenge.minFreq != null ? `${t("freqMin")} ${challenge.minFreq}` : null,
              challenge.minAccuracy != null ? `${t("accMin")} ${challenge.minAccuracy}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
        <div className="preview-organizer">
          <span>{t("organizedBy")}</span>
          <span className="preview-organizer-name">{challenge.organizer ?? ""}</span>
        </div>
        {challenge.models.length > 0 && (
          <div className="bound-models">
            <span className="bound-models-label">{t("boundModels")}</span>
            <ul className="bound-models-list">
              {challenge.models.map((m) => (
                <li key={m.slug}>
                  <Link to={`/models/${m.slug}`}>{m.title}</Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        {challenge.active && (
          <div className="masthead-actions">
            <Link to={`/tasks/${slug}/submit`} className="btn-primary">
              {t("participate")}
            </Link>
            <Link to="/leaderboard" className="btn-secondary">
              {t("navLeaderboard")}
            </Link>
          </div>
        )}
      </header>

      <div className="panel">
        <h3>{t("mySubmissions")}</h3>
        {mine.length === 0 ? (
          <p className="muted">{t("noSubmissions")}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>{t("branch")}</th>
                <th>{t("status")}</th>
                <th>{t("latency")}</th>
                <th>{t("area")}</th>
                <th>{t("freq")}</th>
                <th>{t("acc")}</th>
                <th>{t("created")}</th>
              </tr>
            </thead>
            <tbody>
              {mine.map((s) => (
                <tr key={s.id}>
                  <td>
                    <Link to={`/submissions/${s.id}`}>{s.branch}</Link>
                  </td>
                  <td>
                    <span className={`tag tag-${s.status}`}>{s.status}</span>
                  </td>
                  <td>{s.latency ?? "-"}</td>
                  <td>{s.area ?? "-"}</td>
                  <td>{s.freq ?? "-"}</td>
                  <td>{s.accuracy ?? "-"}</td>
                  <td className="muted">{new Date(s.createdAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
