import { NextResponse } from "next/server";
import { requireApiWorkspaceContext } from "@/lib/workspaces/server";
import { createAdminSupabaseClient, createServerSupabaseClient } from "@/lib/auth";
import { getWorkspaceBotConfig } from "@/lib/ai/telegram-assistant";
import { validTimeZone } from "@/lib/ai/clock";
import { reserveBooking } from "@/lib/booking/desk";
import { DEPOSIT } from "@/lib/booking/flow";
import { bookingSettings } from "@/lib/booking/settings";
import { sayWhen } from "@/lib/booking/time";
import { tellCustomer, type BookingRow } from "@/lib/booking/worker";
import { getWorkspaceBookings, type BookingStatus } from "@/lib/revenue/bookings";

export async function GET(req: Request) {
  try {
    const auth = await requireApiWorkspaceContext("viewer");
    if (auth.error) {
      return auth.error;
    }
    const { context } = auth;
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status") as BookingStatus | null;
    const contactId = searchParams.get("contactId") || undefined;

    const supabase = createServerSupabaseClient();
    const bookings = await getWorkspaceBookings(supabase, context.workspace.id, {
      status: status || undefined,
      contactId,
    });

    return NextResponse.json({ success: true, bookings });
  } catch (error) {
    console.error("GET /api/crm/bookings error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Failed to fetch bookings.",
      },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiWorkspaceContext("agent");
  if (auth.error) return auth.error;
  const { context } = auth;
  const body = await req.json().catch(() => ({}));
  const text = (value: unknown, length: number) => (typeof value === "string" && value.trim() ? value.trim().slice(0, length) : null);
  const at = new Date(body.scheduledAt);
  const minutes = Math.round(Number(body.durationMinutes ?? 60));

  if (!text(body.title, 200)) return NextResponse.json({ success: false, error: "Write what the booking is for." }, { status: 400 });
  if (Number.isNaN(at.getTime()) || !(minutes > 0 && minutes <= 1440)) {
    return NextResponse.json({ success: false, error: "Choose a valid date, time and length." }, { status: 400 });
  }
  try {
    const { config } = await getWorkspaceBotConfig(createServerSupabaseClient(), context.workspace.id);
    const id = await reserveBooking(createAdminSupabaseClient(), {
      workspaceId: context.workspace.id,
      at,
      minutes,
      // The owner may put two things at the same time on purpose. A customer never can.
      capacity: body.force === true ? 100_000 : bookingSettings(config.booking).capacity,
      booking: {
        title: text(body.title, 200), notes: text(body.notes, 1000), status: "scheduled", host_user_id: context.user.id,
        contact_id: body.contactId || null, thread_id: body.threadId || null, metadata: { source: "dashboard" },
      },
    });
    if (!id) return NextResponse.json({ success: false, full: true, error: "Another booking already takes this time." }, { status: 409 });
    return NextResponse.json({ success: true, booking: { id } });
  } catch (error) {
    console.error("POST /api/crm/bookings error:", error);
    return NextResponse.json({ success: false, error: "The booking was not saved. Please try again." }, { status: 500 });
  }
}

/** From each status, where the owner can take a booking. */
const NEXT: Partial<Record<BookingStatus, BookingStatus[]>> = {
  pending: ["scheduled", "canceled"],
  scheduled: ["completed", "canceled", "no_show"],
};
const NEWS = {
  en: {
    scheduled: (business: string, what: string) => `${business}: your booking is confirmed. ${what}. To move or cancel it, reply CHANGE.`,
    canceled: (business: string, what: string) => `${business}: we can't take your booking for ${what}. Sorry about that. Reply BOOK to pick another time.`,
  },
  es: {
    scheduled: (business: string, what: string) => `${business}: su reserva está confirmada. ${what}. Para moverla o cancelarla, responda CAMBIAR.`,
    canceled: (business: string, what: string) => `${business}: no podemos atender su reserva de ${what}. Lo sentimos. Responda RESERVAR para elegir otra hora.`,
  },
};

export async function PATCH(req: Request) {
  const auth = await requireApiWorkspaceContext("agent");
  if (auth.error) return auth.error;
  const workspaceId = auth.context.workspace.id;
  const body = await req.json().catch(() => ({}));
  const from = (Object.keys(NEXT) as BookingStatus[]).filter((status) => NEXT[status]!.includes(body.status));
  if (typeof body.id !== "string" || !from.length) {
    return NextResponse.json({ success: false, error: "A booking id and a valid status are required." }, { status: 400 });
  }
  try {
    const supabase = createServerSupabaseClient();
    const now = new Date().toISOString();
    // A visit can only end after it starts. Too early, the reminder would stop and the customer would be asked for a review.
    const ends = body.status === "completed" || body.status === "no_show";
    // Changes only a booking that is still open, so two clicks can never tell the customer two things.
    const { data, error } = await supabase
      .from("crm_bookings")
      .update({ status: body.status, updated_at: now })
      .eq("id", body.id)
      .eq("workspace_id", workspaceId)
      .in("status", from)
      .lte("scheduled_at", ends ? now : "infinity")
      .select("*")
      .maybeSingle();
    if (error) throw error;
    if (!data && ends) return NextResponse.json({ success: false, error: "This visit has not started yet, or it was already changed. Refresh to see it." }, { status: 409 });
    if (!data) return NextResponse.json({ success: false, error: "This booking was already changed. Refresh to see it." }, { status: 409 });

    const booking = data as BookingRow;
    let told: "sent" | "no_chat" | "failed" | null = null;
    if ((body.status === "scheduled" || body.status === "canceled") && Date.parse(booking.scheduled_at) > Date.now()) {
      const { config, brandName } = await getWorkspaceBotConfig(supabase, workspaceId);
      const lang = booking.metadata?.lang === "es" ? "es" : "en";
      const what = `${booking.metadata?.service || (lang === "es" ? "Cita" : "Appointment")}, ${sayWhen(new Date(booking.scheduled_at), validTimeZone(config.timezone) ?? "UTC", lang)}`;
      const news = NEWS[lang][body.status as "scheduled" | "canceled"](config.business_name || brandName, what);
      const { depositLink } = bookingSettings(config.booking);
      const deposit = body.status === "scheduled" && depositLink && !booking.metadata?.confirmed ? `\n${DEPOSIT[lang](depositLink)}` : "";
      told = await tellCustomer(createAdminSupabaseClient(), booking, news + deposit, `booking:${booking.id}:${body.status}`);
    }
    return NextResponse.json({ success: true, booking, told });
  } catch (error) {
    console.error("PATCH /api/crm/bookings error:", error);
    return NextResponse.json({ success: false, error: "Could not update the booking." }, { status: 500 });
  }
}
