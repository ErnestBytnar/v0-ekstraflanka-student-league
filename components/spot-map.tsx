"use client"

import { useEffect, useState, useRef } from "react"
import { MapPin, Users, CheckCircle, Clock, Plus, X, Loader2 } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { toast } from "sonner"

interface Spot {
  id: string
  name: string
  lat: number
  lng: number
  is_approved: boolean
  description: string
}

interface CheckIn {
  id: string
  user_id: string
  spot_id: string
  nickname: string
  expires_at: string
}

interface NewSpotDraft {
  lat: number
  lng: number
}

const RZESZOW_CENTER: [number, number] = [50.0210, 21.9840]

// Leaflet is loaded dynamically to avoid SSR issues
let L: typeof import("leaflet") | null = null

export function SpotMap() {
  const mapRef = useRef<HTMLDivElement>(null)
  const mapInstanceRef = useRef<import("leaflet").Map | null>(null)
  const markersRef = useRef<Map<string, import("leaflet").Marker>>(new Map())
  const newMarkerRef = useRef<import("leaflet").Marker | null>(null)

  const [spots, setSpots] = useState<Spot[]>([])
  const [checkIns, setCheckIns] = useState<CheckIn[]>([])
  const [selected, setSelected] = useState<Spot | null>(null)
  const [loading, setLoading] = useState(true)
  const [mapReady, setMapReady] = useState(false)
  const [user, setUser] = useState<{ id: string; nickname: string } | null>(null)
  const [myCheckIns, setMyCheckIns] = useState<Set<string>>(new Set())
  const [checkingIn, setCheckingIn] = useState(false)

  // New spot submission
  const [addingSpot, setAddingSpot] = useState(false)
  const [newSpotDraft, setNewSpotDraft] = useState<NewSpotDraft | null>(null)
  const [newSpotName, setNewSpotName] = useState("")
  const [newSpotDesc, setNewSpotDesc] = useState("")
  const [submittingSpot, setSubmittingSpot] = useState(false)

  // Initialize Leaflet and map
  useEffect(() => {
    let mounted = true

    const initMap = async () => {
      if (!mapRef.current || mapInstanceRef.current) return

      // Dynamically import leaflet (avoids SSR issues)
      L = (await import("leaflet")).default
      await import("leaflet/dist/leaflet.css")

      if (!mounted || !mapRef.current) return

      // Fix default marker icon paths broken by webpack
      // @ts-ignore
      delete L.Icon.Default.prototype._getIconUrl
      L.Icon.Default.mergeOptions({
        iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
        iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
        shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
      })

      const map = L.map(mapRef.current, {
        center: RZESZOW_CENTER,
        zoom: 14,
        zoomControl: true,
      })

      L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; <a href="https://carto.com/">CARTO</a>',
        subdomains: "abcd",
        maxZoom: 20,
      }).addTo(map)

      mapInstanceRef.current = map
      if (mounted) setMapReady(true)
    }

    initMap()

    return () => {
      mounted = false
      markersRef.current.clear()
      newMarkerRef.current = null
      mapInstanceRef.current?.remove()
      mapInstanceRef.current = null
      L = null
    }
  }, [])

  // Load data from Supabase
  useEffect(() => {
    const init = async () => {
      const supabase = createClient()

      const { data: { user: authUser } } = await supabase.auth.getUser()
      if (authUser) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("id, nickname")
          .eq("id", authUser.id)
          .single()
        if (profile) setUser({ id: authUser.id, nickname: profile.nickname })
      }

      const { data: spotsData, error: spotsError } = await supabase
        .from("spots")
        .select("*")
        .eq("is_approved", true)

      if (spotsError) toast.error("Nie udało się pobrać zatwierdzonych spotów.")
      if (spotsData) {
        setSpots(spotsData)
        if (spotsData.length > 0) setSelected(spotsData[0])
      }

      // Load active check-ins
      const { data: checkInsData } = await supabase
        .from("check_ins")
        .select("id, user_id, spot_id, nickname, expires_at")
        .gt("expires_at", new Date().toISOString())

      if (checkInsData) {
        setCheckIns(checkInsData)
        if (authUser) {
          const mine = new Set(
            checkInsData
              .filter((c) => c.user_id === authUser.id)
              .map((c) => c.spot_id)
          )
          setMyCheckIns(mine)
        }
      }

      setLoading(false)
    }
    init()
  }, [])

  // Add/update markers when map and spots are ready
  useEffect(() => {
    if (!mapReady || !L || !mapInstanceRef.current) return

    const map = mapInstanceRef.current

    spots.forEach((spot) => {
      const isCheckedIn = checkIns.some((c) => c.spot_id === spot.id)
      const activeCount = checkIns.filter((c) => c.spot_id === spot.id).length

      // Create custom icon
      const iconHtml = `
        <div style="
          width: 36px; height: 36px;
          background: ${isCheckedIn ? '#22c55e' : '#f59e0b'};
          border: 2px solid ${isCheckedIn ? '#16a34a' : '#d97706'};
          border-radius: 50% 50% 50% 0;
          transform: rotate(-45deg);
          box-shadow: 0 0 ${isCheckedIn ? '12px #22c55e88' : '6px #f59e0b44'};
          display: flex; align-items: center; justify-content: center;
        ">
          <span style="transform: rotate(45deg); color:#111827; font:700 12px sans-serif;">${activeCount > 0 ? activeCount : 'EF'}</span>
        </div>
      `

      const icon = L!.divIcon({
        html: iconHtml,
        className: "",
        iconSize: [36, 36],
        iconAnchor: [18, 36],
        popupAnchor: [0, -36],
      })

      const activeCheckins = checkIns
        .filter((c) => c.spot_id === spot.id)
        .map((c) => `<span style="color:#f59e0b">• ${c.nickname || 'Anonimowy'}</span>`)
        .join("<br>")

      const popupContent = `
        <div style="font-family: sans-serif; min-width: 160px;">
          <strong style="color: #f59e0b; font-size: 14px;">${spot.name}</strong><br>
          <span style="color: #9ca3af; font-size: 12px;">${spot.description || ''}</span>
          ${activeCheckins ? `<div style="margin-top: 8px; font-size: 12px;"><strong style="color: #fff;">Zameldowani:</strong><br>${activeCheckins}</div>` : ''}
        </div>
      `

      if (markersRef.current.has(spot.id)) {
        const existing = markersRef.current.get(spot.id)!
        existing.setIcon(icon)
        existing.setPopupContent(popupContent)
      } else {
        const marker = L!.marker([spot.lat, spot.lng], { icon })
          .addTo(map)
          .bindPopup(popupContent)

        marker.on("click", () => setSelected(spot))
        markersRef.current.set(spot.id, marker)
      }
    })
  }, [mapReady, spots, checkIns])

  // Handle "add spot" click mode
  useEffect(() => {
    if (!mapReady || !L || !mapInstanceRef.current) return
    const map = mapInstanceRef.current

    const handleMapClick = (e: import("leaflet").LeafletMouseEvent) => {
      if (!addingSpot) return

      const { lat, lng } = e.latlng
      setNewSpotDraft({ lat, lng })

      if (newMarkerRef.current) {
        newMarkerRef.current.setLatLng([lat, lng])
      } else {
        const draftIcon = L!.divIcon({
          html: `<div style="width:24px;height:24px;background:#60a5fa;border:2px solid #3b82f6;border-radius:50%;box-shadow:0 0 10px #3b82f699;"></div>`,
          className: "",
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        })
        newMarkerRef.current = L!.marker([lat, lng], { icon: draftIcon }).addTo(map)
      }
    }

    map.on("click", handleMapClick)
    return () => { map.off("click", handleMapClick) }
  }, [mapReady, addingSpot])

  const handleCheckIn = async (spotId: string) => {
    if (!user) {
      toast.error("Musisz byc zalogowany, ziomek!")
      return
    }

    setCheckingIn(true)
    const supabase = createClient()

    try {
      if (myCheckIns.has(spotId)) {
        // Check out
        await supabase
          .from("check_ins")
          .delete()
          .eq("user_id", user.id)
          .eq("spot_id", spotId)

        setMyCheckIns((prev) => { const s = new Set(prev); s.delete(spotId); return s })
        setCheckIns((prev) => prev.filter((c) => !(c.user_id === user.id && c.spot_id === spotId)))
        toast.success("Wymeldowano ze spota")
      } else {
        // Check in (upsert to refresh TTL)
        const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString()
        const { error } = await supabase
          .from("check_ins")
          .upsert(
            {
              user_id: user.id,
              spot_id: spotId,
              nickname: user.nickname,
              expires_at: expiresAt,
            },
            { onConflict: "user_id,spot_id" }
          )

        if (error) throw error

        setMyCheckIns((prev) => new Set([...prev, spotId]))
        setCheckIns((prev) => [
          ...prev.filter((c) => !(c.user_id === user.id && c.spot_id === spotId)),
          { id: crypto.randomUUID(), user_id: user.id, spot_id: spotId, nickname: user.nickname, expires_at: expiresAt },
        ])
        toast.success("Zameldowano! Grasz przez godzine na tym spocie")
      }
    } catch (err) {
      toast.error("Blad zameldowania, sprobuj ponownie")
    } finally {
      setCheckingIn(false)
    }
  }

  const handleCancelAddSpot = () => {
    setAddingSpot(false)
    setNewSpotDraft(null)
    setNewSpotName("")
    setNewSpotDesc("")
    if (newMarkerRef.current && mapInstanceRef.current) {
      mapInstanceRef.current.removeLayer(newMarkerRef.current)
      newMarkerRef.current = null
    }
  }

  const handleSubmitSpot = async () => {
    if (!user) { toast.error("Zaloguj sie, ziomek!"); return }
    if (!newSpotDraft) { toast.error("Kliknij na mape zeby ustawic lokalizacje!"); return }
    if (!newSpotName.trim()) { toast.error("Podaj nazwe spota!"); return }

    setSubmittingSpot(true)
    const supabase = createClient()

    try {
      const { error } = await supabase.from("spots").insert({
        name: newSpotName.trim(),
        description: newSpotDesc.trim(),
        lat: newSpotDraft.lat,
        lng: newSpotDraft.lng,
        is_approved: false, // pending admin approval
        created_by: user.id,
      })

      if (error) throw error

      toast.success("Dodano pomyslnie! Czeka na akceptacje admina, zanim pojawi sie na stronie.")
      handleCancelAddSpot()
    } catch (err) {
      toast.error("Blad przy zglaszaniu spota")
    } finally {
      setSubmittingSpot(false)
    }
  }

  const selectedCheckIns = selected
    ? checkIns.filter((c) => c.spot_id === selected.id)
    : []

  const minutesLeft = (expiresAt: string) => {
    const diff = new Date(expiresAt).getTime() - Date.now()
    return Math.max(0, Math.round(diff / 60000))
  }

  return (
    <section id="mapa" className="py-20 px-4">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="text-center mb-12">
          <div className="inline-flex items-center gap-2 text-amber font-sans text-sm uppercase tracking-widest mb-4">
            <MapPin className="w-4 h-4" />
            Mapa
          </div>
          <h2 className="font-display font-black text-5xl md:text-6xl uppercase text-foreground text-balance">
            Gdzie Graja{" "}
            <span className="text-amber text-glow-amber">Studenci?</span>
          </h2>
          <p className="font-sans text-sm text-muted-foreground mt-4">
            Kliknij spot zeby zobaczyc kto gra. Zameldujesz sie - masz godzine zabawy.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          {/* Map Container */}
          <div className="md:col-span-2 relative rounded-lg overflow-hidden border border-border" style={{ height: 440 }}>
            {/* Map div */}
            <div ref={mapRef} style={{ width: "100%", height: "100%" }} />

            {/* Loading overlay */}
            {(!mapReady || loading) && (
              <div className="absolute inset-0 bg-secondary flex flex-col items-center justify-center gap-3 z-10">
                <Loader2 className="w-8 h-8 text-amber animate-spin" />
                <p className="font-sans text-sm text-muted-foreground">Ladowanie mapy...</p>
              </div>
            )}

            {/* Add-spot hint overlay */}
            {addingSpot && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 bg-blue-600/90 text-white text-sm font-sans px-4 py-2 rounded-full z-20 pointer-events-none">
                Kliknij na mape, zeby ustawic lokalizacje spota
              </div>
            )}

            {/* Add Spot toggle button */}
            {user && !addingSpot && (
              <button
                onClick={() => setAddingSpot(true)}
                className="absolute bottom-4 right-4 z-20 flex items-center gap-2 bg-amber text-primary-foreground font-display font-bold text-xs uppercase tracking-widest px-3 py-2 rounded hover:opacity-90 transition-opacity shadow-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Zglos Spot
              </button>
            )}
          </div>

          {/* Sidebar */}
          <div className="flex flex-col gap-4">
            {/* New spot submission form */}
            {addingSpot && (
              <div className="border border-blue-500/40 bg-blue-500/10 rounded-lg p-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-display font-bold text-sm uppercase tracking-widest text-blue-400">
                    Nowy Spot
                  </h3>
                  <button onClick={handleCancelAddSpot} className="text-muted-foreground hover:text-foreground">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="space-y-3">
                  <input
                    value={newSpotName}
                    onChange={(e) => setNewSpotName(e.target.value)}
                    placeholder="Nazwa spota (np. Pod Grzybem)"
                    className="w-full px-3 py-2 bg-secondary border border-border rounded font-sans text-sm focus:outline-none focus:border-amber"
                  />
                  <textarea
                    value={newSpotDesc}
                    onChange={(e) => setNewSpotDesc(e.target.value)}
                    placeholder="Opis (opcjonalnie)"
                    rows={2}
                    className="w-full px-3 py-2 bg-secondary border border-border rounded font-sans text-sm focus:outline-none focus:border-amber resize-none"
                  />
                  {newSpotDraft && (
                    <p className="font-sans text-xs text-muted-foreground">
                      Lokalizacja: {newSpotDraft.lat.toFixed(5)}, {newSpotDraft.lng.toFixed(5)}
                    </p>
                  )}
                  <button
                    onClick={handleSubmitSpot}
                    disabled={submittingSpot || !newSpotDraft}
                    className="w-full bg-blue-600 text-white font-display font-bold text-xs uppercase tracking-widest py-2 rounded hover:opacity-90 transition-opacity disabled:opacity-50"
                  >
                    {submittingSpot ? "Zglaszanie..." : "Zglos do Admina"}
                  </button>
                </div>
              </div>
            )}

            {/* Spots list */}
            <div className="border border-border rounded-lg bg-card p-4 flex-1 overflow-y-auto" style={{ maxHeight: addingSpot ? 220 : 340 }}>
              <h3 className="font-display font-bold text-sm uppercase tracking-widest text-foreground mb-3 flex items-center gap-2">
                <Users className="w-4 h-4 text-amber" />
                Dostepne Spoty ({spots.length})
              </h3>

              {loading ? (
                <div className="space-y-2">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-12 bg-muted animate-pulse rounded" />
                  ))}
                </div>
              ) : spots.length === 0 ? (
                <p className="font-sans text-sm text-muted-foreground">Brak aktywnych spotow</p>
              ) : (
                <div className="space-y-2">
                  {spots.map((spot) => {
                    const activeCount = checkIns.filter((c) => c.spot_id === spot.id).length
                    return (
                      <button
                        key={spot.id}
                        onClick={() => {
                          setSelected(spot)
                          const marker = markersRef.current.get(spot.id)
                          if (marker && mapInstanceRef.current) {
                            mapInstanceRef.current.setView([spot.lat, spot.lng], 16, { animate: true })
                            marker.openPopup()
                          }
                        }}
                        className={`w-full text-left p-2.5 rounded border transition-all ${
                          selected?.id === spot.id
                            ? "border-amber bg-amber/10"
                            : "border-border hover:border-amber/50"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <MapPin className={`w-3.5 h-3.5 flex-shrink-0 ${activeCount > 0 ? 'text-neon' : 'text-amber'}`} />
                            <span className="font-display font-bold text-xs text-foreground truncate">
                              {spot.name}
                            </span>
                          </div>
                          {activeCount > 0 && (
                            <span className="flex-shrink-0 text-xs font-sans text-neon bg-neon/10 px-2 py-0.5 rounded-full">
                              {activeCount} tu
                            </span>
                          )}
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Selected spot detail + check-in */}
            {selected && (
              <div className="border border-border rounded-lg bg-card p-4">
                <h4 className="font-display font-bold text-sm text-foreground mb-1">{selected.name}</h4>
                {selected.description && (
                  <p className="font-sans text-xs text-muted-foreground mb-3">{selected.description}</p>
                )}

                {/* Active check-ins */}
                {selectedCheckIns.length > 0 && (
                  <div className="mb-3">
                    <p className="font-sans text-xs text-muted-foreground uppercase tracking-widest mb-1.5">Gra teraz:</p>
                    <div className="space-y-1">
                      {selectedCheckIns.map((c) => (
                        <div key={c.id} className="flex items-center justify-between text-xs font-sans">
                          <span className="text-neon font-bold">{c.nickname || "Anonimowy"}</span>
                          <span className="text-muted-foreground flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {minutesLeft(c.expires_at)}min
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <button
                  onClick={() => handleCheckIn(selected.id)}
                  disabled={!user || checkingIn}
                  className={`w-full font-display font-bold text-xs uppercase tracking-widest px-4 py-2.5 rounded transition-all flex items-center justify-center gap-2 ${
                    myCheckIns.has(selected.id)
                      ? "bg-neon/20 text-neon border border-neon/40 hover:bg-neon/10"
                      : "bg-amber text-primary-foreground hover:opacity-90"
                  } disabled:opacity-50 disabled:cursor-not-allowed`}
                >
                  {checkingIn ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : myCheckIns.has(selected.id) ? (
                    <>
                      <CheckCircle className="w-4 h-4" />
                      Wymelduj sie
                    </>
                  ) : (
                    <>
                      <MapPin className="w-4 h-4" />
                      Meldunek (1h)
                    </>
                  )}
                </button>

                {!user && (
                  <p className="text-center font-sans text-xs text-muted-foreground mt-2">
                    Zaloguj sie, zeby sie zameldowac
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
