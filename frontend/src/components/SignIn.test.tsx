import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { accessToken, refused, signIn, signInAs, signOut, type SignInResult } from "../lib/signIn";
import { user } from "../test-utils";
import { SignIn } from "./SignIn";

vi.mock(import("../lib/signIn"), async (importOriginal) => ({ ...(await importOriginal()), signIn: vi.fn() }));

const MISMATCH = "That email and password don't match.";
const UNREACHABLE = "Can't reach the sign-in service. Check your internet connection and try again.";

beforeEach(() => signOut());

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("with an email and password", () => {
  const email = () => screen.getByLabelText<HTMLInputElement>("Email");
  const password = () => screen.getByLabelText<HTMLInputElement>("Password");
  const button = () => screen.getByRole<HTMLButtonElement>("button", { name: "Sign in" });

  async function fillIn() {
    await user().click(email());
    await user().paste("dana@accountable.example");
    await user().click(password());
    await user().paste("a password");
  }

  beforeEach(() => {
    vi.stubEnv("DEV", false);
    vi.mocked(signIn).mockReset().mockResolvedValue("ok");
  });

  it("asks for both, and offers no teammates", () => {
    render(<SignIn />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sign in");
    expect(screen.getByText("Accountable")).toBeTruthy();
    expect(password().type).toBe("password");
    expect(screen.getAllByRole("button")).toEqual([button()]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("sends what was typed, with Enter as well as the button", async () => {
    render(<SignIn />);
    await fillIn();
    await user().type(password(), "{Enter}");
    expect(signIn).toHaveBeenCalledExactlyOnceWith("dana@accountable.example", "a password");
  });

  it("says when they don't match, keeps the email and is ready for the password again", async () => {
    vi.mocked(signIn).mockResolvedValue("wrong");
    render(<SignIn />);
    await fillIn();
    await user().click(button());

    expect((await screen.findByRole("alert")).textContent).toBe(MISMATCH);
    expect(email().value).toBe("dana@accountable.example");
    expect(password().value).toBe("");
    expect(document.activeElement).toBe(password());
    expect(button().disabled).toBe(false);
  });

  it("says when the sign-in service can't be reached, and keeps both", async () => {
    vi.mocked(signIn).mockResolvedValue("unreachable");
    render(<SignIn />);
    await fillIn();
    await user().click(button());

    expect((await screen.findByRole("alert")).textContent).toBe(UNREACHABLE);
    expect(email().value).toBe("dana@accountable.example");
    expect(password().value).toBe("a password");
  });

  it("sends one request, however fast the button is pressed", async () => {
    let answer: (result: SignInResult) => void = () => undefined;
    vi.mocked(signIn).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    render(<SignIn />);
    await fillIn();

    act(() => {
      button().click();
      button().click();
    });
    expect(button().disabled).toBe(true);
    await user().type(email(), "{Enter}");
    expect(signIn).toHaveBeenCalledOnce();

    await act(async () => answer("wrong"));
    await user().click(button());
    expect(signIn).toHaveBeenCalledTimes(2);
  });
});

describe("with the made-up teammates", () => {
  it("lists them, says what they are and signs in as the one chosen", async () => {
    render(<SignIn />);
    expect(
      screen.getByText("Choose a teammate. They're made up, and this copy keeps its data on this computer."),
    ).toBeTruthy();
    expect(screen.queryByLabelText("Password")).toBeNull();
    expect(screen.getAllByRole("button").map(({ textContent }) => textContent)).toEqual([
      "DBDana Brooks",
      "TGTheo Grant",
      "MSMei Sato",
    ]);

    await user().click(screen.getByRole("button", { name: "Theo Grant" }));
    await expect(accessToken()).resolves.toBe("theo-grant");
  });
});

describe("after a sign-in is no longer accepted", () => {
  it.each([true, false])("says to sign in again (made-up teammates: %s)", async (local) => {
    signInAs("dana-brooks");
    await refused("dana-brooks");
    vi.stubEnv("DEV", local);
    render(<SignIn />);
    expect(screen.getByRole("alert").textContent).toBe("You've been signed out. Sign in again.");
  });
});
