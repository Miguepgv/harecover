import { requireViewer, privateJson } from "@/lib/auth";
import { lookupCustomer } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const identity = await requireViewer(request);
    if (identity instanceof Response) return identity;

    const { searchParams } = new URL(request.url);
    const phone = searchParams.get("phone") ?? "";
    const venueId = searchParams.get("venue");
    const customer = await lookupCustomer(phone, venueId);
    return privateJson(customer);
  } catch (error) {
    console.error("GET /api/customers", error);
    return privateJson(
      {
        error: "customer_lookup_failed",
        message:
          error instanceof Error ? error.message : "Error al buscar el cliente",
      },
      { status: 500 },
    );
  }
}
