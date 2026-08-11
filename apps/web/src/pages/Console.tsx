import { useEffect, useState } from "react";
import {
  api,
  type AdminTeam,
  type Challenge,
  type Me,
  type Model,
  type Team,
  type TeamDetail,
} from "../api";
import { useI18n } from "../i18n";

type Tab = "teams" | "admin-users" | "admin-teams" | "admin-challenges" | "admin-models";

const emptyCh = {
  slug: "",
  title: "",
  descriptionMd: "",
  repo: "DangoSys/buckyball",
  processLib: "",
  maxArea: "",
  minFreq: "",
  minAccuracy: "",
  active: true,
  organizer: "",
  tagsText: "",
  imagesText: "",
  modelSlugs: [] as string[],
};

const emptyModel = {
  slug: "",
  title: "",
  summary: "",
  specsText: '{\n  "model_family": "",\n  "variant": "default",\n  "model_id": ""\n}',
  analysisText: "",
  active: true,
};

type EditDraft = {
  title: string;
  descriptionMd: string;
  repo: string;
  processLib: string;
  maxArea: string;
  minFreq: string;
  minAccuracy: string;
  active: boolean;
  organizer: string;
  tagsText: string;
  imagesText: string;
  modelSlugs: string[];
};

type ModelDraft = {
  title: string;
  summary: string;
  specsText: string;
  analysisText: string;
  active: boolean;
};

function parseTags(text: string): string[] {
  return text
    .split(/[,，\n]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function parseImageLines(text: string): string[] {
  return text
    .split("\n")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function parseOptNum(raw: string, field: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) throw new Error(`${field} must be a number or empty`);
  return n;
}

function parseJsonObject(raw: string, field: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`${field} must be valid JSON`);
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`${field} must be a JSON object`);
  }
  return parsed as Record<string, unknown>;
}

function parseAnalysisText(raw: string): Record<string, unknown> | null {
  const s = raw.trim();
  if (!s) return null;
  return parseJsonObject(s, "analysis");
}

function requireModelSlugs(slugs: string[]): string[] {
  if (slugs.length < 1) throw new Error("modelSlugs length must be >= 1");
  return slugs;
}

function draftFrom(c: Challenge): EditDraft {
  if (!Array.isArray(c.models)) throw new Error(`challenge.models missing: ${c.slug}`);
  return {
    title: c.title,
    descriptionMd: c.descriptionMd,
    repo: c.repo,
    processLib: c.processLib,
    maxArea: c.maxArea == null ? "" : String(c.maxArea),
    minFreq: c.minFreq == null ? "" : String(c.minFreq),
    minAccuracy: c.minAccuracy == null ? "" : String(c.minAccuracy),
    active: c.active,
    organizer: c.organizer ?? "",
    tagsText: (c.tags ?? []).join(", "),
    imagesText: c.images.join("\n"),
    modelSlugs: c.models.map((m) => m.slug),
  };
}

function modelDraftFrom(m: Model): ModelDraft {
  return {
    title: m.title,
    summary: m.summary,
    specsText: JSON.stringify(m.specs, null, 2),
    analysisText: m.analysis == null ? "" : JSON.stringify(m.analysis, null, 2),
    active: m.active,
  };
}

function ModelSlugChecks({
  models,
  selected,
  disabled,
  onChange,
  hint,
}: {
  models: Model[];
  selected: string[];
  disabled: boolean;
  onChange: (next: string[]) => void;
  hint: string;
}) {
  const active = models.filter((m) => m.active);
  const extras = selected.filter((s) => !active.some((m) => m.slug === s));
  const options = [
    ...active,
    ...extras.map((slug) => {
      const hit = models.find((m) => m.slug === slug);
      if (!hit) throw new Error(`selected model not in catalog: ${slug}`);
      return hit;
    }),
  ];

  function toggle(slug: string, on: boolean) {
    if (on) onChange([...selected, slug]);
    else onChange(selected.filter((s) => s !== slug));
  }

  return (
    <div className="console-field console-field-full">
      <span>{hint}</span>
      {options.length === 0 ? (
        <p className="muted">{hint}</p>
      ) : (
        <div className="console-check-grid">
          {options.map((m) => (
            <label className="console-check" key={m.slug} title={m.slug}>
              <input
                type="checkbox"
                checked={selected.includes(m.slug)}
                disabled={disabled}
                onChange={(e) => toggle(m.slug, e.target.checked)}
              />
              <span className="console-check-text">
                <span className="console-check-title">{m.title}</span>
                <span className="console-check-slug">{m.slug}</span>
              </span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Console() {
  const { t } = useI18n();
  const [me, setMe] = useState<Me | null>(null);
  const [teams, setTeams] = useState<Team[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("teams");
  const [name, setName] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<TeamDetail | null>(null);
  const [memberLogin, setMemberLogin] = useState("");

  const [adminTeams, setAdminTeams] = useState<AdminTeam[] | null>(null);
  const [challenges, setChallenges] = useState<Challenge[] | null>(null);
  const [adminModels, setAdminModels] = useState<Model[] | null>(null);
  const [roleLogin, setRoleLogin] = useState("");
  const [roleValue, setRoleValue] = useState<"user" | "admin">("user");
  const [newCh, setNewCh] = useState(emptyCh);
  const [editSlug, setEditSlug] = useState<string | null>(null);
  const [draft, setDraft] = useState<EditDraft | null>(null);
  const [newModel, setNewModel] = useState(emptyModel);
  const [editModelSlug, setEditModelSlug] = useState<string | null>(null);
  const [modelDraft, setModelDraft] = useState<ModelDraft | null>(null);

  async function loadMeAndTeams() {
    const [m, tm] = await Promise.all([api.me(), api.myTeams()]);
    setMe(m);
    setTeams(tm);
    return m;
  }

  async function loadAdmin(m: Me) {
    if (m.role !== "admin") {
      setAdminTeams(null);
      setChallenges(null);
      setAdminModels(null);
      return;
    }
    const [at, ch, md] = await Promise.all([
      api.adminTeams(),
      api.adminChallenges(),
      api.adminModels(),
    ]);
    setAdminTeams(at);
    setChallenges(ch);
    setAdminModels(md);
  }

  async function refresh() {
    const m = await loadMeAndTeams();
    await loadAdmin(m);
  }

  useEffect(() => {
    refresh().catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, []);

  async function openTeam(id: string) {
    setErr(null);
    setOpenId(id);
    setDetail(null);
    try {
      setDetail(await api.team(id));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  async function createTeam(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api.createTeam(name);
      window.location.reload();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
      setBusy(false);
    }
  }

  async function addMember(e: React.FormEvent) {
    e.preventDefault();
    if (!openId) throw new Error("no team selected");
    setBusy(true);
    setErr(null);
    try {
      await api.addMember(openId, memberLogin);
      setMemberLogin("");
      setDetail(await api.team(openId));
      await refresh();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setBusy(false);
    }
  }

  async function removeMember(login: string) {
    if (!openId) throw new Error("no team selected");
    setBusy(true);
    setErr(null);
    try {
      await api.removeMember(openId, login);
      setDetail(await api.team(openId));
      await refresh();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setBusy(false);
    }
  }

  async function deleteTeam(tm: AdminTeam) {
    const ok = window.confirm(`${t("confirmDeleteTeam")} (${tm.name})`);
    if (!ok) return;
    setBusy(true);
    setErr(null);
    try {
      await api.deleteTeam(tm.id);
      if (openId === tm.id) {
        setOpenId(null);
        setDetail(null);
      }
      await refresh();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setBusy(false);
    }
  }

  async function setRole(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api.setUserRole(roleLogin, roleValue);
      setRoleLogin("");
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(c: Challenge) {
    setBusy(true);
    setErr(null);
    try {
      if (!Array.isArray(c.models) || c.models.length < 1) {
        throw new Error(`challenge.models required to patch: ${c.slug}`);
      }
      await api.patchChallenge({
        slug: c.slug,
        active: !c.active,
        modelSlugs: c.models.map((m) => m.slug),
      });
      setChallenges(await api.adminChallenges());
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setBusy(false);
    }
  }

  async function deleteTask(c: Challenge) {
    const ok = window.confirm(`${t("confirmDeleteTask")} (${c.slug})`);
    if (!ok) return;
    setBusy(true);
    setErr(null);
    try {
      await api.deleteChallenge(c.slug);
      if (editSlug === c.slug) cancelEdit();
      setChallenges(await api.adminChallenges());
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setBusy(false);
    }
  }

  function startEdit(c: Challenge) {
    setEditSlug(c.slug);
    setDraft(draftFrom(c));
  }

  function cancelEdit() {
    setEditSlug(null);
    setDraft(null);
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editSlug || !draft) throw new Error("no edit draft");
    setBusy(true);
    setErr(null);
    try {
      await api.patchChallenge({
        slug: editSlug,
        title: draft.title,
        descriptionMd: draft.descriptionMd,
        repo: draft.repo,
        processLib: draft.processLib,
        maxArea: parseOptNum(draft.maxArea, "maxArea"),
        minFreq: parseOptNum(draft.minFreq, "minFreq"),
        minAccuracy: parseOptNum(draft.minAccuracy, "minAccuracy"),
        active: draft.active,
        organizer: draft.organizer,
        tags: parseTags(draft.tagsText),
        images: parseImageLines(draft.imagesText),
        modelSlugs: requireModelSlugs(draft.modelSlugs),
      });
      setChallenges(await api.adminChallenges());
      cancelEdit();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setBusy(false);
    }
  }

  async function createChallenge(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const { imagesText, tagsText, organizer, maxArea, minFreq, minAccuracy, modelSlugs, ...rest } =
        newCh;
      await api.createChallenge({
        ...rest,
        maxArea: parseOptNum(maxArea, "maxArea"),
        minFreq: parseOptNum(minFreq, "minFreq"),
        minAccuracy: parseOptNum(minAccuracy, "minAccuracy"),
        organizer: organizer.trim() || undefined,
        tags: parseTags(tagsText),
        images: parseImageLines(imagesText),
        modelSlugs: requireModelSlugs(modelSlugs),
      });
      setNewCh(emptyCh);
      setChallenges(await api.adminChallenges());
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setBusy(false);
    }
  }

  function startEditModel(m: Model) {
    setEditModelSlug(m.slug);
    setModelDraft(modelDraftFrom(m));
  }

  function cancelEditModel() {
    setEditModelSlug(null);
    setModelDraft(null);
  }

  async function saveModel(e: React.FormEvent) {
    e.preventDefault();
    if (!editModelSlug || !modelDraft) throw new Error("no model draft");
    setBusy(true);
    setErr(null);
    try {
      await api.patchModel(editModelSlug, {
        title: modelDraft.title,
        summary: modelDraft.summary,
        specs: parseJsonObject(modelDraft.specsText, "specs"),
        analysis: parseAnalysisText(modelDraft.analysisText),
        active: modelDraft.active,
      });
      setAdminModels(await api.adminModels());
      cancelEditModel();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setBusy(false);
    }
  }

  async function createModel(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api.createModel({
        slug: newModel.slug,
        title: newModel.title,
        summary: newModel.summary,
        specs: parseJsonObject(newModel.specsText, "specs"),
        analysis: parseAnalysisText(newModel.analysisText),
        active: newModel.active,
      });
      setNewModel(emptyModel);
      setAdminModels(await api.adminModels());
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setBusy(false);
    }
  }

  async function toggleModelActive(m: Model) {
    setBusy(true);
    setErr(null);
    try {
      await api.patchModel(m.slug, { active: !m.active });
      setAdminModels(await api.adminModels());
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setBusy(false);
    }
  }

  async function deleteModel(m: Model) {
    const ok = window.confirm(`${t("confirmDeleteModel")} (${m.slug})`);
    if (!ok) return;
    setBusy(true);
    setErr(null);
    try {
      await api.deleteModel(m.slug);
      if (editModelSlug === m.slug) cancelEditModel();
      setAdminModels(await api.adminModels());
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setBusy(false);
    }
  }

  if (!me || !teams) {
    return (
      <div className="page-console">
        <h1 className="page-title">{t("consoleTitle")}</h1>
        {err ? <div className="error">{err}</div> : <div className="muted">{t("loading")}</div>}
      </div>
    );
  }

  const canManage = (tm: Team) =>
    me.role === "admin" || tm.isCaptain === true || tm.captainUserId === me.id;

  const isAdmin = me.role === "admin";

  return (
    <div className="page-console">
      {err && <div className="error">{err}</div>}

      <div className="console-shell">
        <aside className="console-nav" aria-label="Console">
          <div className="console-nav-brand">
            <div className="console-nav-title">{t("consoleTitle")}</div>
            <div className="console-nav-user">
              <img src={me.avatarUrl} alt="" width={28} height={28} />
              <div>
                <div className="console-nav-login">{me.login}</div>
                <div className="console-nav-role">{me.role}</div>
              </div>
            </div>
          </div>

          <div className="console-nav-label">{t("workspace")}</div>
          <button
            type="button"
            className={tab === "teams" ? "console-nav-item active" : "console-nav-item"}
            onClick={() => setTab("teams")}
          >
            {t("myTeams")}
          </button>
          {isAdmin && (
            <>
              <div className="console-nav-label">{t("admin")}</div>
              <button
                type="button"
                className={tab === "admin-users" ? "console-nav-item active" : "console-nav-item"}
                onClick={() => setTab("admin-users")}
              >
                {t("users")}
              </button>
              <button
                type="button"
                className={tab === "admin-teams" ? "console-nav-item active" : "console-nav-item"}
                onClick={() => setTab("admin-teams")}
              >
                {t("allTeams")}
              </button>
              <button
                type="button"
                className={
                  tab === "admin-challenges" ? "console-nav-item active" : "console-nav-item"
                }
                onClick={() => setTab("admin-challenges")}
              >
                {t("navChallenges")}
              </button>
              <button
                type="button"
                className={tab === "admin-models" ? "console-nav-item active" : "console-nav-item"}
                onClick={() => setTab("admin-models")}
              >
                {t("boundModels")}
              </button>
            </>
          )}
        </aside>

        <div className="console-main">
          {tab === "teams" && (
            <>
              <header className="console-pane-head">
                <h2 className="console-pane-title">{t("myTeams")}</h2>
              </header>

              <section className="console-card">
                <form className="console-inline-form" onSubmit={createTeam}>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t("newTeamName")}
                    disabled={busy}
                  />
                  <button type="submit" disabled={busy || !name.trim()}>
                    {t("createTeam")}
                  </button>
                </form>
              </section>

              {teams.length === 0 ? (
                <p className="muted console-empty">{t("noTeamsYet")}</p>
              ) : (
                <div className="console-stack">
                  {teams.map((tm) => (
                    <article
                      key={tm.id}
                      className={
                        openId === tm.id ? "console-card console-card-active" : "console-card"
                      }
                    >
                      <div className="console-card-row">
                        <div>
                          <div className="console-card-title">{tm.name}</div>
                          <div className="console-card-meta">
                            <code>{tm.slug}</code>
                            {tm.isCaptain ? (
                              <span className="badge-success">{t("captain")}</span>
                            ) : null}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn-outline"
                          disabled={busy}
                          onClick={() => openTeam(tm.id)}
                        >
                          {openId === tm.id ? t("refresh") : t("members")}
                        </button>
                      </div>

                      {openId === tm.id && detail && detail.id === tm.id && (
                        <div className="console-card-body">
                          <ul className="console-member-list">
                            {detail.members.map((m) => (
                              <li key={m.userId}>
                                <span className="console-member">
                                  <img src={m.avatarUrl} alt="" width={24} height={24} />
                                  {m.login}
                                  {m.isCaptain ? (
                                    <span className="badge-success">{t("captain")}</span>
                                  ) : null}
                                </span>
                                {canManage(detail) && !m.isCaptain && (
                                  <button
                                    type="button"
                                    className="btn-outline btn-danger"
                                    disabled={busy}
                                    onClick={() => removeMember(m.login)}
                                  >
                                    {t("remove")}
                                  </button>
                                )}
                              </li>
                            ))}
                          </ul>
                          {canManage(detail) && (
                            <form className="console-inline-form" onSubmit={addMember}>
                              <input
                                value={memberLogin}
                                onChange={(e) => setMemberLogin(e.target.value)}
                                placeholder={t("githubLogin")}
                                disabled={busy}
                              />
                              <button type="submit" disabled={busy || !memberLogin.trim()}>
                                {t("addMember")}
                              </button>
                            </form>
                          )}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === "admin-users" && isAdmin && (
            <>
              <header className="console-pane-head">
                <h2 className="console-pane-title">{t("users")}</h2>
                <p className="console-pane-lead">{t("setRoleHint")}</p>
              </header>
              <section className="console-card">
                <form className="console-inline-form" onSubmit={setRole}>
                  <input
                    value={roleLogin}
                    onChange={(e) => setRoleLogin(e.target.value)}
                    placeholder={t("githubLogin")}
                    disabled={busy}
                  />
                  <select
                    value={roleValue}
                    onChange={(e) => setRoleValue(e.target.value as "user" | "admin")}
                    disabled={busy}
                  >
                    <option value="user">{t("roleUser")}</option>
                    <option value="admin">{t("roleAdmin")}</option>
                  </select>
                  <button type="submit" disabled={busy || !roleLogin.trim()}>
                    {t("setRole")}
                  </button>
                </form>
              </section>
            </>
          )}

          {tab === "admin-teams" && isAdmin && (
            <>
              <header className="console-pane-head">
                <h2 className="console-pane-title">{t("allTeams")}</h2>
              </header>
              <section className="console-card console-card-flush">
                {!adminTeams ? (
                  <p className="muted console-empty">{t("loading")}</p>
                ) : adminTeams.length === 0 ? (
                  <p className="muted console-empty">{t("noTeams")}</p>
                ) : (
                  <table className="console-table">
                    <thead>
                      <tr>
                        <th>{t("name")}</th>
                        <th>{t("slug")}</th>
                        <th>{t("captainCol")}</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {adminTeams.map((tm) => (
                        <tr key={tm.id}>
                          <td>{tm.name}</td>
                          <td>
                            <code>{tm.slug}</code>
                          </td>
                          <td>{tm.captainLogin}</td>
                          <td className="console-table-actions">
                            <button
                              type="button"
                              className="btn-outline btn-danger"
                              disabled={busy}
                              onClick={() => deleteTeam(tm)}
                            >
                              {t("deleteTeam")}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>
            </>
          )}

          {tab === "admin-challenges" && isAdmin && (
            <>
              <header className="console-pane-head">
                <h2 className="console-pane-title">{t("navChallenges")}</h2>
              </header>

              {!challenges || !adminModels ? (
                <p className="muted">{t("loading")}</p>
              ) : challenges.length === 0 ? (
                <p className="muted console-empty">{t("challengesEmpty")}</p>
              ) : (
                <div className="console-stack">
                  {challenges.map((c) => {
                    const open = editSlug === c.slug && draft !== null;
                    return (
                      <article key={c.slug} className="console-card">
                        <div className="console-card-row">
                          <div>
                            <div className="console-card-title">{c.title}</div>
                            <div className="console-card-meta">
                              <code>{c.slug}</code>
                              {c.active ? (
                                <span className="badge-success">{t("active")}</span>
                              ) : (
                                <span className="badge-closed">{t("completed")}</span>
                              )}
                              <span className="muted">
                                {c.images.length} {t("images").toLowerCase()}
                              </span>
                              {!Array.isArray(c.models) ? (
                                <span className="error">models missing</span>
                              ) : (
                                <span className="muted">
                                  {c.models.length} {t("boundModels").toLowerCase()}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="console-card-actions">
                            <button
                              type="button"
                              className="btn-outline"
                              disabled={busy}
                              onClick={() => (open ? cancelEdit() : startEdit(c))}
                            >
                              {open ? t("cancelEdit") : t("editTask")}
                            </button>
                            <button
                              type="button"
                              className={c.active ? "btn-outline btn-danger" : undefined}
                              disabled={busy}
                              onClick={() => toggleActive(c)}
                            >
                              {c.active ? t("deactivate") : t("activate")}
                            </button>
                            <button
                              type="button"
                              className="btn-outline btn-danger"
                              disabled={busy}
                              onClick={() => deleteTask(c)}
                            >
                              {t("deleteTask")}
                            </button>
                          </div>
                        </div>

                        {open && draft && (
                          <div className="console-card-body">
                            <form className="console-form" onSubmit={saveEdit}>
                              <label className="console-field">
                                <span>{t("fieldTitle")}</span>
                                <input
                                  value={draft.title}
                                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                                  disabled={busy}
                                  required
                                />
                              </label>
                              <label className="console-field">
                                <span>{t("fieldRepo")}</span>
                                <input
                                  value={draft.repo}
                                  onChange={(e) => setDraft({ ...draft, repo: e.target.value })}
                                  disabled={busy}
                                  required
                                />
                              </label>
                              <label className="console-field">
                                <span>{t("fieldProcess")}</span>
                                <input
                                  value={draft.processLib}
                                  onChange={(e) =>
                                    setDraft({ ...draft, processLib: e.target.value })
                                  }
                                  disabled={busy}
                                  required
                                />
                              </label>
                              <label className="console-field">
                                <span>{t("fieldMaxArea")}</span>
                                <input
                                  value={draft.maxArea}
                                  onChange={(e) => setDraft({ ...draft, maxArea: e.target.value })}
                                  placeholder={t("limitsHint")}
                                  disabled={busy}
                                />
                              </label>
                              <label className="console-field">
                                <span>{t("fieldMinFreq")}</span>
                                <input
                                  value={draft.minFreq}
                                  onChange={(e) => setDraft({ ...draft, minFreq: e.target.value })}
                                  placeholder={t("limitsHint")}
                                  disabled={busy}
                                />
                              </label>
                              <label className="console-field">
                                <span>{t("fieldMinAccuracy")}</span>
                                <input
                                  value={draft.minAccuracy}
                                  onChange={(e) =>
                                    setDraft({ ...draft, minAccuracy: e.target.value })
                                  }
                                  placeholder={t("limitsHint")}
                                  disabled={busy}
                                />
                              </label>
                              <label className="console-field">
                                <span>{t("fieldOrganizer")}</span>
                                <input
                                  value={draft.organizer}
                                  onChange={(e) =>
                                    setDraft({ ...draft, organizer: e.target.value })
                                  }
                                  disabled={busy}
                                />
                              </label>
                              <label className="console-field console-field-full">
                                <span>{t("fieldTags")}</span>
                                <input
                                  value={draft.tagsText}
                                  onChange={(e) => setDraft({ ...draft, tagsText: e.target.value })}
                                  placeholder={t("tagsHint")}
                                  disabled={busy}
                                />
                              </label>
                              <label className="console-field console-field-full">
                                <span>{t("fieldDescription")}</span>
                                <textarea
                                  value={draft.descriptionMd}
                                  onChange={(e) =>
                                    setDraft({ ...draft, descriptionMd: e.target.value })
                                  }
                                  placeholder={t("descriptionHint")}
                                  disabled={busy}
                                  required
                                  rows={4}
                                  className="console-textarea"
                                />
                              </label>
                              <label className="console-field console-field-full">
                                <span>{t("images")}</span>
                                <textarea
                                  value={draft.imagesText}
                                  onChange={(e) =>
                                    setDraft({ ...draft, imagesText: e.target.value })
                                  }
                                  placeholder={t("imagesHint")}
                                  disabled={busy}
                                  rows={3}
                                  className="console-textarea"
                                />
                              </label>
                              <ModelSlugChecks
                                models={adminModels}
                                selected={draft.modelSlugs}
                                disabled={busy}
                                hint={t("fieldModels")}
                                onChange={(modelSlugs) => setDraft({ ...draft, modelSlugs })}
                              />
                              <div className="console-form-footer console-field-full">
                                <label className="console-check">
                                  <input
                                    type="checkbox"
                                    checked={draft.active}
                                    onChange={(e) =>
                                      setDraft({ ...draft, active: e.target.checked })
                                    }
                                    disabled={busy}
                                  />
                                  {t("active")}
                                </label>
                                <div className="console-card-actions">
                                  <button
                                    type="button"
                                    className="btn-outline"
                                    disabled={busy}
                                    onClick={cancelEdit}
                                  >
                                    {t("cancelEdit")}
                                  </button>
                                  <button type="submit" disabled={busy}>
                                    {t("saveTask")}
                                  </button>
                                </div>
                              </div>
                            </form>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}

              {adminModels && (
                <section className="console-card console-create">
                  <h3 className="console-section-title">{t("createChallenge")}</h3>
                  <form className="console-form" onSubmit={createChallenge}>
                    <label className="console-field">
                      <span>{t("fieldSlug")}</span>
                      <input
                        value={newCh.slug}
                        onChange={(e) => setNewCh({ ...newCh, slug: e.target.value })}
                        disabled={busy}
                        required
                      />
                    </label>
                    <label className="console-field">
                      <span>{t("fieldTitle")}</span>
                      <input
                        value={newCh.title}
                        onChange={(e) => setNewCh({ ...newCh, title: e.target.value })}
                        disabled={busy}
                        required
                      />
                    </label>
                    <label className="console-field">
                      <span>{t("fieldRepo")}</span>
                      <input
                        value={newCh.repo}
                        onChange={(e) => setNewCh({ ...newCh, repo: e.target.value })}
                        disabled={busy}
                        required
                      />
                    </label>
                    <label className="console-field">
                      <span>{t("fieldProcess")}</span>
                      <input
                        value={newCh.processLib}
                        onChange={(e) => setNewCh({ ...newCh, processLib: e.target.value })}
                        disabled={busy}
                        required
                      />
                    </label>
                    <label className="console-field">
                      <span>{t("fieldMaxArea")}</span>
                      <input
                        value={newCh.maxArea}
                        onChange={(e) => setNewCh({ ...newCh, maxArea: e.target.value })}
                        placeholder={t("limitsHint")}
                        disabled={busy}
                      />
                    </label>
                    <label className="console-field">
                      <span>{t("fieldMinFreq")}</span>
                      <input
                        value={newCh.minFreq}
                        onChange={(e) => setNewCh({ ...newCh, minFreq: e.target.value })}
                        placeholder={t("limitsHint")}
                        disabled={busy}
                      />
                    </label>
                    <label className="console-field">
                      <span>{t("fieldMinAccuracy")}</span>
                      <input
                        value={newCh.minAccuracy}
                        onChange={(e) => setNewCh({ ...newCh, minAccuracy: e.target.value })}
                        placeholder={t("limitsHint")}
                        disabled={busy}
                      />
                    </label>
                    <label className="console-field">
                      <span>{t("fieldOrganizer")}</span>
                      <input
                        value={newCh.organizer}
                        onChange={(e) => setNewCh({ ...newCh, organizer: e.target.value })}
                        disabled={busy}
                      />
                    </label>
                    <label className="console-field">
                      <span>{t("fieldTags")}</span>
                      <input
                        value={newCh.tagsText}
                        onChange={(e) => setNewCh({ ...newCh, tagsText: e.target.value })}
                        placeholder={t("tagsHint")}
                        disabled={busy}
                      />
                    </label>
                    <label className="console-field console-field-full">
                      <span>{t("fieldDescription")}</span>
                      <textarea
                        value={newCh.descriptionMd}
                        onChange={(e) => setNewCh({ ...newCh, descriptionMd: e.target.value })}
                        placeholder={t("descriptionHint")}
                        disabled={busy}
                        required
                        rows={4}
                        className="console-textarea"
                      />
                    </label>
                    <label className="console-field console-field-full">
                      <span>{t("images")}</span>
                      <textarea
                        value={newCh.imagesText}
                        onChange={(e) => setNewCh({ ...newCh, imagesText: e.target.value })}
                        placeholder={t("imagesHint")}
                        disabled={busy}
                        rows={3}
                        className="console-textarea"
                      />
                    </label>
                    <ModelSlugChecks
                      models={adminModels}
                      selected={newCh.modelSlugs}
                      disabled={busy}
                      hint={t("fieldModels")}
                      onChange={(modelSlugs) => setNewCh({ ...newCh, modelSlugs })}
                    />
                    <div className="console-form-footer console-field-full">
                      <label className="console-check">
                        <input
                          type="checkbox"
                          checked={newCh.active}
                          onChange={(e) => setNewCh({ ...newCh, active: e.target.checked })}
                          disabled={busy}
                        />
                        {t("active")}
                      </label>
                      <button type="submit" disabled={busy}>
                        {t("create")}
                      </button>
                    </div>
                  </form>
                </section>
              )}
            </>
          )}

          {tab === "admin-models" && isAdmin && (
            <>
              <header className="console-pane-head">
                <h2 className="console-pane-title">{t("boundModels")}</h2>
              </header>

              {!adminModels ? (
                <p className="muted">{t("loading")}</p>
              ) : adminModels.length === 0 ? (
                <p className="muted console-empty">{t("modelsEmpty")}</p>
              ) : (
                <div className="console-stack">
                  {adminModels.map((m) => {
                    const open = editModelSlug === m.slug && modelDraft !== null;
                    return (
                      <article key={m.slug} className="console-card">
                        <div className="console-card-row">
                          <div>
                            <div className="console-card-title">{m.title}</div>
                            <div className="console-card-meta">
                              <code>{m.slug}</code>
                              {m.active ? (
                                <span className="badge-success">{t("active")}</span>
                              ) : (
                                <span className="badge-closed">{t("completed")}</span>
                              )}
                            </div>
                            {m.summary ? <p className="muted">{m.summary}</p> : null}
                          </div>
                          <div className="console-card-actions">
                            <button
                              type="button"
                              className="btn-outline"
                              disabled={busy}
                              onClick={() => (open ? cancelEditModel() : startEditModel(m))}
                            >
                              {open ? t("cancelEdit") : t("editModel")}
                            </button>
                            <button
                              type="button"
                              className={m.active ? "btn-outline btn-danger" : undefined}
                              disabled={busy}
                              onClick={() => toggleModelActive(m)}
                            >
                              {m.active ? t("deactivate") : t("activate")}
                            </button>
                            <button
                              type="button"
                              className="btn-outline btn-danger"
                              disabled={busy}
                              onClick={() => deleteModel(m)}
                            >
                              {t("deleteModel")}
                            </button>
                          </div>
                        </div>

                        {open && modelDraft && (
                          <div className="console-card-body">
                            <form className="console-form" onSubmit={saveModel}>
                              <label className="console-field">
                                <span>{t("fieldTitle")}</span>
                                <input
                                  value={modelDraft.title}
                                  onChange={(e) =>
                                    setModelDraft({ ...modelDraft, title: e.target.value })
                                  }
                                  disabled={busy}
                                  required
                                />
                              </label>
                              <label className="console-field console-field-full">
                                <span>{t("fieldSummary")}</span>
                                <input
                                  value={modelDraft.summary}
                                  onChange={(e) =>
                                    setModelDraft({ ...modelDraft, summary: e.target.value })
                                  }
                                  disabled={busy}
                                />
                              </label>
                              <label className="console-field console-field-full">
                                <span>{t("fieldSpecs")}</span>
                                <textarea
                                  value={modelDraft.specsText}
                                  onChange={(e) =>
                                    setModelDraft({ ...modelDraft, specsText: e.target.value })
                                  }
                                  placeholder={t("specsHint")}
                                  disabled={busy}
                                  required
                                  rows={8}
                                  className="console-textarea"
                                />
                              </label>
                              <label className="console-field console-field-full">
                                <span>{t("fieldAnalysis")}</span>
                                <textarea
                                  value={modelDraft.analysisText}
                                  onChange={(e) =>
                                    setModelDraft({ ...modelDraft, analysisText: e.target.value })
                                  }
                                  placeholder={t("analysisHint")}
                                  disabled={busy}
                                  rows={6}
                                  className="console-textarea"
                                />
                              </label>
                              <div className="console-form-footer console-field-full">
                                <label className="console-check">
                                  <input
                                    type="checkbox"
                                    checked={modelDraft.active}
                                    onChange={(e) =>
                                      setModelDraft({ ...modelDraft, active: e.target.checked })
                                    }
                                    disabled={busy}
                                  />
                                  {t("active")}
                                </label>
                                <div className="console-card-actions">
                                  <button
                                    type="button"
                                    className="btn-outline"
                                    disabled={busy}
                                    onClick={cancelEditModel}
                                  >
                                    {t("cancelEdit")}
                                  </button>
                                  <button type="submit" disabled={busy}>
                                    {t("saveModel")}
                                  </button>
                                </div>
                              </div>
                            </form>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}

              <section className="console-card console-create">
                <h3 className="console-section-title">{t("createModel")}</h3>
                <form className="console-form" onSubmit={createModel}>
                  <label className="console-field">
                    <span>{t("fieldSlug")}</span>
                    <input
                      value={newModel.slug}
                      onChange={(e) => setNewModel({ ...newModel, slug: e.target.value })}
                      disabled={busy}
                      required
                    />
                  </label>
                  <label className="console-field">
                    <span>{t("fieldTitle")}</span>
                    <input
                      value={newModel.title}
                      onChange={(e) => setNewModel({ ...newModel, title: e.target.value })}
                      disabled={busy}
                      required
                    />
                  </label>
                  <label className="console-field console-field-full">
                    <span>{t("fieldSummary")}</span>
                    <input
                      value={newModel.summary}
                      onChange={(e) => setNewModel({ ...newModel, summary: e.target.value })}
                      disabled={busy}
                    />
                  </label>
                  <label className="console-field console-field-full">
                    <span>{t("fieldSpecs")}</span>
                    <textarea
                      value={newModel.specsText}
                      onChange={(e) => setNewModel({ ...newModel, specsText: e.target.value })}
                      placeholder={t("specsHint")}
                      disabled={busy}
                      required
                      rows={8}
                      className="console-textarea"
                    />
                  </label>
                  <label className="console-field console-field-full">
                    <span>{t("fieldAnalysis")}</span>
                    <textarea
                      value={newModel.analysisText}
                      onChange={(e) => setNewModel({ ...newModel, analysisText: e.target.value })}
                      placeholder={t("analysisHint")}
                      disabled={busy}
                      rows={6}
                      className="console-textarea"
                    />
                  </label>
                  <div className="console-form-footer console-field-full">
                    <label className="console-check">
                      <input
                        type="checkbox"
                        checked={newModel.active}
                        onChange={(e) => setNewModel({ ...newModel, active: e.target.checked })}
                        disabled={busy}
                      />
                      {t("active")}
                    </label>
                    <button type="submit" disabled={busy}>
                      {t("create")}
                    </button>
                  </div>
                </form>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
