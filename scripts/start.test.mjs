import { describe, expect, it } from "vitest";

import { TEAM_SETTINGS } from "./setup.mjs";
import { addressFor, buildEnv, hiddenIn, hide, serveEnv, settingsProblem, teamSettings } from "./start.mjs";

const invented = {
  DATABASE_URL: "postgresql://postgres.invented:p%40ss-word@pooler.invented.example:5432/postgres",
  SUPABASE_URL: "https://invented.example",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_invented",
};
const file = Object.entries(invented)
  .map(([name, value]) => `${name}=${value}\n`)
  .join("");

describe("teamSettings", () => {
  it("reads the file on this computer, whatever the shell has set", () => {
    expect(teamSettings({ DATABASE_URL: "postgresql://another.example/project" }, file)).toEqual(invented);
  });

  it("reads Render's own settings on Render", () => {
    expect(teamSettings({ ...invented, RENDER: "true", PORT: "10000" }, "")).toEqual(invented);
  });
});

describe("settingsProblem", () => {
  it("is happy with all three", () => {
    expect(settingsProblem(invented, {})).toBeNull();
  });

  it.each(TEAM_SETTINGS)("names %s when it's missing or blank, and shows no value", (name) => {
    for (const settings of [{ ...invented, [name]: undefined }, teamSettings({}, `${file}${name}=\n`)]) {
      const message = settingsProblem(settings, {});
      expect(TEAM_SETTINGS.filter((setting) => message.includes(setting))).toEqual([name]);
      for (const value of Object.values(invented)) expect(message).not.toContain(value);
    }
  });

  it("names all three when there's no file", () => {
    const message = settingsProblem(teamSettings({}, ""), {});
    for (const name of TEAM_SETTINGS) expect(message).toContain(name);
  });

  it("points to Render's settings on Render, where there's no file", () => {
    const env = { RENDER: "true" };
    expect(settingsProblem(teamSettings(env, ""), env)).toContain("on Render");
  });

  // The key is built into the page, so a secret one would be there for anyone to read.
  it.each([{}, { RENDER: "true" }])("refuses a key that isn't the publishable one, without showing it", (env) => {
    for (const key of ["sb_secret_invented", "eyJ-invented-older-key"]) {
      const message = settingsProblem({ ...invented, SUPABASE_PUBLISHABLE_KEY: key }, env);
      expect(message).toContain("SUPABASE_PUBLISHABLE_KEY");
      expect(message).toContain("sb_publishable_");
      expect(message).not.toContain(key);
    }
  });
});

describe("addressFor", () => {
  it("listens on this computer only, on port 8000", () => {
    expect(addressFor({})).toEqual({ host: "127.0.0.1", port: 8000, url: "http://localhost:8000" });
  });

  it("listens where Render says on Render", () => {
    const env = { RENDER: "true", PORT: "12345", RENDER_EXTERNAL_URL: "https://invented.onrender.com" };
    expect(addressFor(env)).toEqual({ host: "0.0.0.0", port: 12345, url: "https://invented.onrender.com" });
  });
});

describe("what each half passes on", () => {
  const env = { PATH: "/bin", ACCOUNTABLE_LOCAL: "1", ...invented };

  it("keeps the database setting out of the build", () => {
    const passedOn = buildEnv(env, invented);
    expect(passedOn).toMatchObject({ PATH: "/bin", SUPABASE_URL: invented.SUPABASE_URL });
    expect(passedOn).not.toHaveProperty("DATABASE_URL");
  });

  it("gives the backend all three, and never local mode", () => {
    expect(serveEnv(env, invented)).toEqual({ PATH: "/bin", ...invented });
  });
});

describe("hide", () => {
  const hidden = hiddenIn(invented);

  it.each([
    [`could not connect to ${invented.DATABASE_URL}`, "could not connect to [hidden]"],
    ['password "p@ss-word" was refused', 'password "[hidden]" was refused'],
    ['password "p%40ss-word" was refused', 'password "[hidden]" was refused'],
    ['no reply from "pooler.invented.example"', 'no reply from "[hidden]"'],
    ["Application startup failed. Exiting.", "Application startup failed. Exiting."],
  ])("turns %s into %s", (line, shown) => {
    expect(hide(line, hidden)).toBe(shown);
  });

  it("copes with a password that isn't percent-encoded", () => {
    const parts = hiddenIn({
      ...invented,
      DATABASE_URL: "postgresql://postgres:100%sure@db.invented.example/postgres",
    });
    expect(hide('password "100%sure" was refused', parts)).toBe('password "[hidden]" was refused');
  });
});
