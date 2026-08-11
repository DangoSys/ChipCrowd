import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, type Model } from "../api";
import { useI18n } from "../i18n";

function assertModel(m: Model): void {
  if (typeof m.slug !== "string" || !m.slug) throw new Error("model.slug invalid");
  if (typeof m.title !== "string") throw new Error("model.title invalid");
  if (typeof m.summary !== "string") throw new Error("model.summary invalid");
  if (m.specs === null || typeof m.specs !== "object" || Array.isArray(m.specs)) {
    throw new Error("model.specs invalid");
  }
  if (m.analysis !== null) {
    if (typeof m.analysis !== "object" || Array.isArray(m.analysis)) {
      throw new Error("model.analysis invalid");
    }
  }
}

export default function ModelDetail() {
  const { t } = useI18n();
  const { slug = "" } = useParams();
  const [model, setModel] = useState<Model | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setModel(null);
    setErr(null);
    api
      .model(slug)
      .then((m) => {
        assertModel(m);
        setModel(m);
      })
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [slug]);

  if (err) return <div className="error">{err}</div>;
  if (!model) return <div className="muted">{t("loading")}</div>;

  return (
    <div>
      <header className="masthead-challenge">
        <Link className="masthead-back" to="/">
          {t("backHome")}
        </Link>
        <div className="masthead-badges">
          {model.active ? (
            <span className="badge-success">{t("active")}</span>
          ) : (
            <span className="badge-closed">{t("completed")}</span>
          )}
          <span className="badge-time-left">
            <code>{model.slug}</code>
          </span>
        </div>
        <h1 className="masthead-title">{model.title}</h1>
        {model.summary ? <p className="masthead-paragraph">{model.summary}</p> : null}
      </header>

      <div className="panel">
        <h3>{t("modelSpecs")}</h3>
        <pre className="json-block">{JSON.stringify(model.specs, null, 2)}</pre>
      </div>

      {model.analysis !== null && (
        <div className="panel">
          <h3>{t("modelAnalysis")}</h3>
          <pre className="json-block">{JSON.stringify(model.analysis, null, 2)}</pre>
        </div>
      )}
    </div>
  );
}
