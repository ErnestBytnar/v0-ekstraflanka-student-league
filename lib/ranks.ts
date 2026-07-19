export const DIVISIONS = [
  {
    name: "Świeżak",
    min: 0,
    max: 50,
    nextAt: 51,
    badgeClass: "border-border bg-secondary text-muted-foreground",
  },
  {
    name: "Amator",
    min: 51,
    max: 150,
    nextAt: 151,
    badgeClass: "border-amber/40 bg-amber/10 text-amber",
  },
  {
    name: "Ekstraklasa",
    min: 151,
    max: Number.POSITIVE_INFINITY,
    nextAt: null,
    badgeClass: "border-neon/40 bg-neon/10 text-neon",
  },
] as const

export type Rank = (typeof DIVISIONS)[number]["name"]
export type Division = (typeof DIVISIONS)[number]

export function getDivision(points: number | null | undefined): Division {
  const safePoints = Math.max(0, Number(points) || 0)
  return (
    DIVISIONS.find(
      (division) => safePoints >= division.min && safePoints <= division.max,
    ) ?? DIVISIONS[0]
  )
}

export function getDivisionProgress(points: number | null | undefined) {
  const safePoints = Math.max(0, Number(points) || 0)
  const division = getDivision(safePoints)

  if (division.nextAt === null) {
    return { current: safePoints, required: null, percent: 100 }
  }

  const span = division.nextAt - division.min
  const earned = safePoints - division.min

  return {
    current: safePoints,
    required: division.nextAt,
    percent: Math.min(100, Math.max(0, (earned / span) * 100)),
  }
}

export function getRank(points: number): Rank {
  return getDivision(points).name
}

export function getRankColor(rank: Rank): string {
  return DIVISIONS.find((division) => division.name === rank)?.badgeClass ?? DIVISIONS[0].badgeClass
}
