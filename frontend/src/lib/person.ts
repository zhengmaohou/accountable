import { useQuery } from "@tanstack/react-query";

import { api } from "./api";
import { setTeamTimeZone } from "./dates";

export type Person = { name: string; email: string; initials: string; time_zone: string };

async function readPerson() {
  const person = await api<Person>("/me");
  // Set before anything can draw with the reply, so no page ever shows the browser's own date.
  setTeamTimeZone(person.time_zone);
  return person;
}

/** Who's signed in. Today isn't the team's until this has data. */
export function usePerson() {
  return useQuery({ queryKey: ["me"], queryFn: readPerson });
}
