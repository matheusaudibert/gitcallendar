import { ArrowRight, Eye, EyeOff, Lock, User } from "lucide-react";
import { type FormEvent, useState } from "react";
import { type ButtonState, StatefulButton } from "@/components/motion/button/stateful";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/motion/card";
import { Input } from "@/components/motion/input";
import { login } from "@/lib/api";
import { Logo } from "@/views/logo";

export function LoginView({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [state, setState] = useState<ButtonState>("idle");
  const [error, setError] = useState<string>();

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(undefined);
    setState("loading");
    try {
      const result = await login(user, password);
      if (result.ok) {
        setState("success");
        setTimeout(onLoggedIn, 450);
      } else {
        setState("error");
        setError(result.error ?? "Usuário ou senha incorretos.");
        setTimeout(() => setState("idle"), 1400);
      }
    } catch {
      setState("error");
      setError("Não foi possível conectar. Tente de novo.");
      setTimeout(() => setState("idle"), 1400);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-background px-4">
      <form onSubmit={submit} className="w-full max-w-sm">
        <Card>
          <CardHeader>
            <CardTitle as="h2" className="flex items-center gap-2.5">
              <Logo />
              gitcalendar · consumo
            </CardTitle>
            <CardDescription>Entre para ver o uso da API.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-1">
            <Input
              label="Usuário"
              value={user}
              onChange={setUser}
              leftIcon={<User />}
              autoComplete="username"
              autoCapitalize="none"
              autoFocus
              required
              reserveErrorLine
            />
            <Input
              label="Senha"
              type={show ? "text" : "password"}
              value={password}
              onChange={setPassword}
              leftIcon={<Lock />}
              autoComplete="current-password"
              required
              error={error}
              reserveErrorLine
              rightIcon={
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  aria-label={show ? "Esconder senha" : "Mostrar senha"}
                  className="pointer-events-auto"
                >
                  {show ? <EyeOff /> : <Eye />}
                </button>
              }
            />
          </CardContent>
          <CardFooter className="flex-col items-stretch gap-3">
            <StatefulButton
              type="submit"
              state={state}
              className="w-full"
              loadingText="Entrando"
              successText="Pronto"
              errorText="Tente de novo"
              icon={<ArrowRight className="h-4 w-4" />}
            >
              Entrar
            </StatefulButton>
            <p className="text-center text-muted-foreground text-xs">Você continua conectado neste navegador por 1 ano.</p>
          </CardFooter>
        </Card>
      </form>
    </main>
  );
}
