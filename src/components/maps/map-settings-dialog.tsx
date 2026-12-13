"use client";

import { useState } from "react";

import { NumberInput, Segmented, SegmentedItem } from "@/components/app/fields";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { DISTANCE_UNITS, MAP_STYLES, type DistanceUnit, type MapSettings, type MapStyle } from "@/lib/map/model";

/** Style, relief symbols and distance scale. */
export function MapSettingsDialog({
  open,
  onOpenChange,
  settings,
  width,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: MapSettings;
  /** Map width in cells, to show the scale as a distance across the map. */
  width: number;
  onSave: (settings: MapSettings) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open && <SettingsForm settings={settings} width={width} onSave={onSave} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function SettingsForm({
  settings,
  width,
  onSave,
  onDone,
}: {
  settings: MapSettings;
  width: number;
  onSave: (settings: MapSettings) => void;
  onDone: () => void;
}) {
  const [style, setStyle] = useState<MapStyle>(settings.style);
  const [relief, setRelief] = useState(settings.relief);
  const [unit, setUnit] = useState<DistanceUnit>(settings.unit);
  const [across, setAcross] = useState<number | null>(Math.round(settings.unitsPerCell * width));
  const styleInfo = MAP_STYLES.find((item) => item.value === style) ?? MAP_STYLES[0];

  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({ style, relief, unit, unitsPerCell: Math.max(1, across ?? 1) / width });
        onDone();
      }}
    >
      <DialogHeader>
        <DialogTitle>Map settings</DialogTitle>
        <DialogDescription>How the map is drawn, and how large it is for distances.</DialogDescription>
      </DialogHeader>

      <div className="grid gap-1.5">
        <span className="text-xs font-medium text-muted-foreground">Style</span>
        <Segmented aria-label="Style" value={style} onValueChange={(value) => setStyle(value as MapStyle)}>
          {MAP_STYLES.map((item) => (
            <SegmentedItem key={item.value} value={item.value} className="flex-1">
              {item.label}
            </SegmentedItem>
          ))}
        </Segmented>
        <span className="text-xs text-muted-foreground/80">{styleInfo.hint}</span>
      </div>

      <label className="flex items-center justify-between gap-4">
        <span className="grid gap-0.5">
          <span className="text-sm">Trees and mountains</span>
          <span className="text-xs text-muted-foreground">Little drawn symbols over forests and ranges</span>
        </span>
        <Switch checked={relief} onCheckedChange={setRelief} />
      </label>

      <div className="grid gap-1.5">
        <Label htmlFor="map-across" className="text-xs font-medium text-muted-foreground">
          Distance across the map
        </Label>
        <div className="flex gap-2">
          <NumberInput id="map-across" min={1} max={10_000_000} value={across} onChange={setAcross} className="w-36" />
          <Select value={unit} onValueChange={(value) => setUnit(value as DistanceUnit)}>
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {DISTANCE_UNITS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <span className="text-xs text-muted-foreground/80">Used for the scale bar and for distances between places.</span>
      </div>

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit">Save</Button>
      </DialogFooter>
    </form>
  );
}
