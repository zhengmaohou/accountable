import { useRef, useState, type SubmitEvent } from "react";

import { signIn, signInAs, teammates, useSignIn, type SignInResult } from "../lib/signIn";
import { Field } from "./Field";

const PROBLEMS: Record<Exclude<SignInResult, "ok">, string> = {
  wrong: "That email and password don't match.",
  unreachable: "Can't reach the sign-in service. Check your internet connection and try again.",
};

function Problem({ children }: { children: string }) {
  return (
    <p role="alert" className="text-[13px] leading-[18px] text-raspberry-text">
      {children}
    </p>
  );
}

function PasswordForm() {
  const { notice } = useSignIn();
  const [result, setResult] = useState<SignInResult | null>(null);
  const [pending, setPending] = useState(false);
  const sending = useRef(false);
  const email = useRef<HTMLInputElement>(null);
  const password = useRef<HTMLInputElement>(null);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    // The button only disables once the page redraws, which a quick second press can beat.
    if (sending.current) return;
    sending.current = true;
    setPending(true);
    try {
      const answer = await signIn(email.current!.value, password.current!.value);
      setResult(answer);
      if (answer === "wrong") {
        password.current!.value = "";
        password.current!.focus();
      }
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  const problem = result === null || result === "ok" ? notice : PROBLEMS[result];
  return (
    <form noValidate onSubmit={submit} className="mt-4 flex flex-col gap-3.5">
      <Field label="Email" htmlFor="sign-in-email">
        <input ref={email} id="sign-in-email" type="email" autoComplete="username" className="input" />
      </Field>
      <Field label="Password" htmlFor="sign-in-password">
        <input ref={password} id="sign-in-password" type="password" autoComplete="current-password" className="input" />
      </Field>
      {problem && <Problem>{problem}</Problem>}
      <button type="submit" className="btn btn-primary mt-2" disabled={pending}>
        Sign in
      </button>
    </form>
  );
}

function initialsOf(name: string) {
  const words = name.split(" ");
  return words[0][0] + words[words.length - 1][0];
}

function TeammateList() {
  const { notice } = useSignIn();
  return (
    <>
      <p className="mt-2 text-muted">
        Choose a teammate. They're made up, and this copy keeps its data on this computer.
      </p>
      <div className="mt-4 flex flex-col gap-2">
        {teammates.map(({ id, name }) => (
          <button
            key={id}
            type="button"
            className="flex h-12 items-center gap-3 rounded-control bg-page px-3 font-semibold"
            onClick={() => signInAs(id)}
          >
            <span
              aria-hidden="true"
              className="grid size-8 flex-none place-items-center rounded-full bg-ink text-[13px] leading-[18px] text-on-won"
            >
              {initialsOf(name)}
            </span>
            {name}
          </button>
        ))}
      </div>
      {notice && (
        <div className="mt-3.5">
          <Problem>{notice}</Problem>
        </div>
      )}
    </>
  );
}

/** Everything there is to see when signed out, at every address. */
export function SignIn() {
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <div className="panel w-full max-w-[400px] p-6">
        <div className="text-[19px] leading-6 font-semibold">Accountable</div>
        <h1 className="mt-4">Sign in</h1>
        {import.meta.env.DEV ? <TeammateList /> : <PasswordForm />}
      </div>
    </main>
  );
}
