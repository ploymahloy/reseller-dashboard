import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";

import { Alert, Button, TextField } from "@/components";
import { useSession } from "@/auth/SessionGate";
import { login } from "@/auth/session";

export const LoginPage = () => {
  const navigate = useNavigate();
  const { setSession } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const session = await login(email, password);
      setSession(session);
      navigate("/acquisitions");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not log in.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-svh items-center justify-center bg-canvas p-4">
      <form className="flex w-full max-w-sm flex-col gap-4 rounded-lg bg-surface p-6" onSubmit={(event) => void onSubmit(event)}>
        <h1 className="text-heading text-fg">Log in</h1>
        {error ? <Alert variant="error">{error}</Alert> : null}
        <TextField
          label="Email"
          type="email"
          name="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <TextField
          label="Password"
          type="password"
          name="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <Button type="submit" loading={loading}>
          Log in
        </Button>
        <p className="text-body-sm text-fg-muted">
          Need an account?{" "}
          <Link className="text-fg underline" to="/register">
            Register
          </Link>
        </p>
      </form>
    </div>
  );
};
