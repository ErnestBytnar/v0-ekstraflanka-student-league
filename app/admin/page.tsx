"use client"

import { useEffect, useState, useRef } from "react"
import { createClient } from "@/lib/supabase/client"
import { 
  Check, X, ArrowLeft, Plus, Minus, Save, 
  Shield, Users, Calendar, MapPin, Trophy, 
  BarChart3, GraduationCap, Clock, Database,
  ChevronRight, Swords, Crown, RefreshCw, Trash2
} from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

export const dynamic = "force-dynamic"

type Tab = "moderation" | "players" | "tournaments" | "analytics"

interface PlayerPoints {
  id: string
  nickname: string
  faculty: string
  university: string
  points: number
  is_admin: boolean
}

interface PendingEvent {
  id: string
  title: string
  location: string
  event_date: string
  description: string
  created_by: string
  is_approved: boolean
  created_at: string
  creator?: { nickname: string }
}

interface PendingSpot {
  id: string
  name: string
  description: string
  lat: number
  lng: number
  created_by: string
  is_approved: boolean
  created_at: string
  creator?: { nickname: string }
}

interface Tournament {
  id: string
  name: string
  bracket_data: any
  status: string
  created_at: string
}

interface Analytics {
  totalUsers: number
  totalEvents: number
  totalSpots: number
  totalTournaments: number
  topUniversities: { university: string; count: number }[]
  recentActivity: { type: string; description: string; date: string }[]
}

function Skeleton({ className }: { className?: string }) {
  return <div className={`animate-pulse bg-muted rounded ${className || ''}`} />
}

export default function AdminPage() {
  const [activeTab, setActiveTab] = useState<Tab>("moderation")
  const [players, setPlayers] = useState<PlayerPoints[]>([])
  const [pendingEvents, setPendingEvents] = useState<PendingEvent[]>([])
  const [pendingSpots, setPendingSpots] = useState<PendingSpot[]>([])
  const [tournaments, setTournaments] = useState<Tournament[]>([])
  const [analytics, setAnalytics] = useState<Analytics | null>(null)
  const [loading, setLoading] = useState(true)
  const [isAdmin, setIsAdmin] = useState(false)
  const [pointsChanges, setPointsChanges] = useState<Record<string, number>>({})
  const [saving, setSaving] = useState(false)
  const router = useRouter()
  const supabaseRef = useRef<ReturnType<typeof createClient> | null>(null)

  // Tournament form state
  const [showTournamentForm, setShowTournamentForm] = useState(false)
  const [tournamentForm, setTournamentForm] = useState({ name: '', size: '4' })
  const [creatingTournament, setCreatingTournament] = useState(false)
  const [seeding, setSeeding] = useState(false)

  // Advanced tournament state
  const [selectedTournament, setSelectedTournament] = useState<Tournament | null>(null)
  const [teamInput, setTeamInput] = useState('')
  const [playerSearch, setPlayerSearch] = useState('')
  const [savingBracket, setSavingBracket] = useState(false)

  useEffect(() => {
    const checkAdminAndLoadData = async () => {
      if (!supabaseRef.current) {
        supabaseRef.current = createClient()
      }
      const supabase = supabaseRef.current

      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        router.push("/auth/login")
        return
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("is_admin")
        .eq("id", user.id)
        .single()

      if (!profile?.is_admin) {
        router.push("/")
        return
      }

      setIsAdmin(true)

      // Load all data in parallel
      const [playersRes, eventsRes, spotsRes, tournamentsRes] = await Promise.all([
        supabase.from("profiles").select("id, nickname, faculty, university, points, is_admin").order("points", { ascending: false }),
        supabase.from("events").select("*").eq("is_approved", false).order("created_at", { ascending: false }),
        supabase.from("spots").select("*").eq("is_approved", false).order("created_at", { ascending: false }),
        supabase.from("tournaments").select("*").order("created_at", { ascending: false }),
      ])

      if (playersRes.data) setPlayers(playersRes.data)
      if (eventsRes.data) setPendingEvents(eventsRes.data)
      if (spotsRes.data) setPendingSpots(spotsRes.data)
      if (tournamentsRes.data) setTournaments(tournamentsRes.data)

      // Calculate analytics
      const totalUsers = playersRes.data?.length || 0
      const { count: totalEvents } = await supabase.from("events").select("*", { count: "exact", head: true })
      const { count: totalSpots } = await supabase.from("spots").select("*", { count: "exact", head: true })
      const totalTournaments = tournamentsRes.data?.length || 0

      // Top universities
      const universityCount: Record<string, number> = {}
      playersRes.data?.forEach((p) => {
        if (p.university) {
          universityCount[p.university] = (universityCount[p.university] || 0) + 1
        }
      })
      const topUniversities = Object.entries(universityCount)
        .map(([university, count]) => ({ university, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5)

      setAnalytics({
        totalUsers,
        totalEvents: totalEvents || 0,
        totalSpots: totalSpots || 0,
        totalTournaments,
        topUniversities,
        recentActivity: [],
      })

      setLoading(false)
    }

    checkAdminAndLoadData()
  }, [router])

  const updatePoints = (playerId: string, delta: number) => {
    setPointsChanges((prev) => ({
      ...prev,
      [playerId]: (prev[playerId] || 0) + delta,
    }))
  }

  const savePointsChanges = async () => {
    setSaving(true)
    try {
      const supabase = supabaseRef.current || createClient()

      for (const [playerId, delta] of Object.entries(pointsChanges)) {
        const player = players.find((p) => p.id === playerId)
        if (!player) continue

        const newPoints = Math.max(0, player.points + delta)
        await supabase.from("profiles").update({ points: newPoints }).eq("id", playerId)
      }

      // Reload players
      const { data: updated } = await supabase
        .from("profiles")
        .select("id, nickname, faculty, university, points, is_admin")
        .order("points", { ascending: false })

      if (updated) setPlayers(updated)
      setPointsChanges({})
      toast.success("Punkty zaktualizowane!")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Blad przy zapisywaniu")
    } finally {
      setSaving(false)
    }
  }

  const approveEvent = async (eventId: string) => {
    try {
      const supabase = supabaseRef.current || createClient()
      await supabase.from("events").update({ is_approved: true }).eq("id", eventId)
      setPendingEvents((prev) => prev.filter((e) => e.id !== eventId))
      toast.success("Event zatwierdzony!")
    } catch (error) {
      toast.error("Blad przy zatwierdzaniu")
    }
  }

  const rejectEvent = async (eventId: string) => {
    try {
      const supabase = supabaseRef.current || createClient()
      await supabase.from("events").delete().eq("id", eventId)
      setPendingEvents((prev) => prev.filter((e) => e.id !== eventId))
      toast.success("Event odrzucony")
    } catch (error) {
      toast.error("Blad przy odrzucaniu")
    }
  }

  const approveSpot = async (spotId: string) => {
    try {
      const supabase = supabaseRef.current || createClient()
      await supabase.from("spots").update({ is_approved: true }).eq("id", spotId)
      setPendingSpots((prev) => prev.filter((s) => s.id !== spotId))
      toast.success("Spot zatwierdzony!")
    } catch (error) {
      toast.error("Blad przy zatwierdzaniu")
    }
  }

  const rejectSpot = async (spotId: string) => {
    try {
      const supabase = supabaseRef.current || createClient()
      await supabase.from("spots").delete().eq("id", spotId)
      setPendingSpots((prev) => prev.filter((s) => s.id !== spotId))
      toast.success("Spot odrzucony")
    } catch (error) {
      toast.error("Blad przy odrzucaniu")
    }
  }

  const createTournament = async () => {
    if (!tournamentForm.name) return
    setCreatingTournament(true)
    
    try {
      const supabase = supabaseRef.current || createClient()
      const size = parseInt(tournamentForm.size)
      
      const bracketData = {
        teams: [] as string[],
        size,
        rounds: [] as { matches: { team1: string; team2: string; winner?: string }[] }[],
        currentRound: 0,
      }

      const { data, error } = await supabase
        .from("tournaments")
        .insert({
          name: tournamentForm.name,
          bracket_data: bracketData,
          status: "active",
        })
        .select()
        .single()

      if (error) throw error

      setTournaments((prev) => [data, ...prev])
      setSelectedTournament(data)
      setTournamentForm({ name: '', size: '4' })
      setShowTournamentForm(false)
      toast.success("Turniej utworzony! Dodaj teraz zespoly.")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Blad przy tworzeniu turnieju")
    } finally {
      setCreatingTournament(false)
    }
  }

  const addTeamToTournament = async () => {
    if (!selectedTournament || !teamInput.trim()) return
    const supabase = supabaseRef.current || createClient()
    const bd = selectedTournament.bracket_data || {}
    const teams: string[] = bd.teams || []
    const size: number = bd.size || 4

    if (teams.includes(teamInput.trim())) {
      toast.error("Ten zespol juz jest w turnieju!"); return
    }
    if (teams.length >= size) {
      toast.error(`Maksymalnie ${size} zespolow w tym turnieju!`); return
    }

    const newTeams = [...teams, teamInput.trim()]
    const newBd = { ...bd, teams: newTeams }

    const { data, error } = await supabase
      .from("tournaments")
      .update({ bracket_data: newBd })
      .eq("id", selectedTournament.id)
      .select().single()

    if (error) { toast.error("Blad przy dodawaniu zespolu"); return }
    setSelectedTournament(data)
    setTournaments(prev => prev.map(t => t.id === data.id ? data : t))
    setTeamInput('')
    toast.success(`Zespol "${teamInput.trim()}" dodany!`)
  }

  const removeTeamFromTournament = async (teamName: string) => {
    if (!selectedTournament) return
    const supabase = supabaseRef.current || createClient()
    const bd = selectedTournament.bracket_data || {}
    const newTeams = (bd.teams || []).filter((t: string) => t !== teamName)
    const newBd = { ...bd, teams: newTeams, rounds: [], currentRound: 0 }

    const { data, error } = await supabase
      .from("tournaments")
      .update({ bracket_data: newBd })
      .eq("id", selectedTournament.id)
      .select().single()

    if (error) { toast.error("Blad"); return }
    setSelectedTournament(data)
    setTournaments(prev => prev.map(t => t.id === data.id ? data : t))
    toast.success("Zespol usuniety")
  }

  const generateBracket = async () => {
    if (!selectedTournament) return
    const bd = selectedTournament.bracket_data || {}
    const teams: string[] = [...(bd.teams || [])]
    const size: number = bd.size || 4

    if (teams.length < 2) { toast.error("Potrzeba co najmniej 2 zespoly!"); return }

    // Pad with byes if not a power of 2
    while (teams.length < size) teams.push(`Bye ${teams.length + 1}`)

    // Shuffle for bracket draw
    for (let i = teams.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [teams[i], teams[j]] = [teams[j], teams[i]]
    }

    const firstRound: { team1: string; team2: string; winner?: string }[] = []
    for (let i = 0; i < teams.length; i += 2) {
      firstRound.push({ team1: teams[i], team2: teams[i + 1] || 'Bye' })
    }

    const supabase = supabaseRef.current || createClient()
    const newBd = { ...bd, rounds: [{ matches: firstRound }], currentRound: 0 }

    const { data, error } = await supabase
      .from("tournaments")
      .update({ bracket_data: newBd })
      .eq("id", selectedTournament.id)
      .select().single()

    if (error) { toast.error("Blad generowania drabinki"); return }
    setSelectedTournament(data)
    setTournaments(prev => prev.map(t => t.id === data.id ? data : t))
    toast.success("Drabinka wygenerowana!")
  }

  const setMatchWinner = async (roundIdx: number, matchIdx: number, winner: string) => {
    if (!selectedTournament) return
    const supabase = supabaseRef.current || createClient()
    const bd = JSON.parse(JSON.stringify(selectedTournament.bracket_data || {}))
    const rounds: { matches: { team1: string; team2: string; winner?: string }[] }[] = bd.rounds || []

    rounds[roundIdx].matches[matchIdx].winner = winner

    // Check if all matches in round have winners → generate next round
    const roundMatches = rounds[roundIdx].matches
    const allDone = roundMatches.every(m => m.winner)
    if (allDone) {
      const winners = roundMatches.map(m => m.winner!)
      if (winners.length > 1) {
        const nextMatches: { team1: string; team2: string; winner?: string }[] = []
        for (let i = 0; i < winners.length; i += 2) {
          nextMatches.push({ team1: winners[i], team2: winners[i + 1] || 'Bye' })
        }
        rounds.push({ matches: nextMatches })
        bd.currentRound = roundIdx + 1
        toast.success("Runda zakonczona! Nastepna runda wygenerowana automatycznie.")
      } else {
        // Tournament over
        bd.winner = winners[0]
        toast.success(`Turniej zakonczony! Zwyciezca: ${winners[0]}`)
      }
    }

    bd.rounds = rounds
    const { data, error } = await supabase
      .from("tournaments")
      .update({ bracket_data: bd, status: bd.winner ? 'finished' : 'active' })
      .eq("id", selectedTournament.id)
      .select().single()

    if (error) { toast.error("Blad zapisu wyniku"); return }
    setSelectedTournament(data)
    setTournaments(prev => prev.map(t => t.id === data.id ? data : t))
  }

  const deleteTournament = async (tournamentId: string) => {
    const supabase = supabaseRef.current || createClient()
    await supabase.from("tournaments").delete().eq("id", tournamentId)
    setTournaments(prev => prev.filter(t => t.id !== tournamentId))
    if (selectedTournament?.id === tournamentId) setSelectedTournament(null)
    toast.success("Turniej usuniety")
  }

  const handleLogout = async () => {
    const supabase = supabaseRef.current || createClient()
    await supabase.auth.signOut()
    router.push("/auth/login")
  }

  const handleSeedData = async () => {
    setSeeding(true)
    try {
      const response = await fetch('/api/admin/seed', {
        method: 'POST',
      })
      const data = await response.json()
      
      if (!response.ok) throw new Error(data.error)
      
      toast.success(`Dane testowe dodane! Eventow: ${data.results.events}, Spotow: ${data.results.spots}, Turniejow: ${data.results.tournaments}`)
      
      // Reload data
      window.location.reload()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Blad przy seedowaniu')
    } finally {
      setSeeding(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-amber border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="font-sans text-muted-foreground">Ladowanie...</p>
        </div>
      </div>
    )
  }

  if (!isAdmin) return null

  const hasChanges = Object.keys(pointsChanges).length > 0
  const totalPending = pendingEvents.length + pendingSpots.length

  const tabs: { id: Tab; label: string; icon: typeof Shield; badge?: number }[] = [
    { id: "moderation", label: "Moderacja", icon: Shield, badge: totalPending > 0 ? totalPending : undefined },
    { id: "players", label: "Gracze", icon: Users },
    { id: "tournaments", label: "Turnieje", icon: Trophy },
    { id: "analytics", label: "Statystyki", icon: BarChart3 },
  ]

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="border-b border-border bg-card">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="w-4 h-4" />
            <span className="font-sans text-sm uppercase tracking-widest">Wrol</span>
          </Link>
          <h1 className="font-display font-black text-xl uppercase tracking-widest text-foreground">
            Admin Panel
          </h1>
          <button onClick={handleLogout} className="text-muted-foreground hover:text-red-400 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-border bg-card">
        <div className="max-w-6xl mx-auto px-4">
          <div className="flex gap-1 overflow-x-auto">
            {tabs.map((tab) => {
              const Icon = tab.icon
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 px-4 py-3 font-display font-bold text-sm uppercase tracking-widest transition-colors border-b-2 ${
                    activeTab === tab.id
                      ? "text-amber border-amber"
                      : "text-muted-foreground border-transparent hover:text-foreground"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                  {tab.badge && (
                    <span className="bg-red-500 text-white text-xs px-1.5 py-0.5 rounded-full">
                      {tab.badge}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-6xl mx-auto px-4 py-8">
        {/* Moderation Tab */}
        {activeTab === "moderation" && (
          <div className="space-y-8">
            {/* Pending Events */}
            <div className="bg-card border border-border rounded-lg p-6">
              <h2 className="font-display font-black text-xl uppercase tracking-widest text-foreground mb-6 flex items-center gap-2">
                <Calendar className="w-5 h-5 text-amber" />
                Oczekujace Eventy ({pendingEvents.length})
              </h2>
              
              {pendingEvents.length === 0 ? (
                <p className="text-muted-foreground text-center py-8">Brak oczekujacych eventow</p>
              ) : (
                <div className="space-y-4">
                  {pendingEvents.map((event) => (
                    <div key={event.id} className="border border-border rounded-lg p-4 flex items-start justify-between gap-4">
                      <div className="flex-1">
                        <h3 className="font-display font-bold text-foreground">{event.title}</h3>
                        <div className="flex items-center gap-3 mt-1 text-sm text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3 h-3" />
                            {event.location}
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {new Date(event.event_date).toLocaleDateString('pl-PL')}
                          </span>
                        </div>
                        <p className="mt-2 text-sm text-muted-foreground line-clamp-2">{event.description}</p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => approveEvent(event.id)}
                          className="p-2 bg-green-500/20 text-green-400 hover:bg-green-500/30 rounded transition-colors"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => rejectEvent(event.id)}
                          className="p-2 bg-red-500/20 text-red-400 hover:bg-red-500/30 rounded transition-colors"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Pending Spots */}
            <div className="bg-card border border-border rounded-lg p-6">
              <h2 className="font-display font-black text-xl uppercase tracking-widest text-foreground mb-6 flex items-center gap-2">
                <MapPin className="w-5 h-5 text-amber" />
                Oczekujace Spoty ({pendingSpots.length})
              </h2>
              
              {pendingSpots.length === 0 ? (
                <p className="text-muted-foreground text-center py-8">Brak oczekujacych spotow</p>
              ) : (
                <div className="space-y-4">
                  {pendingSpots.map((spot) => (
                    <div key={spot.id} className="border border-border rounded-lg p-4 flex items-start justify-between gap-4">
                      <div className="flex-1">
                        <h3 className="font-display font-bold text-foreground">{spot.name}</h3>
                        <p className="mt-1 text-sm text-muted-foreground">{spot.description}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Koordynaty: {spot.lat?.toFixed(4)}, {spot.lng?.toFixed(4)}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => approveSpot(spot.id)}
                          className="p-2 bg-green-500/20 text-green-400 hover:bg-green-500/30 rounded transition-colors"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => rejectSpot(spot.id)}
                          className="p-2 bg-red-500/20 text-red-400 hover:bg-red-500/30 rounded transition-colors"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Players Tab */}
        {activeTab === "players" && (
          <div className="bg-card border border-border rounded-lg p-6">
            <h2 className="font-display font-black text-xl uppercase tracking-widest text-foreground mb-6">
              Zarzadzanie Punktami
            </h2>

            <div className="overflow-x-auto mb-6">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left py-3 px-3 font-display font-bold text-xs uppercase tracking-widest text-muted-foreground">Gracz</th>
                    <th className="text-left py-3 px-3 font-display font-bold text-xs uppercase tracking-widest text-muted-foreground">Uczelnia</th>
                    <th className="text-center py-3 px-3 font-display font-bold text-xs uppercase tracking-widest text-muted-foreground">Punkty</th>
                    <th className="text-center py-3 px-3 font-display font-bold text-xs uppercase tracking-widest text-muted-foreground">Zmiana</th>
                    <th className="text-center py-3 px-3 font-display font-bold text-xs uppercase tracking-widest text-muted-foreground">Nowe</th>
                  </tr>
                </thead>
                <tbody>
                  {players.map((player) => (
                    <tr key={player.id} className="border-b border-border/50 hover:bg-secondary/30 transition-colors">
                      <td className="py-4 px-3">
                        <div>
                          <p className="font-display font-bold text-foreground">{player.nickname}</p>
                          {player.is_admin && <p className="font-sans text-xs text-amber">Admin</p>}
                        </div>
                      </td>
                      <td className="py-4 px-3 font-sans text-muted-foreground text-xs">
                        {player.university || '-'}
                      </td>
                      <td className="py-4 px-3 text-center font-display font-bold text-amber">{player.points}</td>
                      <td className="py-4 px-3">
                        <div className="flex justify-center gap-2">
                          <button
                            onClick={() => updatePoints(player.id, -1)}
                            className="p-1.5 bg-red-500/20 text-red-400 hover:bg-red-500/30 rounded transition-colors"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <span className="w-8 text-center font-display font-bold text-foreground">
                            {pointsChanges[player.id] || 0}
                          </span>
                          <button
                            onClick={() => updatePoints(player.id, 1)}
                            className="p-1.5 bg-green-500/20 text-green-400 hover:bg-green-500/30 rounded transition-colors"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                      <td className="py-4 px-3 text-center font-display font-bold text-foreground">
                        {Math.max(0, player.points + (pointsChanges[player.id] || 0))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {hasChanges ? (
              <div className="flex gap-3">
                <button
                  onClick={savePointsChanges}
                  disabled={saving}
                  className="flex items-center gap-2 bg-amber text-primary-foreground font-display font-bold text-sm uppercase tracking-widest px-6 py-3 rounded hover:opacity-90 transition-opacity disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  {saving ? "Zapisywanie..." : "Zapisz Zmiany"}
                </button>
                <button
                  onClick={() => setPointsChanges({})}
                  className="bg-secondary border border-border text-muted-foreground font-display font-bold text-sm uppercase tracking-widest px-6 py-3 rounded hover:border-amber transition-colors"
                >
                  Anuluj
                </button>
              </div>
            ) : (
              <p className="text-center text-muted-foreground font-sans text-sm">Brak zmian do zapisania</p>
            )}
          </div>
        )}

        {/* Tournaments Tab */}
        {activeTab === "tournaments" && (
          <div className="grid md:grid-cols-3 gap-6">
            {/* Left: Tournament List */}
            <div className="md:col-span-1 space-y-4">
              <div className="bg-card border border-border rounded-lg p-4">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-display font-black text-base uppercase tracking-widest text-foreground">
                    Turnieje
                  </h2>
                  <button
                    onClick={() => setShowTournamentForm(!showTournamentForm)}
                    className="flex items-center gap-1.5 bg-amber text-primary-foreground font-display font-bold text-xs uppercase tracking-widest px-3 py-1.5 rounded hover:opacity-90 transition-opacity"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Nowy
                  </button>
                </div>

                {showTournamentForm && (
                  <div className="border border-amber/40 bg-amber/5 rounded-lg p-3 mb-4 space-y-3">
                    <div>
                      <label className="block font-sans text-xs text-muted-foreground uppercase tracking-widest mb-1">Nazwa</label>
                      <input
                        type="text"
                        value={tournamentForm.name}
                        onChange={(e) => setTournamentForm({ ...tournamentForm, name: e.target.value })}
                        placeholder="Puchar Rzeszowa 2026"
                        className="w-full bg-background border border-border rounded px-3 py-2 font-sans text-sm text-foreground focus:outline-none focus:border-amber transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block font-sans text-xs text-muted-foreground uppercase tracking-widest mb-1">Rozmiar drabinki</label>
                      <select
                        value={tournamentForm.size}
                        onChange={(e) => setTournamentForm({ ...tournamentForm, size: e.target.value })}
                        className="w-full bg-background border border-border rounded px-3 py-2 font-sans text-sm text-foreground focus:outline-none focus:border-amber transition-colors"
                      >
                        <option value="4">4 zespoly</option>
                        <option value="8">8 zespolow</option>
                        <option value="16">16 zespolow</option>
                      </select>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={createTournament}
                        disabled={creatingTournament || !tournamentForm.name}
                        className="flex-1 bg-amber text-primary-foreground font-display font-bold text-xs uppercase tracking-widest py-2 rounded hover:opacity-90 transition-opacity disabled:opacity-50"
                      >
                        {creatingTournament ? "..." : "Utworz"}
                      </button>
                      <button
                        onClick={() => setShowTournamentForm(false)}
                        className="px-3 py-2 bg-secondary border border-border text-muted-foreground rounded hover:border-amber transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {tournaments.length === 0 ? (
                  <p className="text-muted-foreground text-sm text-center py-4">Brak turniejow</p>
                ) : (
                  <div className="space-y-2">
                    {tournaments.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => setSelectedTournament(t)}
                        className={`w-full text-left p-3 rounded border transition-all ${
                          selectedTournament?.id === t.id
                            ? 'border-amber bg-amber/10'
                            : 'border-border hover:border-amber/50'
                        }`}
                      >
                        <p className="font-display font-bold text-sm text-foreground">{t.name}</p>
                        <div className="flex items-center justify-between mt-1">
                          <span className="font-sans text-xs text-muted-foreground">
                            {t.bracket_data?.teams?.length || 0}/{t.bracket_data?.size || '?'} zespolow
                          </span>
                          <span className={`text-xs px-2 py-0.5 rounded-full ${
                            t.bracket_data?.winner
                              ? 'bg-amber/20 text-amber'
                              : t.status === 'active'
                              ? 'bg-neon/20 text-neon'
                              : 'bg-muted text-muted-foreground'
                          }`}>
                            {t.bracket_data?.winner ? 'Zakonczony' : t.status === 'active' ? 'Aktywny' : t.status}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right: Bracket Manager */}
            <div className="md:col-span-2">
              {!selectedTournament ? (
                <div className="bg-card border border-border rounded-lg p-12 flex flex-col items-center justify-center text-center">
                  <Trophy className="w-10 h-10 text-amber/30 mb-3" />
                  <p className="font-display font-bold text-muted-foreground">Wybierz turniej z listy</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Tournament header */}
                  <div className="bg-card border border-border rounded-lg p-4 flex items-center justify-between">
                    <div>
                      <h3 className="font-display font-black text-lg uppercase tracking-widest text-foreground">{selectedTournament.name}</h3>
                      {selectedTournament.bracket_data?.winner && (
                        <div className="flex items-center gap-2 mt-1">
                          <Crown className="w-4 h-4 text-amber" />
                          <span className="font-display font-bold text-amber text-sm">
                            Zwyciezca: {selectedTournament.bracket_data.winner}
                          </span>
                        </div>
                      )}
                    </div>
                    <button
                      onClick={() => deleteTournament(selectedTournament.id)}
                      className="p-2 text-muted-foreground hover:text-red-400 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Team registration */}
                  {!selectedTournament.bracket_data?.rounds?.length && (
                    <div className="bg-card border border-border rounded-lg p-4">
                      <h4 className="font-display font-bold text-sm uppercase tracking-widest text-foreground mb-3 flex items-center gap-2">
                        <Users className="w-4 h-4 text-amber" />
                        Zespoly ({selectedTournament.bracket_data?.teams?.length || 0}/{selectedTournament.bracket_data?.size || 4})
                      </h4>

                      {/* Add team */}
                      <div className="flex gap-2 mb-3">
                        <input
                          value={teamInput}
                          onChange={(e) => setTeamInput(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) addTeamToTournament() }}
                          placeholder="Nazwa zespolu lub nick gracza"
                          className="flex-1 bg-secondary border border-border rounded px-3 py-2 font-sans text-sm text-foreground focus:outline-none focus:border-amber transition-colors"
                        />
                        <button
                          onClick={addTeamToTournament}
                          disabled={!teamInput.trim()}
                          className="bg-amber text-primary-foreground font-display font-bold text-xs uppercase tracking-widest px-3 py-2 rounded hover:opacity-90 transition-opacity disabled:opacity-50"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Quick-add from players */}
                      <div className="mb-3">
                        <p className="font-sans text-xs text-muted-foreground mb-2">Lub wybierz z graczy:</p>
                        <input
                          value={playerSearch}
                          onChange={(e) => setPlayerSearch(e.target.value)}
                          placeholder="Szukaj gracza..."
                          className="w-full bg-secondary border border-border rounded px-3 py-1.5 font-sans text-xs text-foreground focus:outline-none focus:border-amber transition-colors mb-2"
                        />
                        <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                          {players
                            .filter(p => p.nickname.toLowerCase().includes(playerSearch.toLowerCase()))
                            .filter(p => !(selectedTournament.bracket_data?.teams || []).includes(p.nickname))
                            .slice(0, 12)
                            .map(p => (
                              <button
                                key={p.id}
                                onClick={() => { setTeamInput(p.nickname) }}
                                className="px-2 py-1 bg-secondary border border-border rounded text-xs font-sans text-muted-foreground hover:border-amber hover:text-foreground transition-colors"
                              >
                                {p.nickname}
                              </button>
                            ))
                          }
                        </div>
                      </div>

                      {/* Team list */}
                      {(selectedTournament.bracket_data?.teams?.length || 0) > 0 && (
                        <div className="space-y-1.5">
                          {(selectedTournament.bracket_data.teams as string[]).map((team, i) => (
                            <div key={team} className="flex items-center justify-between px-3 py-2 bg-secondary rounded">
                              <span className="font-display font-bold text-sm text-foreground">
                                <span className="text-amber mr-2">#{i + 1}</span>{team}
                              </span>
                              <button onClick={() => removeTeamFromTournament(team)} className="text-muted-foreground hover:text-red-400 transition-colors">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Generate bracket button */}
                      {(selectedTournament.bracket_data?.teams?.length || 0) >= 2 && (
                        <button
                          onClick={generateBracket}
                          className="mt-4 w-full flex items-center justify-center gap-2 bg-amber text-primary-foreground font-display font-bold text-sm uppercase tracking-widest py-2.5 rounded hover:opacity-90 transition-opacity"
                        >
                          <Swords className="w-4 h-4" />
                          Generuj Drabinke (losowanie)
                        </button>
                      )}
                    </div>
                  )}

                  {/* Bracket rounds */}
                  {(selectedTournament.bracket_data?.rounds?.length || 0) > 0 && (
                    <div className="bg-card border border-border rounded-lg p-4">
                      <div className="flex items-center justify-between mb-4">
                        <h4 className="font-display font-bold text-sm uppercase tracking-widest text-foreground flex items-center gap-2">
                          <Swords className="w-4 h-4 text-amber" />
                          Drabinka
                        </h4>
                        {!selectedTournament.bracket_data?.winner && (
                          <button
                            onClick={generateBracket}
                            className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-amber transition-colors"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            Resetuj
                          </button>
                        )}
                      </div>

                      <div className="overflow-x-auto">
                        <div className="flex gap-6 min-w-max pb-2">
                          {(selectedTournament.bracket_data.rounds as { matches: { team1: string; team2: string; winner?: string }[] }[]).map((round, roundIdx) => {
                            const roundNames = ['1/8 Finalu', 'Cwierc Finalu', 'Pol Finalu', 'Finał', 'Finał']
                            const totalRounds = selectedTournament.bracket_data.rounds.length
                            const roundLabel = totalRounds <= 2
                              ? (roundIdx === 0 ? 'Pol Finalu' : 'Final')
                              : roundIdx < roundNames.length ? roundNames[roundIdx] : `Runda ${roundIdx + 1}`

                            return (
                              <div key={roundIdx} className="flex flex-col gap-4">
                                <p className="font-display font-bold text-xs uppercase tracking-widest text-amber text-center">{roundLabel}</p>
                                {round.matches.map((match, matchIdx) => (
                                  <div
                                    key={matchIdx}
                                    className={`border rounded-lg p-3 min-w-40 ${
                                      match.winner ? 'border-neon/30 bg-neon/5' : 'border-border bg-secondary'
                                    }`}
                                  >
                                    {/* Team 1 */}
                                    <button
                                      onClick={() => !match.winner && match.team2 !== 'Bye' && setMatchWinner(roundIdx, matchIdx, match.team1)}
                                      disabled={!!match.winner || match.team2 === 'Bye'}
                                      className={`w-full text-left px-2 py-1.5 rounded text-sm font-display font-bold transition-all mb-1.5 ${
                                        match.winner === match.team1
                                          ? 'bg-neon/20 text-neon border border-neon/40'
                                          : match.winner
                                          ? 'text-muted-foreground line-through'
                                          : 'hover:bg-amber/10 hover:text-amber text-foreground'
                                      } disabled:cursor-default`}
                                    >
                                      {match.team1}
                                      {match.winner === match.team1 && <ChevronRight className="inline w-3 h-3 ml-1" />}
                                    </button>

                                    <div className="text-xs text-center text-muted-foreground font-sans my-0.5">vs</div>

                                    {/* Team 2 */}
                                    <button
                                      onClick={() => !match.winner && match.team2 !== 'Bye' && setMatchWinner(roundIdx, matchIdx, match.team2)}
                                      disabled={!!match.winner || match.team2 === 'Bye'}
                                      className={`w-full text-left px-2 py-1.5 rounded text-sm font-display font-bold transition-all ${
                                        match.winner === match.team2
                                          ? 'bg-neon/20 text-neon border border-neon/40'
                                          : match.winner
                                          ? 'text-muted-foreground line-through'
                                          : match.team2 === 'Bye'
                                          ? 'text-muted-foreground/50 cursor-default'
                                          : 'hover:bg-amber/10 hover:text-amber text-foreground'
                                      } disabled:cursor-default`}
                                    >
                                      {match.team2}
                                      {match.winner === match.team2 && <ChevronRight className="inline w-3 h-3 ml-1" />}
                                    </button>

                                    {/* Auto-advance Bye */}
                                    {match.team2 === 'Bye' && !match.winner && (
                                      <button
                                        onClick={() => setMatchWinner(roundIdx, matchIdx, match.team1)}
                                        className="w-full mt-2 text-xs font-sans text-muted-foreground hover:text-amber transition-colors"
                                      >
                                        Walkowiec
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )
                          })}

                          {/* Winner column */}
                          {selectedTournament.bracket_data?.winner && (
                            <div className="flex flex-col items-center justify-center min-w-40">
                              <Crown className="w-8 h-8 text-amber mb-2" />
                              <p className="font-display font-black text-xs uppercase tracking-widest text-amber text-center mb-1">Zwyciezca</p>
                              <p className="font-display font-black text-base text-foreground text-center">{selectedTournament.bracket_data.winner}</p>
                            </div>
                          )}
                        </div>
                      </div>

                      <p className="font-sans text-xs text-muted-foreground mt-4 text-center">
                        Kliknij na nazwe zespolu zeby zaznaczyc zwyciezce meczu
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Analytics Tab */}
        {activeTab === "analytics" && analytics && (
          <div className="space-y-6">
            {/* Stats Grid */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-card border border-border rounded-lg p-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded bg-amber/10 flex items-center justify-center">
                    <Users className="w-5 h-5 text-amber" />
                  </div>
                  <div>
                    <p className="font-display font-black text-2xl text-foreground">{analytics.totalUsers}</p>
                    <p className="font-sans text-xs text-muted-foreground">Graczy</p>
                  </div>
                </div>
              </div>
              <div className="bg-card border border-border rounded-lg p-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded bg-neon/10 flex items-center justify-center">
                    <Calendar className="w-5 h-5 text-neon" />
                  </div>
                  <div>
                    <p className="font-display font-black text-2xl text-foreground">{analytics.totalEvents}</p>
                    <p className="font-sans text-xs text-muted-foreground">Eventow</p>
                  </div>
                </div>
              </div>
              <div className="bg-card border border-border rounded-lg p-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded bg-amber/10 flex items-center justify-center">
                    <MapPin className="w-5 h-5 text-amber" />
                  </div>
                  <div>
                    <p className="font-display font-black text-2xl text-foreground">{analytics.totalSpots}</p>
                    <p className="font-sans text-xs text-muted-foreground">Spotow</p>
                  </div>
                </div>
              </div>
              <div className="bg-card border border-border rounded-lg p-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded bg-neon/10 flex items-center justify-center">
                    <Trophy className="w-5 h-5 text-neon" />
                  </div>
                  <div>
                    <p className="font-display font-black text-2xl text-foreground">{analytics.totalTournaments}</p>
                    <p className="font-sans text-xs text-muted-foreground">Turniejow</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Top Universities */}
            <div className="bg-card border border-border rounded-lg p-6">
              <h2 className="font-display font-black text-xl uppercase tracking-widest text-foreground mb-6 flex items-center gap-2">
                <GraduationCap className="w-5 h-5 text-amber" />
                Najpopularniejsze Uczelnie
              </h2>
              
              {analytics.topUniversities.length === 0 ? (
                <p className="text-muted-foreground text-center py-4">Brak danych</p>
              ) : (
                <div className="space-y-3">
                  {analytics.topUniversities.map((uni, i) => (
                    <div key={uni.university} className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <span className={`font-display font-black text-lg ${i === 0 ? 'text-amber' : 'text-muted-foreground'}`}>
                          #{i + 1}
                        </span>
                        <span className="font-sans text-foreground">{uni.university}</span>
                      </div>
                      <span className="font-display font-bold text-amber">{uni.count} graczy</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Developer Tools */}
            <div className="bg-card border border-border rounded-lg p-6">
              <h2 className="font-display font-black text-xl uppercase tracking-widest text-foreground mb-6 flex items-center gap-2">
                <Database className="w-5 h-5 text-amber" />
                Narzedzia Developerskie
              </h2>
              <p className="text-sm text-muted-foreground mb-4">
                Wygeneruj dane testowe do bazy danych (eventy, spoty, turnieje, zgloszenia meczy).
              </p>
              <button
                onClick={handleSeedData}
                disabled={seeding}
                className="flex items-center gap-2 bg-amber text-primary-foreground font-display font-bold text-sm uppercase tracking-widest px-6 py-3 rounded hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                <Database className="w-4 h-4" />
                {seeding ? 'Generowanie...' : 'Generuj Dane Testowe'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
