import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import {
  DEFAULT_SITE_SETTINGS,
  initialCollections,
  type Collection,
  type DemoRecord,
  type SiteSettingsData,
} from "@/lib/demo-data";
import {
  getCmsStateFn,
  loginAdminFn,
  logoutAdminFn,
  removeCmsRecordFn,
  saveCmsRecordFn,
  saveSiteSettingsFn,
  submitLeadFn,
} from "@/lib/cms";
import { replaceMediaAssetFn, uploadMediaWithVariantsFn } from "@/lib/media-admin";
import { generateResponsiveWebpVariants, type PreparedMediaUpload } from "@/lib/media-library";
import { registerUploadedMediaVariants } from "./media";
import { toast } from "sonner";

function buildMediaUploadPayload(prepared: PreparedMediaUpload) {
  return {
    filename: prepared.filename,
    mimeType: prepared.mimeType,
    base64Data: prepared.base64Data,
    ...(prepared.webpBase64Data !== undefined ? { webpBase64Data: prepared.webpBase64Data } : {}),
    ...(prepared.mobileWebpBase64Data !== undefined
      ? { mobileWebpBase64Data: prepared.mobileWebpBase64Data }
      : {}),
    ...(prepared.width !== undefined ? { width: prepared.width } : {}),
    ...(prepared.height !== undefined ? { height: prepared.height } : {}),
    ...(prepared.mobileWidth !== undefined ? { mobileWidth: prepared.mobileWidth } : {}),
    ...(prepared.mobileHeight !== undefined ? { mobileHeight: prepared.mobileHeight } : {}),
  };
}

export type DemoRecordWithPassword = DemoRecord & { password?: string; scheduledAt?: string };

type DemoState = {
  collections: Record<Collection, DemoRecord[]>;
  siteSettings: SiteSettingsData;
  save: (collection: Collection, item: DemoRecordWithPassword) => Promise<boolean>;
  remove: (collection: Collection, id: string) => Promise<boolean>;
  saveSiteSettings: (settings: SiteSettingsData) => Promise<boolean>;
  uploadMedia: (
    file: File,
    options?: { folder?: string; altText?: string },
  ) => Promise<string | null>;
  replaceMedia: (
    id: string,
    file: File,
    options?: { title?: string; folder?: string; altText?: string },
  ) => Promise<string | null>;
  refreshCmsState: () => Promise<void>;
  loggedIn: boolean;
  setLoggedIn: (v: boolean) => void;
  adminEmail: string | null;
  adminRole: string | null;
  login: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
};

const DemoContext = createContext<DemoState | null>(null);

export function DemoProvider({ children }: { children: ReactNode }) {
  const [collections, setCollections] = useState(initialCollections);
  const [siteSettings, setSiteSettings] = useState<SiteSettingsData>(DEFAULT_SITE_SETTINGS);
  const [loggedIn, setLoggedIn] = useState(false);
  const [adminEmail, setAdminEmail] = useState<string | null>(null);
  const [adminRole, setAdminRole] = useState<string | null>(null);

  useEffect(() => {
    registerUploadedMediaVariants(collections.media ?? []);
  }, [collections.media]);

  const refreshCmsState = useCallback(async () => {
    try {
      const resp = await fetch("/api/public/cms-state", { credentials: "same-origin" });
      if (!resp.ok) return;
      const res = (await resp.json()) as Awaited<ReturnType<typeof getCmsStateFn>>;
      registerUploadedMediaVariants(res.collections.media ?? []);
      setCollections(res.collections);
      setSiteSettings(res.siteSettings);
      setLoggedIn(res.loggedIn);
      setAdminEmail(res.adminEmail);
      setAdminRole(res.adminRole ?? null);
    } catch {
      // Ignore in isolated unit test environments without server runtime.
    }
  }, []);

  useEffect(() => {
    void refreshCmsState();
  }, [refreshCmsState]);

  // Real-time SSE sync + visibilitychange fallback across open admin and public tabs
  useEffect(() => {
    if (typeof window === "undefined") return;

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void refreshCmsState();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    let es: EventSource | null = null;
    // Defer SSE handshake briefly so it never competes with initial mobile LCP resources
    const timer = window.setTimeout(() => {
      if (typeof EventSource !== "undefined") {
        es = new EventSource("/api/cms/events");
        es.addEventListener("cms-update", () => {
          void refreshCmsState();
        });
      }
    }, 1500);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      es?.close();
    };
  }, [refreshCmsState]);

  const save = async (collection: Collection, item: DemoRecordWithPassword): Promise<boolean> => {
    const previous = collections;
    setCollections((prev) => ({
      ...prev,
      [collection]: prev[collection].some((r) => r.id === item.id)
        ? prev[collection].map((r) => (r.id === item.id ? item : r))
        : [...prev[collection], item],
    }));

    try {
      if (collection === "leads" && !loggedIn) {
        await submitLeadFn({ data: item });
        return true;
      }
      const res = await saveCmsRecordFn({ data: { collection, item } });
      setCollections(res.collections);
      return true;
    } catch (err) {
      setCollections(previous);
      const message = err instanceof Error ? err.message : "Failed to save record.";
      toast.error(message);
      return false;
    }
  };

  const remove = async (collection: Collection, id: string): Promise<boolean> => {
    const previous = collections;
    setCollections((prev) => ({
      ...prev,
      [collection]: prev[collection].filter((r) => r.id !== id),
    }));

    try {
      const res = await removeCmsRecordFn({ data: { collection, id } });
      setCollections(res.collections);
      return true;
    } catch (err) {
      setCollections(previous);
      const message = err instanceof Error ? err.message : "Failed to delete record.";
      toast.error(message);
      return false;
    }
  };

  const saveSiteSettings = async (next: SiteSettingsData): Promise<boolean> => {
    const previous = siteSettings;
    setSiteSettings(next);
    try {
      const res = await saveSiteSettingsFn({ data: next });
      setSiteSettings(res.siteSettings);
      return true;
    } catch (err) {
      setSiteSettings(previous);
      const message = err instanceof Error ? err.message : "Failed to save settings.";
      toast.error(message);
      return false;
    }
  };

  const uploadMedia = async (
    file: File,
    options?: { folder?: string; altText?: string },
  ): Promise<string | null> => {
    try {
      const prepared = await generateResponsiveWebpVariants(file);
      const res = await uploadMediaWithVariantsFn({
        data: {
          ...buildMediaUploadPayload(prepared),
          ...(options?.folder ? { folder: options.folder } : {}),
          ...(options?.altText ? { altText: options.altText } : {}),
        },
      });
      registerUploadedMediaVariants(res.collections.media ?? []);
      setCollections(res.collections);
      const uploaded = res.collections.media.find((m) => m.title === file.name);
      return ("url" in res && typeof res.url === "string" ? res.url : uploaded?.image) ?? null;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to upload media.";
      toast.error(message);
      return null;
    }
  };

  const replaceMedia = async (
    id: string,
    file: File,
    options?: { title?: string; folder?: string; altText?: string },
  ): Promise<string | null> => {
    try {
      const prepared = await generateResponsiveWebpVariants(file);
      const res = await replaceMediaAssetFn({
        data: {
          id,
          ...buildMediaUploadPayload(prepared),
          ...(options?.title !== undefined ? { title: options.title } : {}),
          ...(options?.folder !== undefined ? { folder: options.folder } : {}),
          ...(options?.altText !== undefined ? { altText: options.altText } : {}),
        },
      });
      registerUploadedMediaVariants(res.collections.media ?? []);
      setCollections(res.collections);
      return res.url ?? null;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to replace media.";
      toast.error(message);
      return null;
    }
  };

  const login = async (email: string, password: string) => {
    const res = await loginAdminFn({ data: { email, password } });
    if (res.ok) {
      await refreshCmsState();
      return { ok: true };
    }
    return { ok: false, error: res.error };
  };

  const logout = async () => {
    await logoutAdminFn();
    setLoggedIn(false);
    setAdminEmail(null);
    setAdminRole(null);
    await refreshCmsState();
  };

  return (
    <DemoContext.Provider
      value={{
        collections,
        siteSettings,
        save,
        remove,
        saveSiteSettings,
        uploadMedia,
        replaceMedia,
        refreshCmsState,
        loggedIn,
        setLoggedIn,
        adminEmail,
        adminRole,
        login,
        logout,
      }}
    >
      {children}
    </DemoContext.Provider>
  );
}

export function useOptionalDemo() {
  return useContext(DemoContext);
}

export function useDemo() {
  const value = useContext(DemoContext);
  if (!value) throw new Error("DemoProvider is required");
  return value;
}
