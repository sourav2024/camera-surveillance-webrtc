import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api.ts";
import { useAuth } from "../lib/auth.tsx";
import { useRealtime } from "../lib/useRealtime.ts";
import type { Alert, Camera } from "../lib/types.ts";
import { CameraTile } from "../components/CameraTile.tsx";
import { CameraFormModal } from "../components/CameraFormModal.tsx";

export function DashboardPage() {
  const { user, token, logout } = useAuth();
  const { conn, alerts: liveAlerts, stats } = useRealtime(token);

  const [cameras, setCameras] = useState<Camera[]>([]);
  const [seedAlerts, setSeedAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Camera | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [cams, recent] = await Promise.all([
        api.listCameras(),
        api.listAlerts({ limit: 100 }),
      ]);
      setCameras(cams);
      setSeedAlerts(recent.alerts);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Refresh camera state shortly after start/stop so status badges settle.
  const mutateCamera = async (fn: () => Promise<Camera>) => {
    const updated = await fn();
    setCameras((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  };

  const allAlerts = useMemo(
    () => [...liveAlerts, ...seedAlerts],
    [liveAlerts, seedAlerts],
  );

  async function handleDelete(id: string) {
    if (!confirm("Delete this camera?")) return;
    await api.deleteCamera(id);
    setCameras((prev) => prev.filter((c) => c.id !== id));
  }

  async function handleSubmit(input: Partial<Camera>) {
    if (editing) {
      await mutateCamera(() => api.updateCamera(editing.id, input));
    } else {
      const created = await api.createCamera(input);
      setCameras((prev) => [created, ...prev]);
    }
  }

  return (
    <div className="dashboard">
      <header className="topbar">
        <div className="brand">
          VMS
          <span className={`conn conn-${conn}`} title={`realtime: ${conn}`}>
            ● {conn}
          </span>
        </div>
        <div className="topbar-right">
          <button
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
          >
            + Add camera
          </button>
          <span className="muted">{user?.username}</span>
          <button className="link" onClick={logout}>
            Logout
          </button>
        </div>
      </header>

      {error && <div className="error banner">{error}</div>}

      <main className="grid">
        {loading ? (
          <div className="muted">Loading…</div>
        ) : cameras.length === 0 ? (
          <div className="empty">
            <p className="muted">No cameras yet.</p>
            <button
              onClick={() => {
                setEditing(null);
                setModalOpen(true);
              }}
            >
              Add your first camera
            </button>
          </div>
        ) : (
          cameras.map((cam) => (
            <CameraTile
              key={cam.id}
              camera={cam}
              alerts={allAlerts}
              stats={stats[cam.id]}
              onStart={(id) => mutateCamera(() => api.startCamera(id))}
              onStop={(id) => mutateCamera(() => api.stopCamera(id))}
              onEdit={(c) => {
                setEditing(c);
                setModalOpen(true);
              }}
              onDelete={handleDelete}
            />
          ))
        )}
      </main>

      {modalOpen && (
        <CameraFormModal
          initial={editing}
          onSubmit={handleSubmit}
          onClose={() => setModalOpen(false)}
        />
      )}
    </div>
  );
}
