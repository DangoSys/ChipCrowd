import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api, type Challenge } from "../api";
import ChallengeMedia from "../components/ChallengeMedia";
import { useI18n } from "../i18n";

function matches(c: Challenge, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const hay = [
    c.title,
    c.slug,
    c.organizer ?? "",
    ...(c.tags ?? []),
    c.descriptionMd,
  ]
    .join(" ")
    .toLowerCase();
  return hay.includes(needle);
}

export default function Challenges() {
  const { t } = useI18n();
  const [rows, setRows] = useState<Challenge[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");

  useEffect(() => {
    api.challenges().then(setRows).catch((e) => setErr(e.message));
  }, []);

  const filtered = useMemo(() => {
    if (!rows) return null;
    return rows.filter((c) => matches(c, q));
  }, [rows, q]);

  if (err) return <div className="error">{err}</div>;
  if (!rows || !filtered) return <div className="muted">{t("loading")}</div>;

  return (
    <>
      <h1 className="page-title">{t("challengesTitle")}</h1>
      <p className="page-lead">{t("challengesLead")}</p>

      <div className="challenge-toolbar">
        <label className="challenge-search">
          <span className="sr-only">{t("searchChallenges")}</span>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("searchChallengesPlaceholder")}
            autoComplete="off"
          />
        </label>
      </div>

      {rows.length === 0 ? (
        <div className="muted">{t("challengesEmpty")}</div>
      ) : filtered.length === 0 ? (
        <div className="muted">{t("noSearchHits")}</div>
      ) : (
        <div className="challenge-grid">
          {filtered.map((c) => (
            <article className="challenge-card" key={c.slug}>
              <Link className="challenge-card-media" to={`/tasks/${c.slug}`} aria-label={c.title}>
                <ChallengeMedia images={c.images} alt={c.title} variant="card" />
              </Link>
              <div className="challenge-card-body">
                <div className="challenge-card-top">
                  {c.active ? (
                    <span className="badge-success">{t("running")}</span>
                  ) : (
                    <span className="badge-closed">{t("completed")}</span>
                  )}
                  <ul className="challenge-card-tags">
                    {(c.tags ?? []).map((tag) => (
                      <li key={tag}>#{tag}</li>
                    ))}
                  </ul>
                </div>
                <h3 className="challenge-card-title">
                  <Link to={`/tasks/${c.slug}`}>{c.title}</Link>
                </h3>
                <div className="preview-organizer">
                  <span>{t("organizedBy")}</span>
                  <span className="preview-organizer-name">{c.organizer ?? ""}</span>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
