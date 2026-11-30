import { RADIUS_OPTIONS_KM } from "./types";

export function RadiusChips({
  value,
  onChange,
}: {
  value: number;
  onChange: (km: number) => void;
}) {
  return (
    <div className="maps-radius-chips" role="group" aria-label="Search radius">
      {RADIUS_OPTIONS_KM.map((km) => (
        <button
          key={km}
          type="button"
          className={value === km ? "active" : ""}
          onClick={() => onChange(km)}
        >
          {km} km
        </button>
      ))}
    </div>
  );
}
