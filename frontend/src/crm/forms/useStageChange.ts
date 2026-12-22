import { useRef } from "react";
import type { UseFormReturn } from "react-hook-form";

import { todayIso } from "../../lib/dates";
import { isOpen } from "../deals";
import type { Deal, Meta, Stage } from "../queries";
import { usualProbability, type DealInput, type DealOutput } from "./deal-values";

type Form = Pick<UseFormReturn<DealInput, unknown, DealOutput>, "getValues" | "setValue" | "clearErrors">;

/** Shows the probability and close date that go with a newly chosen stage. */
export function useStageChange(
  { getValues, setValue, clearErrors }: Form,
  meta: Meta,
  start: DealInput,
  record?: Deal,
) {
  const lastStage = useRef<Stage>(start.stage);
  const lastOpenDate = useRef(record?.close_date ?? "");

  return function changeStage(stage: Stage) {
    const saved = record?.stage === stage ? record : undefined;
    const probability = saved ? saved.probability : usualProbability(meta, stage);
    if (probability !== undefined) setValue("probability", String(probability), { shouldValidate: true });

    // The date only changes on the way into or out of Won and Lost. Moving between
    // open stages leaves it alone, along with anything typed into it.
    const leaving = lastStage.current;
    lastStage.current = stage;
    if (isOpen(leaving) && isOpen(stage)) return;
    if (isOpen(leaving)) lastOpenDate.current = getValues("close_date");
    const closed = saved ? saved.close_date : todayIso();
    setValue("close_date", isOpen(stage) ? lastOpenDate.current : closed);
    clearErrors("close_date");
  };
}
