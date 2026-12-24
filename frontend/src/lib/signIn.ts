import { createClient, isAuthApiError, isAuthRetryableFetchError } from "@supabase/supabase-js";
import { useSyncExternalStore } from "react";

import madeUpTeammates from "../../../shared/teammates.json";

export type SignInState = {
  /** Checking is while the sign-in saved in this browser is being read. */
  status: "checking" | "signedOut" | "signedIn";
  /** What to tell someone who didn't choose to sign out. */
  notice: string | null;
};
export type SignInResult = "ok" | "wrong" | "unreachable";
export type Teammate = { id: string; email: string; name: string };

type Service = {
  signIn: (email: string, password: string) => Promise<SignInResult>;
  /** Null when signed out. Rejects if a token has run out and there's no connection to renew it. */
  accessToken: () => Promise<string | null>;
  forget: () => Promise<void>;
};

const SIGN_IN_AGAIN = "You've been signed out. Sign in again.";
const SUPABASE_KEY = "accountable-sign-in";
const TEAMMATE_KEY = "accountable-teammate";
// Supabase's library keeps trying for longer than anyone should look at a blank page.
const WAIT_MS = 5_000;

let state: SignInState = { status: "checking", notice: null };
const listeners = new Set<() => void>();

function show(status: SignInState["status"], notice: string | null = null) {
  if (status === state.status && notice === state.notice) return;
  state = { status, notice };
  listeners.forEach((listener) => listener());
}

/** The sign-in ended in another tab, or because it's no longer accepted. */
function endedElsewhere() {
  if (state.status !== "signedOut") show("signedOut", SIGN_IN_AGAIN);
}

/** The browser reports other tabs' changes only. The key is null when all of its storage was cleared. */
function onChangeElsewhere(savedKey: string, changed: () => void) {
  window.addEventListener("storage", ({ key }) => {
    if (key === savedKey || key === null) changed();
  });
}

export function useSignIn(): SignInState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

async function withinWait<T>(answer: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("The sign-in service took too long.")), WAIT_MS);
  });
  try {
    return await Promise.race([answer, tooLong]);
  } finally {
    clearTimeout(timer);
  }
}

function supabase(): Service {
  const { auth } = createClient(import.meta.env.SUPABASE_URL, import.meta.env.SUPABASE_PUBLISHABLE_KEY, {
    // Off, or a link to the app could sign someone in as another person.
    auth: { storageKey: SUPABASE_KEY, detectSessionInUrl: false },
  });

  // Signing in on another tab comes this way too.
  auth.onAuthStateChange((event) => {
    if (event === "SIGNED_IN") show("signedIn");
    if (event === "SIGNED_OUT") endedElsewhere();
  });

  onChangeElsewhere(SUPABASE_KEY, () => {
    if (localStorage.getItem(SUPABASE_KEY) === null) endedElsewhere();
  });

  async function accessToken() {
    const { data, error } = await withinWait(auth.getSession());
    if (isAuthRetryableFetchError(error)) throw error;
    return data.session?.access_token ?? null;
  }

  async function readSavedSignIn() {
    const wasSignedIn = localStorage.getItem(SUPABASE_KEY) !== null;
    const isSignedIn = await accessToken().then(
      (token) => token !== null,
      () => true, // Only the connection is missing, so the app opens and says so.
    );
    if (state.status !== "checking") return;
    if (isSignedIn) show("signedIn");
    else show("signedOut", wasSignedIn ? SIGN_IN_AGAIN : null);
  }
  void readSavedSignIn();

  return {
    signIn: async (email, password) => {
      const { error } = await auth.signInWithPassword({ email, password });
      if (!error) return "ok";
      return isAuthApiError(error) && [400, 422].includes(error.status) ? "wrong" : "unreachable";
    },
    accessToken,
    // Supabase's own signOut can first spend half a minute renewing a token that's run out.
    // The admin one it calls needs no secret key, despite its name: it sends the person's own token.
    forget: async () => {
      const saved = localStorage.getItem(SUPABASE_KEY);
      localStorage.removeItem(SUPABASE_KEY);
      // Local means this sign-in only, not the person's other devices.
      if (saved) await auth.admin.signOut(JSON.parse(saved).access_token, "local");
    },
  };
}

function madeUp(): Service {
  const saved = () => localStorage.getItem(TEAMMATE_KEY);
  show(saved() ? "signedIn" : "signedOut");

  onChangeElsewhere(TEAMMATE_KEY, () => {
    if (saved()) show("signedIn");
    else endedElsewhere();
  });

  return {
    signIn: async () => "wrong", // Teammates have no passwords.
    accessToken: async () => saved(),
    forget: async () => localStorage.removeItem(TEAMMATE_KEY),
  };
}

// The build drops whichever of these it can't reach, so the built app knows no teammates.
const service = import.meta.env.DEV ? madeUp() : supabase();
export const teammates: Teammate[] = import.meta.env.DEV ? madeUpTeammates : [];

export const { signIn, accessToken } = service;

/** Signs in as a made-up teammate, in the dev server and the tests. */
export function signInAs(id: string) {
  localStorage.setItem(TEAMMATE_KEY, id);
  show("signedIn");
}

function leave(notice: string | null) {
  show("signedOut", notice); // First, so it's instant even with no connection.
  return service.forget();
}

/** Signs out this browser, in all its tabs, and no other device. */
export function signOut(): Promise<void> {
  return leave(null);
}

/** Ends the sign-in after the backend refused its token, unless there's a newer one since. */
export async function refused(token: string | null): Promise<void> {
  const current = await accessToken().catch(() => undefined);
  if (state.status === "signedIn" && current === token) await leave(SIGN_IN_AGAIN);
}
