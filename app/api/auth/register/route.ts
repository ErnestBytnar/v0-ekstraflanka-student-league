import { NextResponse } from "next/server"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"

const registrationSchema = z.object({
  email: z.string().trim().email("Podaj poprawny adres e-mail."),
  password: z.string().min(8, "Hasło musi mieć co najmniej 8 znaków."),
  nickname: z.string().trim().min(2, "Nick musi mieć co najmniej 2 znaki.").max(32),
  faculty: z.string().trim().min(1, "Wybierz wydział."),
  university: z.string().trim().min(1, "Wybierz uczelnię."),
})

function messageForAuthError(message: string) {
  const normalized = message.toLowerCase()
  if (normalized.includes("already") || normalized.includes("registered")) {
    return "Konto z tym adresem e-mail już istnieje."
  }
  if (normalized.includes("password")) return "Hasło nie spełnia wymagań bezpieczeństwa."
  return "Nie udało się utworzyć konta. Spróbuj ponownie."
}

export async function POST(request: Request) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return NextResponse.json(
      { error: "Rejestracja jest chwilowo niedostępna — brak konfiguracji bazy." },
      { status: 503 },
    )
  }

  const parsed = registrationSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Sprawdź dane formularza." },
      { status: 400 },
    )
  }

  const { email, password, nickname, faculty, university } = parsed.data
  const supabase = await createClient()
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { nickname, faculty, university, points: 0 },
    },
  })

  if (error) {
    return NextResponse.json({ error: messageForAuthError(error.message) }, { status: 400 })
  }

  if (!data.user || !data.session) {
    return NextResponse.json(
      { error: "Konto utworzono, ale natychmiastowe logowanie jest wyłączone. Skontaktuj się z administratorem ligi." },
      { status: 409 },
    )
  }

  const { error: profileError } = await supabase.from("profiles").upsert({
    id: data.user.id,
    nickname,
    faculty,
    university,
    points: 0,
  })

  if (profileError) {
    await supabase.auth.signOut()
    return NextResponse.json(
      { error: "Konto powstało, ale nie udało się zapisać profilu. Spróbuj zalogować się ponownie." },
      { status: 500 },
    )
  }

  return NextResponse.json({ success: true })
}
