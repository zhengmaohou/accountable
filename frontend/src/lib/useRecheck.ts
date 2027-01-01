import { useCallback, useEffect, useRef, type RefObject } from "react";
import { useFormState, type Control, type FieldValues, type Path, type UseFormReturn } from "react-hook-form";

type Form<T extends FieldValues> = Pick<UseFormReturn<T>, "control" | "getFieldState" | "trigger">;

/**
 * Forgets, at each save, which places have shown a message since the last one. A page that fills its form again, as when
 * what's typed is back to what was saved, puts the count of saves back to 0. That isn't a save, so
 * nothing is forgotten then.
 */
function useForgetAtSave<T extends FieldValues>(control: Control<T>, told: RefObject<Set<string>>) {
  const { submitCount, isSubmitting } = useFormState({ control });
  useEffect(() => {
    if (isSubmitting || submitCount > 0) told.current.clear();
  }, [told, submitCount, isSubmitting]);
}

/**
 * For a rule that weighs two boxes, where putting one right can put the other's message right too (F2).
 * Call what it returns as a box changes, with the other box.
 *
 * A box that has shown a message is checked again on each change until the next save, so the message
 * goes when it no longer applies and comes back if it does again, as when a value is cleared and
 * retyped. A box that has shown none is left until the save.
 */
export function useRecheck<T extends FieldValues>({ control, getFieldState, trigger }: Form<T>) {
  const told = useRef(new Set<string>());
  useForgetAtSave(control, told);
  return useCallback(
    (other: Path<T>) => {
      if (getFieldState(other).invalid) told.current.add(other);
      if (told.current.has(other)) void trigger(other);
    },
    [getFieldState, trigger],
  );
}

type LinesForm<T extends FieldValues> = Pick<
  UseFormReturn<T>,
  "control" | "getFieldState" | "getValues" | "setError" | "clearErrors"
>;

/**
 * The same for a message about a form's lines as a whole, such as their subtotal. Call what it returns
 * as a line changes. problem is the form's own check of its lines, and has to be the same function on
 * every draw.
 *
 * It sets or clears that one message itself, because having the form library check it redraws every
 * line on each key, where a quote of 100 lines has to redraw one (Q1).
 */
export function useRecheckLines<T extends FieldValues>(
  { control, getFieldState, getValues, setError, clearErrors }: LinesForm<T>,
  problem: (values: T) => string | undefined,
) {
  const told = useRef(new Set<string>());
  useForgetAtSave(control, told);
  return useCallback(() => {
    // Where the library keeps a message about a list, which isn't one of the form's own names.
    const whole = "lines.root" as Path<T>;
    const showing = getFieldState(whole).error?.message;
    if (showing) told.current.add(whole);
    if (!told.current.has(whole)) return;

    const message = problem(getValues());
    if (message === showing) return;
    if (message) setError(whole, { type: "custom", message });
    else clearErrors(whole);
  }, [getFieldState, getValues, setError, clearErrors, problem]);
}
