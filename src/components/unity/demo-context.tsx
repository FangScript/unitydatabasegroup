import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { initialCollections, type Collection, type DemoRecord } from "@/lib/demo-data";
import {
  getCmsStateFn,
  loginAdminFn,
  logoutAdminFn,
  removeCmsRecordFn,
  saveCmsRecordFn,
  submitLeadFn,
} from "@/lib/cms";

type DemoState = {
  collections: Record<Collection, DemoRecord[]>;
  save: (collection: Collection, item: DemoRecord) => void;
  remove: (collection: Collection, id: string) => void;
  loggedIn: boolean;
  setLoggedIn: (v: boolean) => void;
  adminEmail: string | null;
  login: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
};

const DemoContext = createContext<DemoState | null>(null);

export function DemoProvider({ children }: { children: ReactNode }) {
  const [collections, setCollections] = useState(initialCollections);
  const [loggedIn, setLoggedIn] = useState(false);
  const [adminEmail, setAdminEmail] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getCmsStateFn()
      .then((res) => {
        if (!active) return;
        setCollections(res.collections);
        setLoggedIn(res.loggedIn);
        setAdminEmail(res.adminEmail);
      })
      .catch(() => {
        // Fallback to initial seed state in isolated test environments.
      });
    return () => {
      active = false;
    };
  }, []);

  const save = (collection: Collection, item: DemoRecord) => {
    setCollections((prev) => ({
      ...prev,
      [collection]: prev[collection].some((r) => r.id === item.id)
        ? prev[collection].map((r) => (r.id === item.id ? item : r))
        : [...prev[collection], item],
    }));

    if (collection === "leads" && !loggedIn) {
      void submitLeadFn({ data: item }).catch((err) =>
        console.error("Failed to submit inquiry:", err),
      );
      return;
    }

    void saveCmsRecordFn({ data: { collection, item } })
      .then((res) => setCollections(res.collections))
      .catch((err) => console.error("Failed to persist CMS record:", err));
  };

  const remove = (collection: Collection, id: string) => {
    setCollections((prev) => ({
      ...prev,
      [collection]: prev[collection].filter((r) => r.id !== id),
    }));

    void removeCmsRecordFn({ data: { collection, id } })
      .then((res) => setCollections(res.collections))
      .catch((err) => console.error("Failed to delete CMS record:", err));
  };

  const login = async (email: string, password: string) => {
    const res = await loginAdminFn({ data: { email, password } });
    if (res.ok) {
      setLoggedIn(true);
      setAdminEmail(res.email);
      return { ok: true };
    }
    return { ok: false, error: res.error };
  };

  const logout = async () => {
    await logoutAdminFn();
    setLoggedIn(false);
    setAdminEmail(null);
  };

  return (
    <DemoContext.Provider
      value={{ collections, save, remove, loggedIn, setLoggedIn, adminEmail, login, logout }}
    >
      {children}
    </DemoContext.Provider>
  );
}

export function useDemo() {
  const value = useContext(DemoContext);
  if (!value) throw new Error("DemoProvider is required");
  return value;
}
