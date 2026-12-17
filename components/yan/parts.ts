import { cleanup, context, signal } from "nsh";

// Keep the JSX getters lazy. NSH mounts popup children each time the popup opens.
export function createParts<Trigger extends object, Content extends object>(name: string) {
  function make() {
    const trigger = signal<Trigger | undefined>(undefined);
    const content = signal<Content | undefined>(undefined);
    return { trigger, content, ready: () => !!trigger() && !!content() };
  }
  const current = context<ReturnType<typeof make> | null>(null);
  function use() {
    const parts = current();
    if (!parts) throw new Error(`Place these parts inside ${name}`);
    return parts;
  }
  function Trigger(props: Trigger) {
    const slot = use().trigger;
    slot.set(props);
    cleanup(() => slot.set(undefined));
    return null;
  }
  function Content(props: Content) {
    const slot = use().content;
    slot.set(props);
    cleanup(() => slot.set(undefined));
    return null;
  }
  return { Provider: current.Provider, make, Trigger, Content };
}
