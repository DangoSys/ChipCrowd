import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type DesignCard, type Model } from "../api";
import { useI18n } from "../i18n";

function assertModels(rows: Model[]): void {
  if (!Array.isArray(rows)) throw new Error("GET /models must return array");
  for (const m of rows) {
    if (typeof m.slug !== "string" || !m.slug) throw new Error("model.slug invalid");
    if (typeof m.title !== "string") throw new Error("model.title invalid");
    if (typeof m.summary !== "string") throw new Error("model.summary invalid");
  }
}

function assertDesigns(rows: DesignCard[]): void {
  if (!Array.isArray(rows)) throw new Error("GET /home/designs must return array");
  for (const d of rows) {
    if (typeof d.challengeSlug !== "string" || !d.challengeSlug) {
      throw new Error("design.challengeSlug invalid");
    }
    if (typeof d.challengeTitle !== "string") throw new Error("design.challengeTitle invalid");
    if (typeof d.teamName !== "string") throw new Error("design.teamName invalid");
    if (typeof d.login !== "string") throw new Error("design.login invalid");
    if (typeof d.submissionId !== "string" || !d.submissionId) {
      throw new Error("design.submissionId invalid");
    }
    for (const key of ["latency", "area", "freq", "accuracy"] as const) {
      if (typeof d[key] !== "number" || !Number.isFinite(d[key])) {
        throw new Error(`design.${key} invalid`);
      }
    }
  }
}

export default function Catalog() {
  const { t } = useI18n();
  const [models, setModels] = useState<Model[] | null>(null);
  const [designs, setDesigns] = useState<DesignCard[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.models(), api.homeDesigns()])
      .then(([m, d]) => {
        assertModels(m);
        assertDesigns(d);
        setModels(m);
        setDesigns(d);
      })
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, []);

  return (
    <div>
      <h1 className="page-title">{t("navModels")}</h1>
      <p className="page-lead">{t("catalogLead")}</p>

      {err && <div className="error">{err}</div>}

      {!err && (
        <>
          <section className="home-catalog">
            <h2 className="home-section-title">{t("homeModelsTitle")}</h2>
            <p className="home-section-lead">{t("homeModelsLead")}</p>
            {!models ? (
              <p className="muted">{t("loading")}</p>
            ) : models.length === 0 ? (
              <p className="muted">{t("homeModelsEmpty")}</p>
            ) : (
              <div className="challenge-grid">
                {models.map((m) => (
                  <article className="challenge-card home-model-card" key={m.slug}>
                    <div className="challenge-card-body">
                      <h3 className="challenge-card-title">
                        <Link to={`/models/${m.slug}`}>{m.title}</Link>
                      </h3>
                      <p className="home-card-summary">{m.summary || m.slug}</p>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="home-catalog">
            <h2 className="home-section-title">{t("homeDesignsTitle")}</h2>
            <p className="home-section-lead">{t("homeDesignsLead")}</p>
            {!designs ? (
              <p className="muted">{t("loading")}</p>
            ) : designs.length === 0 ? (
              <p className="muted">{t("homeDesignsEmpty")}</p>
            ) : (
              <div className="challenge-grid">
                {designs.map((d) => (
                  <article className="challenge-card home-design-card" key={d.submissionId}>
                    <div className="challenge-card-body">
                      <h3 className="challenge-card-title">
                        <Link to={`/submissions/${d.submissionId}`}>{d.challengeTitle}</Link>
                      </h3>
                      <div className="preview-organizer">
                        <span>{t("team")}</span>
                        <span className="preview-organizer-name">{d.teamName}</span>
                        <span className="muted">·</span>
                        <span className="muted">{d.login}</span>
                      </div>
                      <div className="challenge-card-stats home-design-stats">
                        <div>
                          <div className="home-stat-label">{t("latency")}</div>
                          <div className="home-stat-value">{d.latency}</div>
                        </div>
                        <div>
                          <div className="home-stat-label">{t("area")}</div>
                          <div className="home-stat-value">{d.area}</div>
                        </div>
                        <div>
                          <div className="home-stat-label">{t("freq")}</div>
                          <div className="home-stat-value">{d.freq}</div>
                        </div>
                        <div>
                          <div className="home-stat-label">{t("acc")}</div>
                          <div className="home-stat-value">{d.accuracy}</div>
                        </div>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
