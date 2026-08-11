import { useEffect, useState } from "react";
import { api, type Challenge, type LeaderboardRow } from "../api";
import { useI18n } from "../i18n";

export default function Leaderboard() {
  const { t } = useI18n();
  const [challenges, setChallenges] = useState<Challenge[] | null>(null);
  const [slug, setSlug] = useState<string>("");
  const [rows, setRows] = useState<LeaderboardRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api.challenges().then(setChallenges).catch((e) => setErr(e.message));
  }, []);

  useEffect(() => {
    if (!slug) return;
    setRows(null);
    setErr(null);
    api.leaderboard(slug).then(setRows).catch((e) => setErr(e.message));
  }, [slug]);

  if (err && !challenges) return <div className="error">{err}</div>;
  if (!challenges) return <div className="muted">{t("loading")}</div>;

  return (
    <div>
      <h1 className="page-title">{t("leaderboardTitle")}</h1>
      <div className="panel row">
        <label className="muted">{t("challengeLabel")}</label>
        <select value={slug} onChange={(e) => setSlug(e.target.value)}>
          <option value="" disabled>
            {t("selectChallenge")}
          </option>
          {challenges.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.title}
            </option>
          ))}
        </select>
      </div>

      {err && <div className="error">{err}</div>}
      {!slug && <div className="muted">{t("pickChallenge")}</div>}
      {slug && rows && (
        <div className="panel">
          {rows.length === 0 ? (
            <p className="muted">{t("noSuccessful")}</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t("team")}</th>
                  <th>{t("user")}</th>
                  <th>{t("branch")}</th>
                  <th>{t("latency")}</th>
                  <th>{t("area")}</th>
                  <th>{t("freq")}</th>
                  <th>{t("acc")}</th>
                  <th>{t("finished")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.teamId}-${r.commitSha}`}>
                    <td>{r.rank}</td>
                    <td>{r.teamName}</td>
                    <td className="row">
                      <img src={r.avatarUrl} alt="" width={20} height={20} style={{ borderRadius: "50%" }} />
                      {r.login}
                    </td>
                    <td>{r.branch}</td>
                    <td>{r.latency}</td>
                    <td>{r.area}</td>
                    <td>{r.freq}</td>
                    <td>{r.accuracy}</td>
                    <td className="muted">{r.finishedAt ? new Date(r.finishedAt).toLocaleString() : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
