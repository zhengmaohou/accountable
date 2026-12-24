import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { queryDefaults } from "../App";
import { ME, mockApi } from "../test-utils";
import { setTeamTimeZone } from "./dates";
import { usePerson } from "./person";
import { useToday } from "./useToday";

function readPerson() {
  const client = new QueryClient({ defaultOptions: queryDefaults });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => ({ person: usePerson(), today: useToday() }), { wrapper }).result;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-01T03:30:00Z") });
  setTeamTimeZone("UTC"); // Somewhere else, to show that the reply is what changes it.
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("usePerson", () => {
  it.each(["Asia/Tokyo", "America/Los_Angeles"])(
    "says who's signed in and keeps to the team's date, with the browser in %s",
    async (zone) => {
      vi.stubEnv("TZ", zone);
      mockApi({});
      const shown = readPerson();
      expect(shown.current.person.data).toBeUndefined();

      await waitFor(() => expect(shown.current.person.data).toEqual(ME));

      expect(shown.current.today).toBe("2026-10-31");
    },
  );

  it("has no one to show when the backend can't say", async () => {
    mockApi({ "GET /me": () => ({ status: 503, body: { detail: "Something went wrong." } }) });
    const shown = readPerson();
    await waitFor(() => expect(shown.current.person.isError).toBe(true));
    expect(shown.current.person.data).toBeUndefined();
  });
});
