"use client";

import { CharacterAvatar } from "@/components/characters/character-avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { INVOLVEMENTS, arcLabels, type Arc, type ArcRole, type CharacterBrief } from "@/lib/model";
import { cn } from "@/lib/utils";

import { INVOLVEMENT_TONE, roleKey } from "./arc-role-card";

/**
 * Who is in which arc: a row per character, a column per arc in story order, each cell shaded by how
 * involved they are and titled with their role. Characters in more arcs, and earlier, come first.
 */
export function CastGrid({
  arcs,
  characters,
  roles,
  onCharacter,
  onCell,
  selectedArcId,
}: {
  arcs: Arc[];
  characters: CharacterBrief[];
  roles: ArcRole[];
  onCharacter?: (characterId: number) => void;
  onCell?: (arcId: number, characterId: number) => void;
  selectedArcId?: number | null;
}) {
  const labels = arcLabels(arcs);
  const byKey = new Map(roles.map((role) => [roleKey(role.arcId, role.characterId), role]));
  const arcIndex = new Map(arcs.map((arc, index) => [arc.id, index]));
  const stats = new Map<number, { count: number; first: number }>();
  for (const role of roles) {
    const index = arcIndex.get(role.arcId);
    if (index === undefined) continue;
    const entry = stats.get(role.characterId) ?? { count: 0, first: Infinity };
    entry.count++;
    entry.first = Math.min(entry.first, index);
    stats.set(role.characterId, entry);
  }
  const ordered = [...characters].sort((a, b) => {
    const sa = stats.get(a.id) ?? { count: 0, first: Infinity };
    const sb = stats.get(b.id) ?? { count: 0, first: Infinity };
    return sa.first - sb.first || sb.count - sa.count || a.name.localeCompare(b.name);
  });

  return (
    <div className="grid gap-4">
      <div className="scroll-quiet overflow-x-auto pb-2">
        <table className="border-separate border-spacing-1 text-sm">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-background" />
              {arcs.map((arc) => {
                const label = labels.get(arc.id);
                return (
                  <th
                    key={arc.id}
                    scope="col"
                    title={label?.full}
                    className={cn(
                      "h-7 w-9 min-w-9 rounded-md text-center text-[11px] font-normal text-muted-foreground tabular-nums",
                      selectedArcId === arc.id && "bg-brand-soft text-brand",
                    )}
                  >
                    {label?.number ?? "·"}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {ordered.map((character) => (
              <tr key={character.id}>
                <th scope="row" className="sticky left-0 z-10 bg-background pr-3 text-left font-normal">
                  <button
                    type="button"
                    disabled={!onCharacter}
                    onClick={() => onCharacter?.(character.id)}
                    className="flex max-w-48 items-center gap-2 rounded-md py-0.5 pr-1 text-left enabled:hover:underline"
                  >
                    <CharacterAvatar character={character} className="size-6 text-[11px]" />
                    <span className="truncate">{character.name}</span>
                  </button>
                </th>
                {arcs.map((arc) => {
                  const role = byKey.get(roleKey(arc.id, character.id));
                  const label = labels.get(arc.id)?.full ?? "Arc";
                  const cell = (
                    <button
                      type="button"
                      disabled={!onCell}
                      aria-label={`${character.name} in ${label}${role ? `: ${role.role || role.involvement}` : ", not in it"}`}
                      onClick={() => onCell?.(arc.id, character.id)}
                      className={cn(
                        "block size-9 rounded-md transition-[transform,box-shadow] enabled:hover:scale-105 enabled:hover:shadow-sm",
                        role ? INVOLVEMENT_TONE[role.involvement] : "bg-muted/50",
                        selectedArcId === arc.id && !role && "bg-brand-soft/60",
                      )}
                    />
                  );
                  return (
                    <td key={arc.id} className="p-0">
                      {role ? (
                        <Tooltip>
                          <TooltipTrigger asChild>{cell}</TooltipTrigger>
                          <TooltipContent className="max-w-64">
                            <div className="font-medium">{label}</div>
                            <div>
                              {role.role || INVOLVEMENTS.find((item) => item.value === role.involvement)?.label}
                              {role.outcome && <span className="opacity-80"> · ends {role.outcome}</span>}
                            </div>
                          </TooltipContent>
                        </Tooltip>
                      ) : (
                        cell
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
        {INVOLVEMENTS.map((item) => (
          <div key={item.value} className="flex items-center gap-1.5">
            <dt className={cn("size-3 rounded-sm", INVOLVEMENT_TONE[item.value])} />
            <dd>{item.label}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
