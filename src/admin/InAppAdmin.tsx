import { AdminApp } from "./AdminApp";
import "./admin.css";

/** The admin console inside the Orbitly app (loaded only when someone opens it). */
export default function InAppAdmin({ onExit }: { onExit: () => void }) {
  return (
    <div className="adm-in-app">
      <AdminApp onExit={onExit} />
    </div>
  );
}
