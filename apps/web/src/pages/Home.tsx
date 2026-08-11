import { Link } from "react-router-dom";
import { api } from "../api";
import { useI18n } from "../i18n";

export default function Home() {
  const { t } = useI18n();

  return (
    <>
      <section className="hero-home">
        <h1>
          {t("homeTitleLine1")}
          <br />
          {t("homeTitleLine2")}
        </h1>
        <p className="hero-lead">{t("homeLead")}</p>
        <div className="hero-actions">
          <Link className="btn-primary" to="/tasks">
            {t("browseChallenges")}
          </Link>
          <a className="btn-secondary" href={`${api.base}/auth/github`}>
            {t("loginGithub")}
          </a>
        </div>
      </section>

      <p className="section-label">{t("howItWorks")}</p>
      <div className="how-grid">
        <div>
          <h3>{t("homeStep1Title")}</h3>
          <p>{t("homeStep1Body")}</p>
        </div>
        <div>
          <h3>{t("homeStep2Title")}</h3>
          <p>{t("homeStep2Body")}</p>
        </div>
        <div>
          <h3>{t("homeStep3Title")}</h3>
          <p>{t("homeStep3Body")}</p>
        </div>
      </div>
    </>
  );
}
