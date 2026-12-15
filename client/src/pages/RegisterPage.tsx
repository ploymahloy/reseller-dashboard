import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";

import { Alert, Button, TextField } from "@/components";
import { useSession } from "@/auth/SessionGate";
import { login, registerAccount } from "@/auth/session";

export const RegisterPage = () => {
  const navigate = useNavigate();
  const { setSession } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await registerAccount(email, password, businessName);
      const session = await login(email, password);
      setSession(session);
      navigate("/acquisitions");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create the account.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-svh items-center justify-center bg-canvas p-4">
      <form className="flex w-full max-w-sm flex-col gap-4 rounded-lg bg-surface p-6" onSubmit={(event) => void onSubmit(event)}>
        <h1 className="text-heading text-fg">Register</h1>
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
          autoComplete="new-password"
          required
          minLength={8}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <TextField
          label="Business name"
          name="business_name"
          autoComplete="organization"
          required
          value={businessName}
          onChange={(event) => setBusinessName(event.target.value)}
        />
        <Button type="submit" loading={loading}>
          Register
        </Button>
        <p className="text-body-sm text-fg-muted">
          Already have an account?{" "}
          <Link className="text-fg underline" to="/login">
            Log in
          </Link>
        </p>
      </form>
    </div>
  );
};
