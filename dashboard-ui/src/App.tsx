import { useCallback, useEffect, useState } from "react";
import { Loader } from "@/components/motion/loader";
import { getSession } from "@/lib/api";
import { DashboardView } from "@/views/dashboard";
import { LoginView } from "@/views/login";

type Session = "checking" | "in" | "out";

export default function App() {
  const [session, setSession] = useState<Session>("checking");

  useEffect(() => {
    getSession()
      .then((ok) => setSession(ok ? "in" : "out"))
      .catch(() => setSession("out"));
  }, []);

  const loggedOut = useCallback(() => setSession("out"), []);

  if (session === "checking") {
    return (
      <div className="grid min-h-dvh place-items-center bg-background">
        <Loader variant="dot-matrix" size={40} label="Carregando" />
      </div>
    );
  }
  if (session === "out") return <LoginView onLoggedIn={() => setSession("in")} />;
  return <DashboardView onLoggedOut={loggedOut} />;
}
