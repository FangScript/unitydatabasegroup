import { createContext, useContext, useState, type ReactNode } from "react";
import { initialCollections, type Collection, type DemoRecord } from "@/lib/demo-data";
type DemoState = {
  collections: Record<Collection, DemoRecord[]>;
  save: (collection: Collection, item: DemoRecord) => void;
  remove: (collection: Collection, id: string) => void;
  loggedIn: boolean;
  setLoggedIn: (v: boolean) => void;
};
const DemoContext = createContext<DemoState | null>(null);
export function DemoProvider({ children }: { children: ReactNode }) {
  const [collections, setCollections] = useState(initialCollections);
  const [loggedIn, setLoggedIn] = useState(false);
  const save = (collection: Collection, item: DemoRecord) =>
    setCollections((prev) => ({
      ...prev,
      [collection]: prev[collection].some((r) => r.id === item.id)
        ? prev[collection].map((r) => (r.id === item.id ? item : r))
        : [...prev[collection], item],
    }));
  const remove = (collection: Collection, id: string) =>
    setCollections((prev) => ({
      ...prev,
      [collection]: prev[collection].filter((r) => r.id !== id),
    }));
  return (
    <DemoContext.Provider value={{ collections, save, remove, loggedIn, setLoggedIn }}>
      {children}
    </DemoContext.Provider>
  );
}
export function useDemo() {
  const value = useContext(DemoContext);
  if (!value) throw new Error("DemoProvider is required");
  return value;
}
