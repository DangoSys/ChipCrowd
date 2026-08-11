import { useEffect, useState } from "react";
import { api, type Me } from "./api";

function isUnauthorized(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return msg === "unauthorized" || msg.includes("unauthorized");
}

export function useMe() {
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api
      .me()
      .then(setMe)
      .catch((e) => {
        if (isUnauthorized(e)) {
          setMe(null);
          return;
        }
        setErr(e instanceof Error ? e.message : String(e));
      });
  }, []);
  return { me, err };
}
