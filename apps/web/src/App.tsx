import { NavLink, Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { useEffect, useState } from "react";
import { api } from "./api";
import { useI18n } from "./i18n";
import { useMe } from "./useMe";
import Home from "./pages/Home";
import Challenges from "./pages/Challenges";
import ChallengeDetail from "./pages/ChallengeDetail";
import Submit from "./pages/Submit";
import SubmissionDetail from "./pages/SubmissionDetail";
import Leaderboard from "./pages/Leaderboard";
import Console from "./pages/Console";
import ModelDetail from "./pages/ModelDetail";
import Catalog from "./pages/Catalog";

function RedirectToTask() {
  const { slug = "" } = useParams();
  return <Navigate to={`/tasks/${slug}`} replace />;
}

function RedirectToTaskSubmit() {
  const { slug = "" } = useParams();
  return <Navigate to={`/tasks/${slug}/submit`} replace />;
}

export default function App() {
  const { me, err } = useMe();
  const { t, lang, setLang } = useI18n();
  const [logoutErr, setLogoutErr] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const loc = useLocation();
  const consolePage = loc.pathname.startsWith("/console");

  useEffect(() => {
    setMenuOpen(false);
  }, [loc.pathname]);

  async function logout() {
    setLogoutErr(null);
    try {
      await api.logout();
      window.location.href = "/";
    } catch (e) {
      setLogoutErr(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <>
      <header className="navbar" role="banner">
        <div className="container-center">
          <div className={menuOpen ? "navbar-content is-menu-open" : "navbar-content"}>
            <NavLink className="brand" to="/">
              Chip<em>Crowd</em>
            </NavLink>
            <button
              type="button"
              className="btn-menu"
              aria-expanded={menuOpen}
              aria-controls="primary-nav"
              aria-label={t("navMenu")}
              onClick={() => setMenuOpen((v) => !v)}
            >
              <span className="btn-menu-bars" aria-hidden="true" />
            </button>
            <nav
              id="primary-nav"
              className={menuOpen ? "navbar-navigation is-open" : "navbar-navigation"}
              aria-label="Primary"
            >
              <NavLink to="/tasks">{t("navChallenges")}</NavLink>
              <NavLink to="/models">{t("navModels")}</NavLink>
              <NavLink to="/leaderboard">{t("navLeaderboard")}</NavLink>
              {me && <NavLink to="/console">{t("navConsole")}</NavLink>}
            </nav>
            <div className="navbar-options">
              <div className="lang-switch" role="group" aria-label="language">
                <button
                  type="button"
                  className={lang === "en" ? "lang-opt active" : "lang-opt"}
                  onClick={() => setLang("en")}
                >
                  {t("langEn")}
                </button>
                <button
                  type="button"
                  className={lang === "zh" ? "lang-opt active" : "lang-opt"}
                  onClick={() => setLang("zh")}
                >
                  {t("langZh")}
                </button>
              </div>
              {me ? (
                <span className="user-chip">
                  <img src={me.avatarUrl} alt="" width={28} height={28} />
                  <span className="user-chip-login">{me.login}</span>
                  <button className="btn-ghost" type="button" onClick={logout}>
                    {t("logOut")}
                  </button>
                  {logoutErr && <span className="error">{logoutErr}</span>}
                </span>
              ) : (
                <>
                  <a className="btn-login" href={`${api.base}/auth/github`}>
                    {t("logIn")}
                  </a>
                  <a className="btn-primary" href={`${api.base}/auth/github`}>
                    {t("signUp")}
                  </a>
                </>
              )}
            </div>
          </div>
        </div>
      </header>
      <main className={consolePage ? "page page-console" : "page"}>
        {err && <div className="error">{err}</div>}
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/models" element={<Catalog />} />
          <Route path="/models/:slug" element={<ModelDetail />} />
          <Route path="/tasks" element={<Challenges />} />
          <Route path="/tasks/:slug" element={<ChallengeDetail />} />
          <Route path="/tasks/:slug/submit" element={<Submit />} />
          <Route path="/challenges" element={<Navigate to="/tasks" replace />} />
          <Route path="/challenges/:slug" element={<RedirectToTask />} />
          <Route path="/challenges/:slug/submit" element={<RedirectToTaskSubmit />} />
          <Route path="/submissions/:id" element={<SubmissionDetail />} />
          <Route path="/leaderboard" element={<Leaderboard />} />
          <Route path="/console" element={<Console />} />
        </Routes>
      </main>
      <footer className="footer">{t("footer")}</footer>
    </>
  );
}
