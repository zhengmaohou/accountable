import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "react-router";

export type AddressChange = (next: URLSearchParams) => void;

/** The newest address, which can be ahead of the one the page was last drawn from. */
function createNewestAddress(initial: URLSearchParams) {
  let newest = initial;
  const listeners = new Set<() => void>();
  return {
    read: () => newest,
    replace(next: URLSearchParams) {
      newest = next;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/**
 * The address's settings, with changes that build on each other.
 *
 * setSearchParams starts from the last render, so a change made before the page
 * has redrawn would undo the one before it. This keeps the newest address to
 * start from instead, and the address itself still has the last word.
 *
 * `params` is the address as it has landed. `newest` includes changes still on
 * their way, for a text box that must show each letter at once. `readNewest`
 * gives event handlers the same, even between redraws.
 */
export function useAddress() {
  const [params, setParams] = useSearchParams();
  const [address] = useState(() => createNewestAddress(params));
  const newest = useSyncExternalStore(address.subscribe, address.read);
  const sent = useRef(new Set<string>());

  useLayoutEffect(() => {
    const text = params.toString();
    if (sent.current.has(text)) {
      // One of ours has landed, perhaps an older one, so the newest stays as it is.
      if (text === address.read().toString()) sent.current.clear();
      return;
    }
    // Back, forward or a link.
    sent.current.clear();
    address.replace(params);
  }, [params, address]);

  function update(change: AddressChange) {
    const next = new URLSearchParams(address.read());
    change(next);
    address.replace(next);
    sent.current.add(next.toString());
    setParams(next, { replace: true });
  }

  return { params, newest, readNewest: address.read, update };
}
